import fp from 'fastify-plugin';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { routeAllowed, todayIST } from '@gst/shared';
import { db, schema } from '../db/client';
import { HttpError, forbidden, unauthorized } from '../lib/errors';
import { getPlatform } from '../services/platform';

export interface AuthUser {
  id: string;
  role: 'superadmin' | 'admin' | 'accountant' | 'staff' | 'dispatch' | 'ca';
  name: string;
  username: string;
  /** Firm currently open (may differ from the user's own firm when multi-company). */
  tenantId: string | null;
  homeTenantId: string | null;
  impersonatedBy?: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthUser;
  }
  interface FastifyInstance {
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireSuper: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireTenant: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireTenantAdmin: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}
declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string; tv: number; imp?: string; tid?: string };
  }
}

/**
 * Throws when a client's subscription is suspended or past its validity date.
 * Extra firms (multi-company) follow their main account's validity and status.
 */
export async function assertTenantUsable(tenantId: string) {
  const [own] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId));
  if (!own) throw unauthorized('Account not found');
  if (own.status !== 'active') throw new HttpError(403, 'This firm is suspended. Please contact support.', { code: 'SUSPENDED' });
  const [t] = own.parentId ? await db.select().from(schema.tenants).where(eq(schema.tenants.id, own.parentId)) : [own];
  if (!t) throw unauthorized('Account not found');
  const support = (await getPlatform('branding')) as { supportPhone?: string };
  const contact = support.supportPhone ? ` Contact support: ${support.supportPhone}.` : ' Please contact support.';
  if (t.status !== 'active') throw new HttpError(403, `This account is suspended.${contact}`, { code: 'SUSPENDED' });
  if (t.validUntil < todayIST()) throw new HttpError(402, `Your subscription expired on ${t.validUntil.split('-').reverse().join('-')}.${contact}`, { code: 'EXPIRED' });
  return own;
}

/** Firm + role this user works in: own firm, or another firm of the group they were given access to. */
export async function resolveAccess(user: { id: string; tenantId: string | null; role: string }, tid?: string | null) {
  if (!user.tenantId || !tid || tid === user.tenantId) return { tenantId: user.tenantId, role: user.role };
  const [m] = await db.select().from(schema.userTenants).where(and(eq(schema.userTenants.userId, user.id), eq(schema.userTenants.tenantId, tid)));
  return m ? { tenantId: tid, role: m.role } : null;
}

export default fp(async (app) => {
  app.decorateRequest('auth', null as unknown as AuthUser);

  app.decorate('authenticate', async (req: FastifyRequest) => {
    let payload: { sub: string; tv: number; imp?: string; tid?: string };
    try {
      payload = await req.jwtVerify();
    } catch {
      throw unauthorized();
    }
    const [u] = await db.select().from(schema.users).where(eq(schema.users.id, payload.sub));
    if (!u || !u.isActive || u.tokenVersion !== payload.tv) throw unauthorized();
    const access = await resolveAccess(u, payload.tid);
    if (!access) throw unauthorized('You no longer have access to this firm. Please sign in again.');
    if (access.tenantId && !payload.imp) await assertTenantUsable(access.tenantId);
    req.auth = { id: u.id, role: access.role as AuthUser['role'], name: u.name, username: u.username, tenantId: access.tenantId, homeTenantId: u.tenantId, impersonatedBy: payload.imp };
    if (!routeAllowed(access.role, req.method, req.url)) {
      throw forbidden(access.role === 'ca' ? 'View-only access (CA / Auditor)' : 'Your role does not have access to this');
    }
  });

  app.decorate('requireSuper', async (req: FastifyRequest) => {
    if (req.auth?.role !== 'superadmin' || req.auth.impersonatedBy) throw forbidden();
  });
  app.decorate('requireTenant', async (req: FastifyRequest) => {
    if (!req.auth?.tenantId) throw forbidden('Open a client account to use this');
  });
  app.decorate('requireTenantAdmin', async (req: FastifyRequest) => {
    if (!req.auth?.tenantId || req.auth.role !== 'admin') throw forbidden('Only the account admin can change this');
  });
});

/** Dispatch operators never see rates or party balances. */
export const hidesMoney = (req: FastifyRequest) => req.auth?.role === 'dispatch';
