import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownToLine, ArrowUpFromLine, FileText, Plus } from 'lucide-react';
import { fmtDate } from '@gst/shared';
import { api, qs } from '@/lib/api';
import { challanTypes, useCan, useFeatures } from '@/lib/hooks';
import { toast } from '@/lib/store';
import { Badge, Empty, Loading, PageHeader, SearchBox, Tabs, cx } from '@/components/ui';

type Row = { id: string; type: 'IN' | 'OUT'; challanNo: string; challanDate: string; customerId: string; customer: { name: string }; partyChallanNo: string; status: string; qty: number; taka: number; units: string | null; lineCount: number };

export default function Challans() {
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const f = useFeatures();
  const ct = challanTypes(f.data);
  const type = (sp.get('type') as 'IN' | 'OUT') || (ct.OUT && !ct.IN ? 'OUT' : 'IN');
  const [status, setStatus] = useState<'all' | 'open' | 'billed' | 'cancelled'>('all');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const list = useQuery({ queryKey: ['challans', type, status, q], queryFn: () => api.get<Row[]>(`/api/challans${qs({ type, status, q })}`) });
  const rows = list.data ?? [];
  // Bill from the last step of the flow: OUT in full / outward style, IN in inward style.
  const allow = useCan();
  const canWrite = allow('challan');
  const billable = allow('bill') && (f.data?.billingStyle === 'inward' ? type === 'IN' : type === 'OUT');
  const selRows = useMemo(() => rows.filter((r) => sel.includes(r.id)), [rows, sel]);
  const toggle = (r: Row) => {
    if (r.status !== 'open') return;
    if (selRows.length && selRows[0].customerId !== r.customerId && !sel.includes(r.id)) return toast.error('Select challans of one party only');
    setSel((s) => (s.includes(r.id) ? s.filter((x) => x !== r.id) : [...s, r.id]));
  };
  const Icon = type === 'IN' ? ArrowDownToLine : ArrowUpFromLine;

  return (
    <div className="pb-20">
      <PageHeader
        title={type === 'IN' ? 'Inward Challans' : 'Outward Challans'}
        subtitle={type === 'IN' ? 'Raw material received from parties for job work' : 'Finished goods sent back to parties'}
        actions={canWrite && <Link to={`/challans/new?type=${type}`} className="btn-primary"><Plus className="h-4 w-4" /> New {type === 'IN' ? 'inward' : 'outward'}</Link>}
      />
      {ct.IN && ct.OUT && (
        <Tabs value={type} onChange={(v) => { setSp({ type: v }); setSel([]); }} tabs={[{ value: 'IN', label: 'Inward' }, { value: 'OUT', label: 'Outward' }]} />
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder="Challan no, party, party challan" className="w-full sm:w-72" />
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="all">All</option>
          <option value="open">Open (not billed)</option>
          <option value="billed">Billed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        {billable && <span className="text-xs text-slate-500">Tick open challans of one party → Create invoice</span>}
      </div>
      {list.isLoading ? (
        <Loading />
      ) : !rows.length ? (
        <div className="card"><Empty icon={<Icon className="h-10 w-10" />} title="No challans" action={<Link to={`/challans/new?type=${type}`} className="btn-primary"><Plus className="h-4 w-4" /> New challan</Link>} /></div>
      ) : (
        <div className="card divide-y divide-slate-100">
          {rows.map((r) => (
            <div key={r.id} className={cx('flex items-center gap-3 px-3 py-3 sm:px-4', sel.includes(r.id) && 'bg-brand-50')}>
              {billable && (
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-brand-600 disabled:opacity-30" disabled={r.status !== 'open'} checked={sel.includes(r.id)} onChange={() => toggle(r)} aria-label="Select" />
              )}
              <button className="min-w-0 flex-1 text-left" onClick={() => nav(`/challans/${r.id}`)}>
                <div className="truncate font-semibold">{r.customer?.name}</div>
                <div className="truncate text-xs text-slate-500">
                  {r.challanNo} · {fmtDate(r.challanDate, true)}{r.partyChallanNo && ` · Party ch. ${r.partyChallanNo}`}
                </div>
              </button>
              <div className="text-right">
                <div className="text-sm font-semibold tabular-nums">{r.qty} <span className="text-xs font-normal text-slate-500">{r.units}</span></div>
                <div className="mt-0.5 flex items-center justify-end gap-1">
                  {r.taka > 0 && <span className="text-[11px] text-slate-500">{r.taka} taka</span>}
                  <Badge status={r.status === 'open' ? 'new' : r.status === 'billed' ? 'paid' : 'cancelled'}>{r.status}</Badge>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {sel.length > 0 && (
        <div className="safe-bottom fixed inset-x-0 bottom-16 z-30 flex items-center gap-3 border-t border-line bg-white px-4 py-3 shadow-lg lg:bottom-0 lg:left-60">
          <div className="flex-1 text-sm">
            <b>{sel.length}</b> challan(s) · {selRows[0]?.customer?.name}
          </div>
          <button className="btn-ghost" onClick={() => setSel([])}>Clear</button>
          <button className="btn-primary" onClick={() => nav(`/invoices/new?challans=${sel.join(',')}`)}><FileText className="h-4 w-4" /> Create invoice</button>
        </div>
      )}
    </div>
  );
}
