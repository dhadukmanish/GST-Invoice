import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sql as dsql } from 'drizzle-orm';
import { can } from '@gst/shared';
import { db } from '../db/client';
import { logActivity } from '../lib/util';
import { clearSample, loadSample, sampleStatus } from '../services/sample';

export default async function toolRoutes(app: FastifyInstance) {
  const pre = { preHandler: [app.authenticate, app.requireTenant] };
  const adm = { preHandler: [app.authenticate, app.requireTenantAdmin] };

  /** Ctrl+K quick search across invoices, customers, items and challans of the open firm. */
  app.get('/api/search', pre, async (req) => {
    const { q } = z.object({ q: z.string().trim().max(60).default('') }).parse(req.query);
    if (q.length < 2) return { invoices: [], customers: [], items: [], challans: [] };
    const t = req.auth.tenantId!;
    const like = `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
    const money = can(req.auth.role, 'money');
    const [invoices, customers, items, challans] = await Promise.all([
      money
        ? db.execute<{ id: string; no: string; date: string; customer: string; total: number; status: string }>(dsql`
            SELECT i.id, i.invoice_no no, i.invoice_date::text date, c.name customer, i.total::float total, i.status
            FROM invoices i JOIN customers c ON c.id = i.customer_id
            WHERE i.tenant_id = ${t} AND (i.invoice_no ILIKE ${like} OR c.name ILIKE ${like})
            ORDER BY i.invoice_date DESC, i.created_at DESC LIMIT 6`)
        : Promise.resolve([]),
      db.execute<{ id: string; name: string; gstin: string; city: string; phone: string }>(dsql`
        SELECT id, name, gstin, city, phone FROM customers
        WHERE tenant_id = ${t} AND (name ILIKE ${like} OR gstin ILIKE ${like} OR phone ILIKE ${like} OR city ILIKE ${like})
        ORDER BY name LIMIT 6`),
      db.execute<{ id: string; name: string; hsn: string; rate: number }>(dsql`
        SELECT id, name, hsn, rate::float rate FROM items WHERE tenant_id = ${t} AND (name ILIKE ${like} OR hsn ILIKE ${like}) ORDER BY name LIMIT 6`),
      db.execute<{ id: string; no: string; type: string; date: string; customer: string }>(dsql`
        SELECT h.id, h.challan_no no, h.type, h.challan_date::text date, c.name customer
        FROM challans h JOIN customers c ON c.id = h.customer_id
        WHERE h.tenant_id = ${t} AND (h.challan_no ILIKE ${like} OR h.party_challan_no ILIKE ${like} OR c.name ILIKE ${like})
        ORDER BY h.challan_date DESC LIMIT 6`),
    ]);
    return {
      invoices: [...invoices].map((r) => (money ? r : { ...r, total: null })),
      customers: [...customers],
      items: [...items].map((r) => (money ? r : { ...r, rate: null })),
      challans: [...challans],
    };
  });

  app.get('/api/sample', adm, async (req) => sampleStatus(req.auth.tenantId!));
  app.post('/api/sample', adm, async (req) => {
    const r = await loadSample(req.auth.tenantId!, req.auth.id);
    await logActivity(req.auth.tenantId, req.auth.id, 'sample.load');
    return r;
  });
  app.delete('/api/sample', adm, async (req) => {
    const r = await clearSample(req.auth.tenantId!);
    await logActivity(req.auth.tenantId, req.auth.id, 'sample.clear');
    return r;
  });
}
