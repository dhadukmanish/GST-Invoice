import { and, eq, inArray, sql as dsql } from 'drizzle-orm';
import { addDays, todayIST } from '@gst/shared';
import { db, schema } from '../db/client';
import { badRequest } from '../lib/errors';
import { companyState, saveInvoice } from './invoices';
import { getInvoiceSettings, getSetting, setSetting } from './settings';

interface SampleIds { customers: string[]; items: string[]; invoices: string[]; at: string }

export async function sampleStatus(tenantId: string) {
  const s = await getSetting<Partial<SampleIds>>(tenantId, 'sample');
  const [{ inv }] = await db.execute<{ inv: number }>(dsql`SELECT count(*)::int inv FROM invoices WHERE tenant_id = ${tenantId}`);
  return { loaded: Boolean(s.at), loadedAt: s.at ?? null, canLoad: !s.at && inv === 0 };
}

/** One click: a few customers, items, invoices and a payment so a new client can try every screen. */
export async function loadSample(tenantId: string, userId: string) {
  const st = await sampleStatus(tenantId);
  if (st.loaded) throw badRequest('Sample data is already loaded');
  if (!st.canLoad) throw badRequest('Sample data can only be added to a firm with no invoices yet');
  const state = (await companyState(tenantId)) || '24';
  const other = state === '27' ? '24' : '27';
  const gst = (await getInvoiceSettings(tenantId)).defaultGstRate;

  const custs = await db
    .insert(schema.customers)
    .values([
      { tenantId, name: 'Sample — Krishna Fabrics', gstin: '', stateCode: state, phone: '9800000001', city: 'Surat', address: 'Ring Road, Textile Market' },
      { tenantId, name: 'Sample — Mumbai Garments', gstin: '', stateCode: other, phone: '9800000002', city: other === '27' ? 'Mumbai' : 'Ahmedabad', address: 'Plot 8, Industrial Estate' },
      { tenantId, name: 'Sample — Walk-in Customer', stateCode: state, city: '' },
    ])
    .returning();
  const items = await db
    .insert(schema.items)
    .values([
      { tenantId, name: 'Sample — Cotton Fabric', hsn: '5208', unit: 'MTR', rate: 120, gstRate: 5 },
      { tenantId, name: 'Sample — Printed Saree', hsn: '5407', unit: 'PCS', rate: 850, gstRate: 5 },
      { tenantId, name: 'Sample — Embroidery Job Work', hsn: '998821', unit: 'PCS', rate: 45, gstRate: 5 },
      { tenantId, name: 'Sample — Packing Box', hsn: '4819', unit: 'PCS', rate: 25, gstRate: gst },
    ])
    .returning();

  const today = todayIST();
  const line = (i: number, qty: number) => ({ itemId: items[i].id, name: items[i].name, description: '', hsn: items[i].hsn, unit: items[i].unit, qty, rate: items[i].rate, discountPct: 0, gstRate: items[i].gstRate, stitches: 0, lotNo: '', taka: 0 });
  const base = { invoiceNo: '', priceIncludesTax: false, discount: 0, notes: 'Sample invoice — remove all sample data from the Dashboard', shipTo: '', extra: {}, challanIds: [] as string[] };
  const inv = [
    await saveInvoice(tenantId, userId, { ...base, invoiceDate: addDays(today, -25), dueDate: addDays(today, -10), customerId: custs[0].id, placeOfSupply: state, lines: [line(0, 250), line(3, 20)], payment: { amount: 10000, mode: 'UPI', reference: 'SAMPLE-UPI' } }),
    await saveInvoice(tenantId, userId, { ...base, invoiceDate: addDays(today, -6), dueDate: addDays(today, 9), customerId: custs[1].id, placeOfSupply: other, lines: [line(1, 40), line(2, 300)] }),
    await saveInvoice(tenantId, userId, { ...base, invoiceDate: today, dueDate: today, customerId: custs[2].id, placeOfSupply: state, lines: [line(1, 2)], payment: { amount: 99_999_999, mode: 'Cash', reference: '' } }),
  ];
  await setSetting(tenantId, 'sample', { customers: custs.map((c) => c.id), items: items.map((i) => i.id), invoices: inv, at: new Date().toISOString() } satisfies SampleIds);
  return { customers: custs.length, items: items.length, invoices: inv.length };
}

/** Removes only what loadSample added. Customers / items the client has since used elsewhere are kept. */
export async function clearSample(tenantId: string) {
  const s = await getSetting<Partial<SampleIds>>(tenantId, 'sample');
  if (!s.at) throw badRequest('No sample data to remove');
  await db.transaction(async (tx) => {
    if (s.invoices?.length) await tx.delete(schema.invoices).where(and(eq(schema.invoices.tenantId, tenantId), inArray(schema.invoices.id, s.invoices)));
    for (const id of s.customers ?? []) {
      await tx.execute(dsql`DELETE FROM customers c WHERE c.id = ${id} AND c.tenant_id = ${tenantId}
        AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.customer_id = c.id) AND NOT EXISTS (SELECT 1 FROM challans h WHERE h.customer_id = c.id)`);
    }
    if (s.items?.length) await tx.delete(schema.items).where(and(eq(schema.items.tenantId, tenantId), inArray(schema.items.id, s.items)));
    const [{ n }] = await tx.execute<{ n: number }>(dsql`SELECT count(*)::int n FROM invoices WHERE tenant_id = ${tenantId}`);
    if (n === 0) {
      // Nothing real was billed yet: start the series again from 1.
      const cur = await getSetting<Record<string, unknown>>(tenantId, 'invoice', tx);
      await setSetting(tenantId, 'invoice', { ...cur, nextNumber: 1 }, tx);
    }
    await tx.delete(schema.settings).where(and(eq(schema.settings.tenantId, tenantId), eq(schema.settings.key, 'sample')));
  });
  return { ok: true };
}
