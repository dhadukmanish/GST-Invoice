import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, desc, eq, ilike, inArray, or, sql as dsql } from 'drizzle-orm';
import { brokerSchema, challanSchema, featuresSchema, r2, todayIST, type ChallanInput } from '@gst/shared';
import { db, schema, type Tx } from '../db/client';
import { badRequest, notFound } from '../lib/errors';
import { parse } from '../lib/validate';
import { like, logActivity } from '../lib/util';
import { getFeatures, getSetting, setSetting } from '../services/settings';
import { hidesMoney } from '../plugins/auth';
import { CHALLAN_SERIES, challanExists, nextSeriesNo, previewSeriesNo } from '../services/series';

/** Pending qty of inward lines = received − (dispatched + wastage + shortage + rejection) on open/billed outward challans. */
const PENDING_SQL = dsql`
  SELECT il.id, il.challan_id, ic.challan_no, ic.challan_date::text challan_date, ic.customer_id, ic.customer->>'name' party,
    il.name, il.hsn, il.unit, il.lot_no, il.taka::float taka, il.qty::float received, il.item_id,
    coalesce(sum(ol.qty) FILTER (WHERE oc.status <> 'cancelled'),0)::float dispatched,
    coalesce(sum(ol.wastage) FILTER (WHERE oc.status <> 'cancelled'),0)::float wastage,
    coalesce(sum(ol.shortage) FILTER (WHERE oc.status <> 'cancelled'),0)::float shortage,
    coalesce(sum(ol.rejection) FILTER (WHERE oc.status <> 'cancelled'),0)::float rejection
  FROM challan_lines il
  JOIN challans ic ON ic.id = il.challan_id AND ic.type = 'IN' AND ic.status <> 'cancelled'
  LEFT JOIN challan_lines ol ON ol.inward_line_id = il.id
  LEFT JOIN challans oc ON oc.id = ol.challan_id`;

type PendingRow = {
  id: string;
  challan_id: string;
  challan_no: string;
  challan_date: string;
  customer_id: string;
  party: string;
  name: string;
  hsn: string;
  unit: string;
  lot_no: string;
  taka: number;
  received: number;
  item_id: string | null;
  dispatched: number;
  wastage: number;
  shortage: number;
  rejection: number;
};

