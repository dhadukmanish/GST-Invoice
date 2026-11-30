import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownToLine, ArrowUpFromLine, CornerDownLeft, FileText, Package, Plus, Search, UserPlus, Users } from 'lucide-react';
import { fmtDate, money } from '@gst/shared';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { challanTypes, useCan, useFeatures } from '@/lib/hooks';
import { TENANT_NAV, useVisibleNav } from './Layout';
import { Badge, cx } from './ui';

interface Hit { key: string; group: string; label: string; sub?: string; right?: ReactNode; icon: ReactNode; to: string }
interface SearchResult {
  invoices: { id: string; no: string; date: string; customer: string; total: number | null; status: string }[];
  customers: { id: string; name: string; gstin: string; city: string; phone: string }[];
  items: { id: string; name: string; hsn: string; rate: number | null }[];
  challans: { id: string; no: string; type: string; date: string; customer: string }[];
}

function useDebounced<T>(v: T, ms = 200) {
  const [d, setD] = useState(v);
  useEffect(() => {
    const id = setTimeout(() => setD(v), ms);
    return () => clearTimeout(id);
  }, [v, ms]);
  return d;
}

/** Header button + global Ctrl/⌘+K shortcut. */
export function QuickSearch() {
  const [open, setOpen] = useState(false);
  const t = useT();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  return (
    <>
      <button
        className="flex items-center gap-2 rounded-md bg-white/70 px-2 py-1.5 text-sm text-slate-500 shadow-fluent hover:bg-white sm:w-56 sm:px-3"
        onClick={() => setOpen(true)}
        aria-label={t('Search')}
      >
        <Search className="h-4 w-4 shrink-0" />
        <span className="hidden flex-1 text-left sm:block">{t('Search')}…</span>
        <kbd className="hidden rounded border border-line bg-slate-50 px-1.5 text-[10.5px] font-semibold text-slate-500 sm:block">{mac ? '⌘' : 'Ctrl'} K</kbd>
      </button>
      {open && <Palette onClose={() => setOpen(false)} />}
    </>
  );
}

