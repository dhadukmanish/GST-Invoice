import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Building2,
  ChevronDown,
  FileText,
  Home,
  IndianRupee,
  Inbox,
  KeyRound,
  Languages,
  LayoutTemplate,
  LogOut,
  Menu,
  MessageCircle,
  Package,
  Plus,
  Settings2,
  ShieldCheck,
  Users,
  UserCog,
  ArrowDownToLine,
  ArrowUpFromLine,
  Handshake,
  X,
} from 'lucide-react';
import { LANGUAGES, fmtDate, type Lang } from '@gst/shared';
import { useAuth } from '@/lib/store';
import { api, queryClient } from '@/lib/api';
import { CompanySwitcher } from './CompanySwitcher';
import { QuickSearch } from './QuickSearch';
import { challanTypes, useCan, useFeatures } from '@/lib/hooks';
import { roleName, type Permission } from '@gst/shared';
import { cx } from './ui';
import { useT } from '@/lib/i18n';

export type NavItem = { to: string; label: string; icon: ReactNode; adminOnly?: boolean; end?: boolean; feature?: 'IN' | 'OUT' | 'brokers'; perm?: Permission | Permission[] };

export const TENANT_NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Main',
    items: [
      { to: '/', label: 'Dashboard', icon: <Home className="h-4 w-4" />, end: true, perm: 'money' },
      { to: '/invoices', label: 'Sales Invoices', icon: <FileText className="h-4 w-4" />, perm: 'money' },
      { to: '/payments', label: 'Payments', icon: <IndianRupee className="h-4 w-4" />, perm: 'money' },
    ],
  },
  {
    section: 'Job Work',
    items: [
      { to: '/challans?type=IN', label: 'Inward Challans', icon: <ArrowDownToLine className="h-4 w-4" />, feature: 'IN' },
      { to: '/challans?type=OUT', label: 'Outward Challans', icon: <ArrowUpFromLine className="h-4 w-4" />, feature: 'OUT' },
    ],
  },
  {
    section: 'Masters',
    items: [
      { to: '/customers', label: 'Customers', icon: <Users className="h-4 w-4" /> },
      { to: '/items', label: 'Items', icon: <Package className="h-4 w-4" /> },
      { to: '/brokers', label: 'Brokers', icon: <Handshake className="h-4 w-4" />, feature: 'brokers' },
    ],
  },
  { section: 'Reports', items: [{ to: '/reports', label: 'Reports', icon: <BarChart3 className="h-4 w-4" /> }] },
  {
    section: 'Settings',
    items: [
      { to: '/settings/company', label: 'Company', icon: <Building2 className="h-4 w-4" />, adminOnly: true },
      { to: '/settings/invoice', label: 'Invoice & Workflow', icon: <Settings2 className="h-4 w-4" />, adminOnly: true },
      { to: '/settings/templates', label: 'Invoice Templates', icon: <LayoutTemplate className="h-4 w-4" />, adminOnly: true },
      { to: '/settings/whatsapp', label: 'WhatsApp', icon: <MessageCircle className="h-4 w-4" />, adminOnly: true },
      { to: '/settings/users', label: 'Users', icon: <UserCog className="h-4 w-4" />, adminOnly: true },
    ],
  },
];

const ADMIN_NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Super Admin',
    items: [
      { to: '/admin', label: 'Clients', icon: <ShieldCheck className="h-4 w-4" />, end: true },
      { to: '/admin/requests', label: 'Requests', icon: <Inbox className="h-4 w-4" /> },
      { to: '/admin/settings', label: 'Platform Settings', icon: <Settings2 className="h-4 w-4" /> },
    ],
  },
];

/** Menu sections with only the items this user's role and the firm's features allow. */
export function useVisibleNav(nav: typeof TENANT_NAV) {
  const role = useAuth((s) => s.session?.user.role);
  const tenant = useAuth((s) => s.session?.user.tenantId);
  const f = useFeatures();
  const ct = challanTypes(f.data);
  const allow = useCan();
  const permOk = (i: NavItem) => !i.perm || (Array.isArray(i.perm) ? i.perm : [i.perm]).some((p) => allow(p));
  const on = (i: NavItem) => permOk(i) && (!i.feature || (tenant && (i.feature === 'brokers' ? !!f.data?.brokers : ct[i.feature])));
  return nav.map((g) => ({ ...g, items: g.items.filter((i) => (!i.adminOnly || role === 'admin') && on(i)) })).filter((g) => g.items.length);
}

