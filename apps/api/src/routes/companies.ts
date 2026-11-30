import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, eq, inArray, sql as dsql } from 'drizzle-orm';
import { STATES } from '@gst/shared';
import { db, schema } from '../db/client';
import { badRequest, notFound } from '../lib/errors';
import { parse } from '../lib/validate';
import { logActivity } from '../lib/util';
import { createCompany, groupRoot, groupTenantIds } from '../services/tenants';

const roleEnum = z.enum(['admin', 'accountant', 'dispatch', 'ca', 'staff']);

export default async function companyRoutes(app: FastifyInstance) {
  const pre = { preHandler: [app.authenticate, app.requireTenant] };
  const adm = { preHandler: [app.authenticate, app.requireTenantAdmin] };

  /** Firms this user can open: own firm + firms shared with them. */
  app.get('/api/companies', pre, async (req) => {
    const rows = await db.execute<{ id: string; business_name: string; parent_id: string | null; role: string; name: string | null; gstin: string | null; city: string | null }>(dsql`
      SELECT t.id, t.business_name, t.parent_id, a.role, s.value->>'name' name, s.value->>'gstin' gstin, s.value->>'city' city
      FROM (SELECT ${req.auth.homeTenantId}::uuid tenant_id, (SELECT role FROM users WHERE id = ${req.auth.id}) role
            UNION SELECT tenant_id, role FROM user_tenants WHERE user_id = ${req.auth.id}) a
      JOIN tenants t ON t.id = a.tenant_id
      LEFT JOIN settings s ON s.tenant_id = t.id AND s.key = 'company'
      WHERE t.status = 'active'
      ORDER BY t.parent_id NULLS FIRST, t.created_at`);
    const root = await groupRoot(req.auth.tenantId!);
    const count = (await groupTenantIds(root.id)).length;
    return {
      companies: rows.map((r) => ({ id: r.id, name: r.name || r.business_name, gstin: r.gstin ?? '', city: r.city ?? '', role: r.role, isMain: !r.parent_id, active: r.id === req.auth.tenantId })),
      used: count,
      max: root.maxCompanies,
    };
  });

  app.post('/api/companies', adm, async (req) => {
    const body = parse(
      z.object({
        businessName: z.string().trim().min(1, 'Firm name is required').max(200),
        gstin: z.string().trim().toUpperCase().max(15).default(''),
        stateCode: z.string().trim().max(2).refine((v) => !v || STATES.some((s) => s.code === v), 'Unknown state').default(''),
      }),
      req.body,
    );
    const root = await groupRoot(req.auth.tenantId!);
    const t = await createCompany(root.id, req.auth.id, body);
    await logActivity(root.id, req.auth.id, 'company.create', t.businessName);
    return t;
  });

  // ---- users of the open firm, including people from other firms of the group who were given access
  app.get('/api/users', adm, async (req) => {
    const t = req.auth.tenantId!;
    const own = await db
      .select({ id: schema.users.id, name: schema.users.name, username: schema.users.username, role: schema.users.role, isActive: schema.users.isActive, lastLoginAt: schema.users.lastLoginAt })
      .from(schema.users)
      .where(eq(schema.users.tenantId, t))
      .orderBy(schema.users.createdAt);
    const shared = await db
      .select({ id: schema.users.id, name: schema.users.name, username: schema.users.username, role: schema.userTenants.role, isActive: schema.users.isActive, lastLoginAt: schema.users.lastLoginAt })
      .from(schema.userTenants)
      .innerJoin(schema.users, eq(schema.users.id, schema.userTenants.userId))
      .where(eq(schema.userTenants.tenantId, t));
    return [...own.map((u) => ({ ...u, shared: false })), ...shared.map((u) => ({ ...u, shared: true }))];
  });

  /** People of other firms in the group who could be given access here. */
  app.get('/api/users/group', adm, async (req) => {
    const root = await groupRoot(req.auth.tenantId!);
    const ids = await groupTenantIds(root.id);
    return db
      .select({ id: schema.users.id, name: schema.users.name, username: schema.users.username, role: schema.users.role, tenantId: schema.users.tenantId })
      .from(schema.users)
      .where(and(inArray(schema.users.tenantId, ids), dsql`${schema.users.tenantId} <> ${req.auth.tenantId}`));
  });

  app.post('/api/users/access', adm, async (req) => {
    const body = parse(z.object({ userId: z.string().uuid(), role: roleEnum }), req.body);
    const t = req.auth.tenantId!;
    const root = await groupRoot(t);
    const ids = await groupTenantIds(root.id);
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, body.userId));
    if (!u || !u.tenantId || !ids.includes(u.tenantId)) throw notFound('User not found in your group');
    if (u.tenantId === t) throw badRequest('This user already belongs to this firm');
    const [own] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, t));
    const [{ n }] = await db.execute<{ n: number }>(dsql`SELECT ((SELECT count(*) FROM users WHERE tenant_id = ${t}) + (SELECT count(*) FROM user_tenants WHERE tenant_id = ${t} AND user_id <> ${u.id}))::int n`);
    if (n >= own.maxUsers) throw badRequest(`This firm allows ${own.maxUsers} users. Contact support to add more.`);
    await db
      .insert(schema.userTenants)
      .values({ userId: u.id, tenantId: t, role: body.role })
      .onConflictDoUpdate({ target: [schema.userTenants.userId, schema.userTenants.tenantId], set: { role: body.role } });
    await logActivity(t, req.auth.id, 'user.access', `${u.username} → ${body.role}`);
    return { ok: true };
  });

  app.delete('/api/users/:id/access', adm, async (req) => {
    const { id } = req.params as { id: string };
    if (id === req.auth.id) throw badRequest('You cannot remove your own access');
    await db.delete(schema.userTenants).where(and(eq(schema.userTenants.userId, id), eq(schema.userTenants.tenantId, req.auth.tenantId!)));
    return { ok: true };
  });
}