function Palette({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const t = useT();
  const allow = useCan();
  const f = useFeatures();
  const ct = challanTypes(f.data);
  const groups = useVisibleNav(TENANT_NAV);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const dq = useDebounced(q.trim());
  const res = useQuery({
    queryKey: ['search', dq],
    queryFn: () => api.get<SearchResult>(`/api/search?q=${encodeURIComponent(dq)}`),
    enabled: dq.length >= 2,
    staleTime: 10_000,
  });

  useEffect(() => input.current?.focus(), []);

  const hits = useMemo<Hit[]>(() => {
    const needle = q.trim().toLowerCase();
    const match = (s: string) => !needle || s.toLowerCase().includes(needle);
    const out: Hit[] = [];
    const actions: Hit[] = [];
    if (allow('bill')) actions.push({ key: 'a-inv', group: t('Actions'), label: t('New Invoice'), icon: <Plus className="h-4 w-4" />, to: '/invoices/new' });
    if (allow('challan') && ct.IN) actions.push({ key: 'a-cin', group: t('Actions'), label: t('New Challan') + ' (IN)', icon: <ArrowDownToLine className="h-4 w-4" />, to: '/challans/new?type=IN' });
    if (allow('challan') && ct.OUT) actions.push({ key: 'a-cout', group: t('Actions'), label: t('New Challan') + ' (OUT)', icon: <ArrowUpFromLine className="h-4 w-4" />, to: '/challans/new?type=OUT' });
    if (allow('bill') || allow('challan')) actions.push({ key: 'a-cus', group: t('Actions'), label: t('New customer'), icon: <UserPlus className="h-4 w-4" />, to: '/customers?new=1' });
    if (allow('bill')) actions.push({ key: 'a-item', group: t('Actions'), label: t('New item'), icon: <Package className="h-4 w-4" />, to: '/items?new=1' });
    out.push(...actions.filter((a) => match(a.label) || match('new add create')));
    for (const g of groups)
      for (const i of g.items)
        if (match(i.label) || match(t(i.label))) out.push({ key: `p-${i.to}`, group: t('Go to'), label: t(i.label), sub: t(g.section), icon: i.icon, to: i.to });

    const d = dq.length >= 2 ? res.data : undefined;
    d?.invoices.forEach((r) =>
      out.push({
        key: `i-${r.id}`,
        group: t('Invoices'),
        label: r.no,
        sub: `${r.customer} · ${fmtDate(r.date)}`,
        right: (
          <span className="flex items-center gap-2">
            {r.total != null && <span className="tabular-nums text-slate-700">{money(r.total)}</span>}
            <Badge status={r.status} />
          </span>
        ),
        icon: <FileText className="h-4 w-4" />,
        to: `/invoices/${r.id}`,
      }),
    );
    d?.challans.forEach((r) =>
      out.push({ key: `c-${r.id}`, group: t('Challans'), label: r.no, sub: `${r.type === 'IN' ? 'Inward' : 'Outward'} · ${r.customer} · ${fmtDate(r.date)}`, icon: r.type === 'IN' ? <ArrowDownToLine className="h-4 w-4" /> : <ArrowUpFromLine className="h-4 w-4" />, to: `/challans/${r.id}` }),
    );
    d?.customers.forEach((r) =>
      out.push({ key: `u-${r.id}`, group: t('Customers'), label: r.name, sub: [r.gstin, r.city, r.phone].filter(Boolean).join(' · '), icon: <Users className="h-4 w-4" />, to: allow('money') ? `/customers/${r.id}` : '/customers' }),
    );
    d?.items.forEach((r) =>
      out.push({ key: `t-${r.id}`, group: t('Items'), label: r.name, sub: r.hsn ? `HSN ${r.hsn}` : undefined, right: r.rate != null ? <span className="tabular-nums text-slate-600">{money(r.rate)}</span> : undefined, icon: <Package className="h-4 w-4" />, to: '/items' }),
    );
    return out;
  }, [q, dq, res.data, groups, allow, ct.IN, ct.OUT, t]);

  useEffect(() => setSel(0), [q, res.data]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  const go = (h?: Hit) => {
    if (!h) return;
    onClose();
    nav(h.to);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((s) => Math.min(s + 1, hits.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((s) => Math.max(s - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(hits[sel]);
    } else if (e.key === 'Escape') onClose();
  };

  let lastGroup = '';
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 px-3 pt-[10vh]" onMouseDown={onClose}>
      <div className="w-full max-w-xl overflow-hidden rounded-xl bg-white shadow-fluent28" onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label={t('Search')}>
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="h-5 w-5 shrink-0 text-slate-400" />
          <input
            ref={input}
            className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-slate-400"
            placeholder={t('Search invoices, customers, items…')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
          />
          {res.isFetching && <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />}
          <kbd className="rounded border border-line px-1.5 text-[10.5px] font-semibold text-slate-500">Esc</kbd>
        </div>
        <div ref={list} className="max-h-[60vh] overflow-y-auto py-1">
          {hits.map((h, i) => {
            const head = h.group !== lastGroup ? h.group : null;
            lastGroup = h.group;
            return (
              <div key={h.key}>
                {head && <div className="px-4 pb-1 pt-3 text-[11px] font-semibold text-slate-500">{head}</div>}
                <button
                  data-i={i}
                  className={cx('flex w-full items-center gap-3 px-4 py-2 text-left', i === sel ? 'bg-brand-50' : 'hover:bg-slate-50')}
                  onMouseMove={() => setSel(i)}
                  onClick={() => go(h)}
                >
                  <span className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-md', i === sel ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600')}>{h.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-900">{h.label}</span>
                    {h.sub && <span className="block truncate text-xs text-slate-500">{h.sub}</span>}
                  </span>
                  {h.right}
                  {i === sel && <CornerDownLeft className="h-4 w-4 shrink-0 text-brand-600" />}
                </button>
              </div>
            );
          })}
          {!hits.length && <div className="px-4 py-8 text-center text-sm text-slate-500">{t('No matches')}</div>}
          {q.trim().length > 0 && q.trim().length < 2 && <div className="px-4 py-2 text-xs text-slate-400">{t('Type at least 2 letters to search records')}</div>}
        </div>
      </div>
    </div>
  );
}