function Sidebar({ nav, onNavigate, appName, sub }: { nav: typeof TENANT_NAV; onNavigate?: () => void; appName: string; sub: string }) {
  const loc = useLocation();
  const t = useT();
  const groups = useVisibleNav(nav);
  return (
    <div className="flex h-full flex-col bg-slate-200 text-slate-700">
      <div className="flex items-center gap-2.5 px-4 pb-3 pt-4">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-brand-600 text-sm font-bold text-white">₹</span>
        <div className="min-w-0">
          <div className="truncate text-[15px] font-bold text-slate-900">{appName}</div>
          <div className="truncate text-[11px] text-slate-600">{sub}</div>
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pb-6">
        {groups.map(({ section, items }) => {
          return (
            <div key={section}>
              <div className="mx-3 mb-1 mt-4 text-[11px] font-semibold text-slate-500">{t(section)}</div>
              {items.map((i) => (
                <NavLink key={i.to} to={i.to} end={i.end} onClick={onNavigate} className={({ isActive }) =>
                    cx(
                      'relative my-0.5 flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors',
                      (i.to.includes('?') ? `${loc.pathname}${loc.search}`.startsWith(i.to) : isActive)
                        ? 'bg-white font-semibold text-brand-700 shadow-fluent before:absolute before:bottom-2 before:left-0 before:top-2 before:w-[3px] before:rounded-full before:bg-brand-600'
                        : 'hover:bg-white/60 hover:text-slate-900',
                    )
                  }>
                  {i.icon}
                  {t(i.label)}
                </NavLink>
              ))}
            </div>
          );
        })}
      </nav>
    </div>
  );
}