export async function pendingInward(tenantId: string, opts: { customerId?: string; onlyPending?: boolean } = {}) {
  const rows = await db.execute<PendingRow>(dsql`${PENDING_SQL}
    WHERE ic.tenant_id = ${tenantId} ${opts.customerId ? dsql`AND ic.customer_id = ${opts.customerId}` : dsql``}
    GROUP BY il.id, ic.id ORDER BY ic.challan_date, ic.challan_no, il.sort_order`);
  const today = todayIST();
  return rows
    .map((r) => {
      const used = r2(r.dispatched + r.wastage + r.shortage + r.rejection);
      return {
        lineId: r.id,
        challanId: r.challan_id,
        challanNo: r.challan_no,
        challanDate: r.challan_date,
        customerId: r.customer_id,
        party: r.party,
        itemId: r.item_id,
        name: r.name,
        hsn: r.hsn,
        unit: r.unit,
        lotNo: r.lot_no,
        taka: r.taka,
        received: r.received,
        dispatched: r.dispatched,
        wastage: r.wastage,
        shortage: r.shortage,
        rejection: r.rejection,
        pending: r2(r.received - used),
        ageDays: Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${r.challan_date}T00:00:00Z`)) / 86400000),
      };
    })
    .filter((r) => !opts.onlyPending || r.pending > 0.0005);
}

async function getChallan(tenantId: string, id: string) {
  const [c] = await db.select().from(schema.challans).where(and(eq(schema.challans.id, id), eq(schema.challans.tenantId, tenantId)));
  if (!c) throw notFound('Challan not found');
  const lines = await db.select().from(schema.challanLines).where(eq(schema.challanLines.challanId, id)).orderBy(asc(schema.challanLines.sortOrder));
  // OUT: which inward challan each line came from. IN: what has been sent back so far.
  const inwardRefs: Record<string, string> = {};
  const inIds = lines.map((l) => l.inwardLineId).filter(Boolean) as string[];
  if (inIds.length) {
    const refs = await db
      .select({ id: schema.challanLines.id, no: schema.challans.challanNo, lot: schema.challanLines.lotNo })
      .from(schema.challanLines)
      .innerJoin(schema.challans, eq(schema.challans.id, schema.challanLines.challanId))
      .where(inArray(schema.challanLines.id, inIds));
    for (const r of refs) inwardRefs[r.id] = `${r.no}${r.lot ? ` / Lot ${r.lot}` : ''}`;
  }
  const progress = c.type === 'IN' ? Object.fromEntries((await pendingInward(tenantId, { customerId: c.customerId })).filter((p) => p.challanId === c.id).map((p) => [p.lineId, p])) : {};
  let broker: string | null = null;
  if (c.brokerId) [{ name: broker }] = await db.select({ name: schema.brokers.name }).from(schema.brokers).where(eq(schema.brokers.id, c.brokerId));
  let invoiceNo: string | null = null;
  if (c.invoiceId) [{ invoiceNo }] = await db.select({ invoiceNo: schema.invoices.invoiceNo }).from(schema.invoices).where(eq(schema.invoices.id, c.invoiceId));
  return { ...c, broker, invoiceNo, lines: lines.map((l) => ({ ...l, inwardRef: l.inwardLineId ? inwardRefs[l.inwardLineId] ?? '' : '', progress: progress[l.id] ?? null })) };
}

async function writeLines(tx: Tx, tenantId: string, challanId: string, input: ChallanInput, excludeChallanId?: string) {
  if (input.type === 'OUT') {
    // Outward qty cannot exceed what is still pending on the inward line.
    const ids = input.lines.map((l) => l.inwardLineId).filter(Boolean) as string[];
    if (ids.length) {
      const pending = await pendingInward(tenantId, { customerId: input.customerId });
      const byId = new Map(pending.map((p) => [p.lineId, p]));
      const own = excludeChallanId
        ? await tx.select().from(schema.challanLines).where(eq(schema.challanLines.challanId, excludeChallanId))
        : [];
      for (const l of input.lines) {
        if (!l.inwardLineId) continue;
        const p = byId.get(l.inwardLineId);
        if (!p) throw badRequest(`Inward line for "${l.name}" not found for this party`);
        const ownUse = own.filter((o) => o.inwardLineId === l.inwardLineId).reduce((s, o) => s + o.qty + o.wastage + o.shortage + o.rejection, 0);
        const use = input.lines.filter((x) => x.inwardLineId === l.inwardLineId).reduce((s, x) => s + x.qty + x.wastage + x.shortage + x.rejection, 0);
        if (use > p.pending + ownUse + 0.0005) throw badRequest(`"${l.name}" (${p.challanNo}): only ${r2(p.pending + ownUse)} ${p.unit} pending`);
      }
    }
  }
  await tx.insert(schema.challanLines).values(
    input.lines.map((l, i) => ({
      challanId,
      sortOrder: i,
      itemId: l.itemId ?? null,
      name: l.name,
      hsn: l.hsn,
      unit: l.unit,
      lotNo: l.lotNo,
      taka: l.taka,
      qty: l.qty,
      stitches: l.stitches,
      rate: l.rate,
      inwardLineId: input.type === 'OUT' ? l.inwardLineId ?? null : null,
      wastage: input.type === 'OUT' ? l.wastage : 0,
      shortage: input.type === 'OUT' ? l.shortage : 0,
      rejection: input.type === 'OUT' ? l.rejection : 0,
      notes: l.notes,
    })),
  );
}

export default async function jobworkRoutes(app: FastifyInstance) {
  const pre = { preHandler: [app.authenticate, app.requireTenant] };
  const adm = { preHandler: [app.authenticate, app.requireTenantAdmin] };

  // ---- workflow settings
  app.get('/api/settings/features', pre, async (req) => getFeatures(req.auth.tenantId!));
  app.put('/api/settings/features', adm, async (req) => {
    const body = parse(featuresSchema, req.body);
    await setSetting(req.auth.tenantId!, 'features', body);
    return body;
  });
  app.get('/api/settings/challan-series', pre, async (req) => ({
    IN: { ...CHALLAN_SERIES.IN, ...(await getSetting(req.auth.tenantId!, 'series_IN')) },
    OUT: { ...CHALLAN_SERIES.OUT, ...(await getSetting(req.auth.tenantId!, 'series_OUT')) },
  }));
  app.put('/api/settings/challan-series', adm, async (req) => {
    const s = z.object({ prefix: z.string().trim().max(30), nextNumber: z.coerce.number().int().min(1), padding: z.coerce.number().int().min(1).max(8) });
    const body = parse(z.object({ IN: s, OUT: s }), req.body);
    await setSetting(req.auth.tenantId!, 'series_IN', { ...body.IN, seqFy: '' });
    await setSetting(req.auth.tenantId!, 'series_OUT', { ...body.OUT, seqFy: '' });
    return body;
  });

  // ---- brokers
  app.get('/api/brokers', pre, async (req) => {
    const rows = await db
      .select({ b: schema.brokers, parties: dsql<number>`(SELECT count(*)::int FROM customers c WHERE c.broker_id = "brokers"."id")` })
      .from(schema.brokers)
      .where(eq(schema.brokers.tenantId, req.auth.tenantId!))
      .orderBy(asc(schema.brokers.name));
    return rows.map((r) => ({ ...r.b, parties: r.parties }));
  });
  app.post('/api/brokers', pre, async (req) => {
    const body = parse(brokerSchema, req.body);
    const [b] = await db.insert(schema.brokers).values({ ...body, tenantId: req.auth.tenantId! }).returning();
    return b;
  });
  app.put('/api/brokers/:id', pre, async (req) => {
    const { id } = req.params as { id: string };
    const body = parse(brokerSchema, req.body);
    const [b] = await db.update(schema.brokers).set(body).where(and(eq(schema.brokers.id, id), eq(schema.brokers.tenantId, req.auth.tenantId!))).returning();
    if (!b) throw notFound('Broker not found');
    return b;
  });
  app.delete('/api/brokers/:id', pre, async (req) => {
    const { id } = req.params as { id: string };
    const [{ n }] = await db.select({ n: dsql<number>`count(*)::int` }).from(schema.invoices).where(eq(schema.invoices.brokerId, id));
    if (n > 0) throw badRequest('This broker is used in invoices — mark inactive instead');
    await db.update(schema.customers).set({ brokerId: null }).where(and(eq(schema.customers.brokerId, id), eq(schema.customers.tenantId, req.auth.tenantId!)));
    await db.delete(schema.brokers).where(and(eq(schema.brokers.id, id), eq(schema.brokers.tenantId, req.auth.tenantId!)));
    return { ok: true };
  });

  // ---- challans
  app.get('/api/challans', pre, async (req) => {
    const q = z
      .object({ type: z.enum(['IN', 'OUT']).optional(), status: z.enum(['all', 'open', 'billed', 'cancelled']).default('all'), customerId: z.string().uuid().optional(), q: z.string().optional() })
      .parse(req.query);
    const conds = [eq(schema.challans.tenantId, req.auth.tenantId!)];
    if (q.type) conds.push(eq(schema.challans.type, q.type));
    if (q.status !== 'all') conds.push(eq(schema.challans.status, q.status));
    if (q.customerId) conds.push(eq(schema.challans.customerId, q.customerId));
    if (q.q) conds.push(or(ilike(schema.challans.challanNo, like(q.q)), ilike(schema.challans.partyChallanNo, like(q.q)), dsql`${schema.challans.customer}->>'name' ILIKE ${like(q.q)}`)!);
    return db
      .select({
        id: schema.challans.id,
        type: schema.challans.type,
        challanNo: schema.challans.challanNo,
        challanDate: schema.challans.challanDate,
        customerId: schema.challans.customerId,
        customer: schema.challans.customer,
        partyChallanNo: schema.challans.partyChallanNo,
        status: schema.challans.status,
        invoiceId: schema.challans.invoiceId,
        qty: dsql<number>`(SELECT coalesce(sum(qty),0)::float FROM challan_lines l WHERE l.challan_id = "challans"."id")`,
        taka: dsql<number>`(SELECT coalesce(sum(taka),0)::float FROM challan_lines l WHERE l.challan_id = "challans"."id")`,
        units: dsql<string>`(SELECT string_agg(DISTINCT unit, ', ') FROM challan_lines l WHERE l.challan_id = "challans"."id")`,
        lineCount: dsql<number>`(SELECT count(*)::int FROM challan_lines l WHERE l.challan_id = "challans"."id")`,
      })
      .from(schema.challans)
      .where(and(...conds))
      .orderBy(desc(schema.challans.challanDate), desc(schema.challans.createdAt))
      .limit(500);
  });

  app.get('/api/challans/next-no', pre, async (req) => {
    const q = z.object({ type: z.enum(['IN', 'OUT']), date: z.string().default(todayIST()) }).parse(req.query);
    return { challanNo: await db.transaction((tx) => previewSeriesNo(req.auth.tenantId!, `series_${q.type}`, CHALLAN_SERIES[q.type], q.date, tx)) };
  });

  /** Inward lines with stock still at our unit (for outward challans and the stock report). */
  app.get('/api/challans/pending-inward', pre, async (req) => {
    const q = z.object({ customerId: z.string().uuid().optional(), all: z.coerce.boolean().optional() }).parse(req.query);
    return pendingInward(req.auth.tenantId!, { customerId: q.customerId, onlyPending: !q.all });
  });

  /** Lines for an invoice made from challans: OUT lines bill qty dispatched; IN lines bill qty received. */
  app.get('/api/challans/invoice-draft', pre, async (req) => {
    const { ids } = z.object({ ids: z.string().min(1) }).parse(req.query);
    const list = ids.split(',').filter(Boolean);
    const rows = await db.select().from(schema.challans).where(and(eq(schema.challans.tenantId, req.auth.tenantId!), inArray(schema.challans.id, list)));
    if (!rows.length) throw notFound('Challans not found');
    if (new Set(rows.map((r) => r.customerId)).size > 1) throw badRequest('Select challans of one party only');
    const bad = rows.find((r) => r.status !== 'open');
    if (bad) throw badRequest(`Challan ${bad.challanNo} is already ${bad.status}`);
    const lines = await db.select().from(schema.challanLines).where(inArray(schema.challanLines.challanId, list)).orderBy(asc(schema.challanLines.sortOrder));
    const itemIds = [...new Set(lines.map((l) => l.itemId).filter(Boolean))] as string[];
    const items = itemIds.length ? await db.select().from(schema.items).where(inArray(schema.items.id, itemIds)) : [];
    const byItem = new Map(items.map((i) => [i.id, i]));
    const byChallan = new Map(rows.map((r) => [r.id, r]));
    return {
      customerId: rows[0].customerId,
      brokerId: rows.find((r) => r.brokerId)?.brokerId ?? null,
      challans: rows.map((r) => ({ id: r.id, type: r.type, challanNo: r.challanNo, challanDate: r.challanDate })),
      lines: lines
        .filter((l) => l.qty > 0)
        .map((l) => {
          const it = l.itemId ? byItem.get(l.itemId) : undefined;
          return {
            itemId: l.itemId,
            name: l.name,
            description: [byChallan.get(l.challanId)?.challanNo, l.lotNo ? `Lot ${l.lotNo}` : '', l.taka ? `${l.taka} taka` : ''].filter(Boolean).join(' · '),
            hsn: l.hsn || it?.hsn || '',
            unit: l.unit || it?.unit || '',
            qty: l.qty,
            rate: l.rate || it?.rate || 0,
            stitches: l.stitches || it?.stitches || 0,
            gstRate: it?.gstRate ?? null,
          };
        }),
    };
  });

  app.get('/api/challans/:id', pre, async (req) => {
    const c = await getChallan(req.auth.tenantId!, (req.params as { id: string }).id);
    return hidesMoney(req) ? { ...c, lines: c.lines.map((l) => ({ ...l, rate: 0 })) } : c;
  });

  app.post('/api/challans', pre, async (req) => {
    const body = parse(challanSchema, req.body);
    const t = req.auth.tenantId!;
    const [cust] = await db.select().from(schema.customers).where(and(eq(schema.customers.id, body.customerId), eq(schema.customers.tenantId, t)));
    if (!cust) throw badRequest('Party not found');
    const id = await db.transaction(async (tx) => {
      const challanNo = body.challanNo?.trim() || (await nextSeriesNo(tx, t, `series_${body.type}`, CHALLAN_SERIES[body.type], body.challanDate, challanExists(tx, t, body.type)));
      const [c] = await tx
        .insert(schema.challans)
        .values({
          tenantId: t,
          type: body.type,
          challanNo,
          challanDate: body.challanDate,
          customerId: cust.id,
          customer: { name: cust.name, gstin: cust.gstin, stateCode: cust.stateCode, address: cust.address, city: cust.city, pincode: cust.pincode, phone: cust.phone },
          partyChallanNo: body.partyChallanNo,
          brokerId: body.brokerId ?? cust.brokerId ?? null,
          transport: body.transport,
          lrNo: body.lrNo,
          vehicleNo: body.vehicleNo,
          notes: body.notes,
          createdBy: req.auth.id,
        })
        .returning({ id: schema.challans.id });
      await writeLines(tx, t, c.id, body);
      return c.id;
    });
    const c = await getChallan(t, id);
    await logActivity(t, req.auth.id, `challan.${body.type.toLowerCase()}.create`, c.challanNo);
    return c;
  });

  app.put('/api/challans/:id', pre, async (req) => {
    const { id } = req.params as { id: string };
    const body = parse(challanSchema, req.body);
    const t = req.auth.tenantId!;
    const old = await getChallan(t, id);
    if (old.status !== 'open') throw badRequest(`Challan is ${old.status} — it cannot be edited`);
    if (old.type !== body.type) throw badRequest('Challan type cannot change');
    if (old.type === 'IN') {
      const used = old.lines.filter((l) => l.progress && l.progress.received - l.progress.pending > 0.0005);
      const keep = new Set(body.lines.map((l) => l.name));
      if (used.some((u) => !keep.has(u.name))) throw badRequest('Some lines already have outward challans — they cannot be removed');
    }
    const [cust] = await db.select().from(schema.customers).where(and(eq(schema.customers.id, body.customerId), eq(schema.customers.tenantId, t)));
    if (!cust) throw badRequest('Party not found');
    await db.transaction(async (tx) => {
      await tx
        .update(schema.challans)
        .set({
          challanNo: body.challanNo?.trim() || old.challanNo,
          challanDate: body.challanDate,
          customerId: cust.id,
          customer: { name: cust.name, gstin: cust.gstin, stateCode: cust.stateCode, address: cust.address, city: cust.city, pincode: cust.pincode, phone: cust.phone },
          partyChallanNo: body.partyChallanNo,
          brokerId: body.brokerId ?? null,
          transport: body.transport,
          lrNo: body.lrNo,
          vehicleNo: body.vehicleNo,
          notes: body.notes,
        })
        .where(eq(schema.challans.id, id));
      if (old.type === 'IN') {
        // Keep line ids that outward challans point to: update in place, insert new, delete unused.
        const oldLines = old.lines;
        for (let i = 0; i < body.lines.length; i++) {
          const l = body.lines[i];
          const match = oldLines[i];
          const vals = { sortOrder: i, itemId: l.itemId ?? null, name: l.name, hsn: l.hsn, unit: l.unit, lotNo: l.lotNo, taka: l.taka, qty: l.qty, stitches: l.stitches, rate: l.rate, notes: l.notes };
          if (match) await tx.update(schema.challanLines).set(vals).where(eq(schema.challanLines.id, match.id));
          else await tx.insert(schema.challanLines).values({ ...vals, challanId: id });
        }
        const extra = oldLines.slice(body.lines.length);
        for (const e of extra) {
          if (e.progress && e.progress.received - e.progress.pending > 0.0005) throw badRequest(`"${e.name}" already has outward challans`);
          await tx.delete(schema.challanLines).where(eq(schema.challanLines.id, e.id));
        }
        for (const l of await tx.select().from(schema.challanLines).where(eq(schema.challanLines.challanId, id))) {
          const p = old.lines.find((o) => o.id === l.id)?.progress;
          if (p && l.qty + 0.0005 < p.received - p.pending) throw badRequest(`"${l.name}": qty cannot be less than already processed (${r2(p.received - p.pending)})`);
        }
      } else {
        if (hidesMoney(req)) {
          // Rates are hidden from dispatch: keep the old bill rate for lines of the same item.
          for (const l of body.lines) if (!l.rate) l.rate = old.lines.find((o) => o.itemId && o.itemId === l.itemId)?.rate ?? 0;
        }
        await tx.delete(schema.challanLines).where(eq(schema.challanLines.challanId, id));
        await writeLines(tx, t, id, body, id);
      }
    });
    return getChallan(t, id);
  });

  app.post('/api/challans/:id/cancel', pre, async (req) => {
    const { id } = req.params as { id: string };
    const t = req.auth.tenantId!;
    const c = await getChallan(t, id);
    if (c.status === 'billed') throw badRequest(`Challan is billed in invoice ${c.invoiceNo} — cancel or edit that invoice first`);
    if (c.type === 'IN' && c.lines.some((l) => l.progress && l.progress.received - l.progress.pending > 0.0005)) throw badRequest('Outward challans exist against this inward challan — cancel them first');
    await db.update(schema.challans).set({ status: 'cancelled' }).where(eq(schema.challans.id, id));
    await logActivity(t, req.auth.id, 'challan.cancel', c.challanNo);
    return { ok: true };
  });

  app.delete('/api/challans/:id', pre, async (req) => {
    const { id } = req.params as { id: string };
    const t = req.auth.tenantId!;
    const c = await getChallan(t, id);
    if (c.status === 'billed') throw badRequest(`Challan is billed in invoice ${c.invoiceNo}`);
    if (c.type === 'IN') {
      const [{ n }] = await db
        .select({ n: dsql<number>`count(*)::int` })
        .from(schema.challanLines)
        .where(inArray(schema.challanLines.inwardLineId, c.lines.map((l) => l.id).length ? c.lines.map((l) => l.id) : ['00000000-0000-0000-0000-000000000000']));
      if (n > 0) throw badRequest('Outward challans exist against this inward challan');
    }
    await db.delete(schema.challans).where(eq(schema.challans.id, id));
    await logActivity(t, req.auth.id, 'challan.delete', c.challanNo);
    return { ok: true };
  });

  // ---- reports
  app.get('/api/reports/jobwork-stock', pre, async (req) => {
    const q = z.object({ customerId: z.string().uuid().optional(), all: z.coerce.boolean().optional() }).parse(req.query);
    const f = await getFeatures(req.auth.tenantId!);
    const rows = await pendingInward(req.auth.tenantId!, { customerId: q.customerId, onlyPending: !q.all });
    return { rows, alertDays1: f.alertDays1, alertDays2: f.alertDays2 };
  });

  app.get('/api/reports/broker-commission', pre, async (req) => {
    const q = z.object({ from: z.string(), to: z.string() }).parse(req.query);
    return db.execute(dsql`SELECT b.id "brokerId", b.name broker, i.invoice_no "invoiceNo", i.invoice_date::text "invoiceDate", i.customer->>'name' party,
        i.taxable::float taxable, i.broker_commission_pct::float pct, round(i.taxable * i.broker_commission_pct / 100, 2)::float commission, i.status
      FROM invoices i JOIN brokers b ON b.id = i.broker_id
      WHERE i.tenant_id = ${req.auth.tenantId!} AND i.invoice_date BETWEEN ${q.from} AND ${q.to} AND i.status <> 'cancelled'
      ORDER BY b.name, i.invoice_date, i.invoice_no`);
  });
}
