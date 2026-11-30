import bcrypt from 'bcryptjs';
import { and, eq, or } from 'drizzle-orm';
import { PRESETS, stateFromGstin } from '@gst/shared';
import { db, schema } from '../db/client';
import { badRequest } from '../lib/errors';
import { DEFAULT_INVOICE_SETTINGS, setSetting } from './settings';
import { getPlatformDefaults } from './platform';

/** Invoice settings, terms and template a new firm starts with (super admin's global defaults). */
async function starter() {
  const d = await getPlatformDefaults();
  return {
    terms: d.terms,
    invoice: { ...DEFAULT_INVOICE_SETTINGS, defaultGstRate: d.defaultGstRate, hsnDigits: d.hsnDigits, prefix: d.prefix, dueDays: d.dueDays, priceIncludesTax: d.priceIncludesTax, roundOff: d.roundOff },
    template: { name: PRESETS[d.template].name, config: PRESETS[d.template].config },
    language: d.language,
  };
}

export interface NewTenant {
  businessName: string;
  contactName: string;
  phone: string;
  email: string;
  stateCode: string;
  gstin: string;
  plan: string;
  subscription: 'trial' | 'paid';
  validUntil: string;
  maxUsers: number;
  maxCompanies: number;
  whatsappAllowed: boolean;
  notes: string;
  username: string;
  password: string;
  adminName: string;
}

/** Creates a client account: tenant + admin login + starter settings + default template. */
export async function createTenant(input: NewTenant) {
  const [taken] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.username, input.username));
  if (taken) throw badRequest(`Username "${input.username}" is already used. Choose another.`);
  const hash = await bcrypt.hash(input.password, 10);
  const st = await starter();
  return db.transaction(async (tx) => {
    const [t] = await tx
      .insert(schema.tenants)
      .values({
        businessName: input.businessName,
        contactName: input.contactName,
        phone: input.phone,
        email: input.email,
        plan: input.plan,
        subscription: input.subscription,
        validUntil: input.validUntil,
        maxUsers: input.maxUsers,
        maxCompanies: input.maxCompanies,
        whatsappAllowed: input.whatsappAllowed,
        notes: input.notes,
      })
      .returning();
    await tx.insert(schema.users).values({ tenantId: t.id, role: 'admin', name: input.adminName || input.contactName || 'Admin', username: input.username, passwordHash: hash, language: st.language });
    await setSetting(
      t.id,
      'company',
      { name: input.businessName, gstin: input.gstin, stateCode: input.stateCode || stateFromGstin(input.gstin), phone: input.phone, email: input.email, terms: st.terms },
      tx,
    );
    await setSetting(t.id, 'invoice', st.invoice, tx);
    await tx.insert(schema.printTemplates).values({ tenantId: t.id, ...st.template, isDefault: true });
    return t;
  });
}

/** Main account of a multi-company group (a firm's parent, or itself). */
export async function groupRoot(tenantId: string) {
  const [t] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId));
  if (!t) throw badRequest('Account not found');
  if (!t.parentId) return t;
  const [root] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, t.parentId));
  return root;
}

export async function groupTenantIds(rootId: string): Promise<string[]> {
  const rows = await db.select({ id: schema.tenants.id }).from(schema.tenants).where(or(eq(schema.tenants.id, rootId), eq(schema.tenants.parentId, rootId)));
  return rows.map((r) => r.id);
}

/**
 * Adds another firm to a group. Its validity / plan come from the main account; the creator and the
 * main account's admins get admin access to it.
 */
export async function createCompany(rootId: string, creatorId: string, input: { businessName: string; gstin: string; stateCode: string }) {
  const [root] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, rootId));
  const ids = await groupTenantIds(rootId);
  if (ids.length >= root.maxCompanies) throw badRequest(`Your plan allows ${root.maxCompanies} firm(s). Contact support to add more.`);
  const st = await starter();
  return db.transaction(async (tx) => {
    const [t] = await tx
      .insert(schema.tenants)
      .values({
        businessName: input.businessName,
        contactName: root.contactName,
        phone: root.phone,
        email: root.email,
        plan: root.plan,
        subscription: root.subscription,
        validUntil: root.validUntil,
        maxUsers: root.maxUsers,
        whatsappAllowed: root.whatsappAllowed,
        parentId: root.id,
        maxCompanies: 1,
      })
      .returning();
    await setSetting(t.id, 'company', { name: input.businessName, gstin: input.gstin, stateCode: input.stateCode || stateFromGstin(input.gstin), phone: root.phone, email: root.email, terms: st.terms }, tx);
    await setSetting(t.id, 'invoice', st.invoice, tx);
    await tx.insert(schema.printTemplates).values({ tenantId: t.id, ...st.template, isDefault: true });
    const admins = await tx
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(and(eq(schema.users.tenantId, root.id), eq(schema.users.role, 'admin')));
    const userIds = [...new Set([creatorId, ...admins.map((a) => a.id)])];
    await tx.insert(schema.userTenants).values(userIds.map((userId) => ({ userId, tenantId: t.id, role: 'admin' }))).onConflictDoNothing();
    return t;
  });
}