function UserMenu() {
  const session = useAuth((s) => s.session);
  const setSession = useAuth((s) => s.setSession);
  const t = useT();
  const setLang = async (language: Lang) => {
    if (!session) return;
    setSession({ ...session, user: { ...session.user, language } });
    await api.put('/api/auth/language', { language }).catch(() => undefined);
  };
  const logout = useAuth((s) => s.logout);
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  if (!session) return null;
  return (
    <div className="relative">
      <button className="flex items-center gap-2 rounded px-2 py-1 text-sm text-slate-700 hover:bg-white" onClick={() => setOpen(!open)}>
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-700">{(session.user.name || session.user.username).slice(0, 2).toUpperCase()}</span>
        <span className="hidden max-w-[140px] truncate sm:block">{session.user.name || session.user.username}</span>
        <ChevronDown className="h-4 w-4" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-1 w-56 rounded-lg bg-white py-1 shadow-fluent28">
            <div className="border-b border-line px-3 py-2 text-xs text-slate-500">
              {t('Signed in as')} <b className="text-slate-700">{session.user.username}</b>
              <div>{roleName(session.user.role)}</div>
            </div>
            {session.user.role !== 'superadmin' && (
              <div className="border-b border-line px-3 py-2">
                <div className="mb-1.5 flex items-center gap-1.5 text-xs text-slate-500"><Languages className="h-3.5 w-3.5" /> {t('Language')}</div>
                <div className="grid grid-cols-3 gap-1">
                  {(Object.keys(LANGUAGES) as Lang[]).map((l) => (
                    <button
                      key={l}
                      className={cx('rounded px-1 py-1 text-xs font-semibold', (session.user.language ?? 'en') === l ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200')}
                      onClick={() => setLang(l)}
                    >
                      {LANGUAGES[l]}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => { setOpen(false); nav(session.user.role === 'superadmin' ? '/admin/account' : '/account'); }}>
              <KeyRound className="h-4 w-4" /> {t('Change password')}
            </button>
            <button className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50" onClick={() => { logout(); queryClient.clear(); nav('/login'); }}>
              <LogOut className="h-4 w-4" /> {t('Sign out')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

const TITLES: [RegExp, string][] = [
  [/^\/$/, 'Dashboard'],
  [/^\/invoices\/new/, 'New Invoice'],
  [/^\/invoices\/[^/]+\/edit/, 'Edit Invoice'],
  [/^\/invoices\/./, 'Invoice'],
  [/^\/invoices/, 'Sales Invoices'],
  [/^\/payments/, 'Payments'],
  [/^\/challans\/new/, 'New Challan'],
  [/^\/challans\/[^/]+\/edit/, 'Edit Challan'],
  [/^\/challans\/./, 'Challan'],
  [/^\/challans/, 'Challans'],
  [/^\/brokers/, 'Brokers'],
  [/^\/customers\/./, 'Customer Ledger'],
  [/^\/customers/, 'Customers'],
  [/^\/items/, 'Items'],
  [/^\/reports/, 'Reports'],
  [/^\/settings\/company/, 'Company'],
  [/^\/settings\/invoice/, 'Invoice Settings'],
  [/^\/settings\/templates/, 'Invoice Templates'],
  [/^\/settings\/whatsapp/, 'WhatsApp'],
  [/^\/settings\/users/, 'Users'],
  [/^\/account/, 'Account'],
  [/^\/admin\/clients\/./, 'Client'],
  [/^\/admin\/requests/, 'Requests'],
  [/^\/admin\/settings/, 'Platform Settings'],
  [/^\/admin/, 'Clients'],
];

export function AppLayout({ admin }: { admin?: boolean }) {
  const session = useAuth((s) => s.session);
  const stopImp = useAuth((s) => s.stopImpersonating);
  const [drawer, setDrawer] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => setDrawer(false), [loc.pathname]);
  const appName = String(session?.branding?.appName || 'GST Invoice');
  const sub = admin ? 'Super Admin' : session?.tenant?.businessName ?? '';
  const tr = useT();
  const title = tr(TITLES.find(([re]) => re.test(loc.pathname))?.[1] ?? '');
  const t = session?.tenant;
  const navDef = admin ? ADMIN_NAV : TENANT_NAV;
  const allow = useCan();
  const canBill = allow('bill');
  const isDispatch = session?.user.role === 'dispatch';

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 lg:block">
        <Sidebar nav={navDef} appName={appName} sub={sub} />
      </aside>
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85%] shadow-xl">
            <button className="absolute right-2 top-4 z-10 rounded p-1.5 text-slate-500 hover:bg-white hover:text-slate-900" onClick={() => setDrawer(false)}>
              <X className="h-5 w-5" />
            </button>
            <Sidebar nav={navDef} appName={appName} sub={sub} onNavigate={() => setDrawer(false)} />
          </div>
        </div>
      )}

      <div className="min-h-screen bg-slate-200 lg:pl-60">
        {session?.impersonating && (
          <div className="flex flex-wrap items-center justify-center gap-2 bg-purple-700 px-4 py-2 text-center text-xs text-white">
            Viewing as client <b>{t?.businessName}</b> (support mode)
            <button
              className="rounded bg-white/20 px-2 py-0.5 font-semibold hover:bg-white/30"
              onClick={() => {
                stopImp();
                queryClient.clear();
                nav('/admin');
              }}
            >
              Back to Super Admin
            </button>
          </div>
        )}
        {t && t.subscription === 'trial' && t.daysLeft > 7 && (
          <div className="bg-brand-50 px-4 py-2 text-center text-xs font-medium text-brand-800">
            Free trial — {t.daysLeft} day{t.daysLeft === 1 ? '' : 's'} left (till {fmtDate(t.validUntil, true)}). To continue after the trial
            {session?.branding?.supportPhone ? `, call ${String(session.branding.supportPhone)}` : ', contact support'}.
          </div>
        )}
        {t && t.daysLeft <= 7 && (
          <div className={cx('px-4 py-2 text-center text-xs font-medium', t.daysLeft <= 2 ? 'bg-red-600 text-white' : 'bg-amber-100 text-amber-900')}>
            {t.subscription === 'trial' ? 'Your free trial' : 'Your subscription'} {t.daysLeft < 0 ? 'has expired' : `ends on ${fmtDate(t.validUntil, true)} (${t.daysLeft} day${t.daysLeft === 1 ? '' : 's'} left)`}. Please renew
            {session?.branding?.supportPhone ? ` — call ${String(session.branding.supportPhone)}` : ''}.
          </div>
        )}
        <header className="sticky top-0 z-10 flex h-12 items-center justify-between gap-2 bg-slate-200 px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <button className="rounded p-2 text-slate-700 hover:bg-white lg:hidden" onClick={() => setDrawer(true)} aria-label="Menu">
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="truncate text-base font-bold text-slate-900">{title}</div>
              {!((t?.firms ?? 1) > 1 || (t?.maxCompanies ?? 1) > 1) && <div className="truncate text-[11px] text-slate-500 lg:hidden">{sub}</div>}
            </div>
          </div>
          <div className="flex min-w-0 items-center gap-2">
            {!admin && <QuickSearch />}
            {!admin && <CompanySwitcher />}
            {!admin && canBill && (
              <NavLink to="/invoices/new" className="btn-primary hidden sm:inline-flex">
                <Plus className="h-4 w-4" /> {tr('New Invoice')}
              </NavLink>
            )}
            <UserMenu />
          </div>
        </header>
        <div className="min-h-[calc(100vh-3rem)] bg-canvas lg:rounded-tl-xl">
          <main className="mx-auto max-w-7xl px-3 pb-28 pt-4 sm:px-5 lg:pb-10">
            <Outlet />
          </main>
        </div>
      </div>

      {!admin && !/^\/(invoices|challans)\/(new|[^/]+\/edit)/.test(loc.pathname) && <BottomNav canBill={canBill} dispatch={isDispatch} />}
    </div>
  );
}

function BottomNav({ canBill, dispatch }: { canBill: boolean; dispatch: boolean }) {
  const loc = useLocation();
  const t = useT();
  const item = (to: string, label: string, icon: ReactNode, end?: boolean) => (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cx('flex flex-1 flex-col items-center gap-0.5 py-2 text-[10.5px] font-medium', (to.includes('?') ? `${loc.pathname}${loc.search}`.startsWith(to) : isActive) ? 'text-brand-700' : 'text-slate-500')
      }
    >
      {icon}
      {t(label)}
    </NavLink>
  );
  const fab = (to: string) => (
    <NavLink to={to} className="-mt-5 flex flex-1 flex-col items-center gap-0.5 pb-2 text-[10.5px] font-semibold text-brand-700">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-600 text-white shadow-fluent8 ring-4 ring-slate-100">
        <Plus className="h-6 w-6" />
      </span>
      {t('New')}
    </NavLink>
  );
  return (
    <nav className="safe-bottom fixed inset-x-0 bottom-0 z-20 flex items-end border-t border-slate-300 bg-slate-100 lg:hidden">
      {dispatch ? (
        <>
          {item('/challans?type=IN', 'Inward', <ArrowDownToLine className="h-5 w-5" />)}
          {item('/challans?type=OUT', 'Outward', <ArrowUpFromLine className="h-5 w-5" />)}
          {fab('/challans/new?type=OUT')}
          {item('/customers', 'Parties', <Users className="h-5 w-5" />)}
          {item('/items', 'Items', <Package className="h-5 w-5" />)}
        </>
      ) : (
        <>
          {item('/', 'Home', <Home className="h-5 w-5" />, true)}
          {item('/invoices', 'Invoices', <FileText className="h-5 w-5" />)}
          {canBill ? fab('/invoices/new') : item('/reports', 'Reports', <BarChart3 className="h-5 w-5" />)}
          {item('/payments', 'Payments', <IndianRupee className="h-5 w-5" />)}
          {item('/customers', 'Customers', <Users className="h-5 w-5" />)}
        </>
      )}
    </nav>
  );
}
