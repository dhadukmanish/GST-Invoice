/**
 * Staff roles inside a client account. 'staff' is the old name of 'accountant' (kept for existing users).
 * The API enforces these rules (plugins/auth); the web app only hides what a role cannot use.
 */
export type TenantRole = 'admin' | 'accountant' | 'staff' | 'dispatch' | 'ca';

export const ROLES: Record<Exclude<TenantRole, 'staff'>, { name: string; description: string }> = {
  admin: { name: 'Owner / Admin', description: 'Everything, including settings, templates and users' },
  accountant: { name: 'Accountant (Munim)', description: 'Billing, challans, payments and GST reports — no settings' },
  dispatch: { name: 'Dispatch operator', description: 'Inward / outward challans only — rates and party balances stay hidden' },
  ca: { name: 'CA / Auditor', description: 'View-only: invoices, payments, ledgers and GST reports' },
};
export const roleName = (r?: string | null) => (r === 'staff' ? ROLES.accountant.name : r && r in ROLES ? ROLES[r as keyof typeof ROLES].name : r ?? '');

export type Permission = 'settings' | 'bill' | 'challan' | 'money' | 'write';

export function can(role: string | null | undefined, p: Permission): boolean {
  switch (role) {
    case 'admin':
      return true;
    case 'accountant':
    case 'staff':
      return p !== 'settings';
    case 'dispatch':
      return p === 'challan' || p === 'write';
    case 'ca':
      return p === 'money';
    default:
      return false;
  }
}

/** Server-side route rules for the limited roles. Full roles (admin / accountant) pass here. */
export function routeAllowed(role: string, method: string, url: string): boolean {
  const path = url.split('?')[0];
  if (role === 'admin' || role === 'accountant' || role === 'staff' || role === 'superadmin') return true;
  if (path === '/api/auth/change-password' || path === '/api/auth/me' || path === '/api/auth/language' || path === '/api/auth/switch' || path === '/api/companies') return true;
  if (role === 'ca') return method === 'GET';
  if (role === 'dispatch') {
    if (method === 'GET') {
      if (/^\/api\/customers\/[^/]+\/(ledger|last-rates)$/.test(path)) return false;
      return [
        '/api/customers',
        '/api/items',
        '/api/brokers',
        '/api/challans',
        '/api/settings/features',
        '/api/settings/invoice',
        '/api/settings/challan-series',
        '/api/settings/company',
        '/api/templates',
        '/api/reports/jobwork-stock',
        '/api/search',
      ].some((p) => path === p || path.startsWith(`${p}/`));
    }
    if (path.startsWith('/api/challans')) return !path.startsWith('/api/challans/invoice-draft');
    if (method === 'POST' && path === '/api/customers') return true;
    return false;
  }
  return false;
}
