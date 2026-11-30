import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { addMonths, financialYear, fmtDate, money, stateName, todayIST } from '@gst/shared';
import { api, qs } from '@/lib/api';
import { challanTypes, useCan, useFeatures } from '@/lib/hooks';
import { Badge } from '@/components/ui';
import { downloadCsv } from '@/lib/pdf';
import { Loading, Money, PageHeader, Stat, Tabs } from '@/components/ui';

type Tab = 'sales' | 'gst' | 'outstanding' | 'stock' | 'broker';

function presets() {
  const t = todayIST();
  const m0 = `${t.slice(0, 7)}-01`;
  const prevStart = addMonths(m0, -1);
  const fyStart = `${financialYear(t).slice(0, 4)}-04-01`;
  return [
    { label: 'This month', from: m0, to: t },
    { label: 'Last month', from: prevStart, to: new Date(Date.parse(`${m0}T00:00:00Z`) - 86400000).toISOString().slice(0, 10) },
    { label: 'This FY', from: fyStart, to: t },
  ];
}

export default function Reports() {
  const [sp, setSp] = useSearchParams();
  const money = useCan()('money');
  const tab = (sp.get('tab') as Tab) || (money ? 'sales' : 'stock');
  const p = presets();
  const [range, setRange] = useState({ from: p[0].from, to: p[0].to });
  const f = useFeatures().data;
  const extraTabs: { value: Tab; label: string }[] = [];
  if (challanTypes(f).IN) extraTabs.push({ value: 'stock', label: 'Job-work stock' });
  if (f?.brokers) extraTabs.push({ value: 'broker', label: 'Broker commission' });
  return (
    <div>
      <PageHeader title="Reports" subtitle="Sales register, GST summary and dues" />
      <Tabs value={tab} onChange={(v) => setSp({ tab: v })} tabs={money ? [{ value: 'sales', label: 'Sales register' }, { value: 'gst', label: 'GST summary' }, { value: 'outstanding', label: 'Outstanding' }, ...extraTabs] : extraTabs.filter((t) => t.value === 'stock')} />
      {tab !== 'outstanding' && tab !== 'stock' && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input type="date" className="input w-40" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
          <span className="text-slate-400">to</span>
          <input type="date" className="input w-40" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
          {p.map((x) => (
            <button key={x.label} className="btn-secondary btn-sm" onClick={() => setRange({ from: x.from, to: x.to })}>{x.label}</button>
          ))}
        </div>
      )}
      {tab === 'sales' && money && <Sales {...range} />}
      {tab === 'gst' && <Gst {...range} />}
      {tab === 'outstanding' && <Outstanding />}
      {tab === 'stock' && <JobworkStock />}
      {tab === 'broker' && <BrokerCommission {...range} />}
    </div>
  );
}

function Sales({ from, to }: { from: string; to: string }) {
  const q = useQuery({ queryKey: ['rep-sales', from, to], queryFn: () => api.get<any[]>(`/api/reports/sales${qs({ from, to })}`) });
  if (q.isLoading) return <Loading />;
  const rows = q.data ?? [];
  const sum = (k: string) => rows.reduce((s, r) => s + (r[k] ?? 0), 0);
  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Invoices" value={rows.length} />
        <Stat label="Taxable" value={money(sum('taxable'))} />
        <Stat label="GST" value={money(sum('cgst') + sum('sgst') + sum('igst'))} />
        <Stat label="Total sales" value={money(sum('total'))} />
      </div>
      <div className="card overflow-x-auto">
        <div className="flex justify-end border-b border-line p-2">
          <button
            className="btn-secondary btn-sm"
            onClick={() =>
              downloadCsv(`sales_${from}_${to}.csv`, rows.map((r) => ({ ...r, pos: `${r.pos}-${stateName(r.pos)}` })), [
                { key: 'invoiceNo', label: 'Invoice No' }, { key: 'invoiceDate', label: 'Date' }, { key: 'customer', label: 'Customer' }, { key: 'gstin', label: 'GSTIN' }, { key: 'pos', label: 'Place of Supply' },
                { key: 'taxable', label: 'Taxable' }, { key: 'cgst', label: 'CGST' }, { key: 'sgst', label: 'SGST' }, { key: 'igst', label: 'IGST' }, { key: 'roundOff', label: 'Round Off' }, { key: 'total', label: 'Total' }, { key: 'paid', label: 'Received' }, { key: 'balance', label: 'Balance' },
              ])
            }
          >
            <Download className="h-4 w-4" /> CSV (for CA / Excel)
          </button>
        </div>
        <table className="w-full min-w-[820px]">
          <thead><tr><th className="th">Invoice</th><th className="th">Date</th><th className="th">Customer</th><th className="th text-right">Taxable</th><th className="th text-right">CGST</th><th className="th text-right">SGST</th><th className="th text-right">IGST</th><th className="th text-right">Total</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.invoiceNo}>
                <td className="td font-medium">{r.invoiceNo}</td><td className="td whitespace-nowrap">{fmtDate(r.invoiceDate)}</td>
                <td className="td">{r.customer}<div className="text-[11px] text-slate-500">{r.gstin || 'B2C'}</div></td>
                <td className="td text-right"><Money v={r.taxable} /></td><td className="td text-right"><Money v={r.cgst} /></td><td className="td text-right"><Money v={r.sgst} /></td><td className="td text-right"><Money v={r.igst} /></td><td className="td text-right font-semibold"><Money v={r.total} /></td>
              </tr>
            ))}
            {!!rows.length && (
              <tr className="bg-slate-50 font-bold">
                <td className="td" colSpan={3}>Total</td><td className="td text-right"><Money v={sum('taxable')} /></td><td className="td text-right"><Money v={sum('cgst')} /></td><td className="td text-right"><Money v={sum('sgst')} /></td><td className="td text-right"><Money v={sum('igst')} /></td><td className="td text-right"><Money v={sum('total')} /></td>
              </tr>
            )}
          </tbody>
        </table>
        {!rows.length && <div className="p-8 text-center text-sm text-slate-500">No invoices in this period</div>}
      </div>
    </>
  );
}

function Gst({ from, to }: { from: string; to: string }) {
  const q = useQuery({ queryKey: ['rep-gst', from, to], queryFn: () => api.get<any>(`/api/reports/gst${qs({ from, to })}`) });
  if (q.isLoading || !q.data) return <Loading />;
  const { byRate, hsn, totals } = q.data;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Taxable value" value={money(totals.taxable)} sub={`${totals.invoices} invoices`} />
        <Stat label="CGST" value={money(totals.cgst)} />
        <Stat label="SGST" value={money(totals.sgst)} />
        <Stat label="IGST" value={money(totals.igst)} />
      </div>
      <div className="card overflow-x-auto">
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <h3 className="text-sm font-semibold">Rate-wise (B2B / B2C)</h3>
          <button className="btn-secondary btn-sm" onClick={() => downloadCsv(`gst_rate_${from}_${to}.csv`, byRate.map((r: any) => ({ ...r, cgst: r.intra_tax / 2, sgst: r.intra_tax / 2 })), [{ key: 'kind', label: 'Type' }, { key: 'rate', label: 'GST %' }, { key: 'invoices', label: 'Invoices' }, { key: 'taxable', label: 'Taxable' }, { key: 'cgst', label: 'CGST' }, { key: 'sgst', label: 'SGST' }, { key: 'igst', label: 'IGST' }])}><Download className="h-4 w-4" /> CSV</button>
        </div>
        <table className="w-full min-w-[600px]">
          <thead><tr><th className="th">Type</th><th className="th text-right">GST %</th><th className="th text-right">Taxable</th><th className="th text-right">CGST</th><th className="th text-right">SGST</th><th className="th text-right">IGST</th></tr></thead>
          <tbody>
            {byRate.map((r: any, i: number) => (
              <tr key={i}><td className="td">{r.kind}</td><td className="td text-right">{r.rate}%</td><td className="td text-right"><Money v={r.taxable} /></td><td className="td text-right"><Money v={r.intra_tax / 2} /></td><td className="td text-right"><Money v={r.intra_tax / 2} /></td><td className="td text-right"><Money v={r.igst} /></td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <HsnSummary rows={hsn} digits={q.data.hsnDigits} from={from} to={to} />
    </div>
  );
}

function HsnSummary({ rows, digits, from, to }: { rows: any[]; digits: number; from: string; to: string }) {
  const [kind, setKind] = useState<'B2B' | 'B2C'>('B2B');
  const list = rows.filter((r) => r.kind === kind);
  const bad = rows.filter((r) => r.warning);
  const sum = (k: string) => list.reduce((s, r) => s + (r[k] ?? 0), 0);
  const csvCols = [
    { key: 'hsn', label: 'HSN' },
    { key: 'description', label: 'Description' },
    { key: 'uqc', label: 'UQC' },
    { key: 'qty', label: 'Total Quantity' },
    { key: 'value', label: 'Total Value' },
    { key: 'rate', label: 'Rate' },
    { key: 'taxable', label: 'Taxable Value' },
    { key: 'igst', label: 'Integrated Tax Amount' },
    { key: 'cgst', label: 'Central Tax Amount' },
    { key: 'sgst', label: 'State/UT Tax Amount' },
    { key: 'cess', label: 'Cess Amount' },
  ];
  return (
    <div className="card overflow-x-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <div>
          <h3 className="text-sm font-semibold">HSN summary — GSTR-1 Table 12</h3>
          <p className="text-[11px] text-slate-500">B2B = customer has GSTIN · B2C = unregistered · minimum {digits}-digit HSN (Settings → Invoice)</p>
        </div>
        <div className="flex items-center gap-2">
          {(['B2B', 'B2C'] as const).map((k) => (
            <button key={k} className={k === kind ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} onClick={() => setKind(k)}>
              {k} ({rows.filter((r) => r.kind === k).length})
            </button>
          ))}
          <button className="btn-secondary btn-sm" disabled={!list.length} onClick={() => downloadCsv(`hsn_${kind.toLowerCase()}_${from}_${to}.csv`, list.map((r) => ({ ...r, cess: 0 })), csvCols)}>
            <Download className="h-4 w-4" /> CSV
          </button>
        </div>
      </div>
      {!!bad.length && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
          ⚠ {bad.length} row(s) have a missing or short HSN/SAC — GST portal will not accept them. Fix the HSN in Items and in those invoices.
        </div>
      )}
      <table className="w-full min-w-[900px]">
        <thead>
          <tr><th className="th">HSN</th><th className="th">Description</th><th className="th">UQC</th><th className="th text-right">Qty</th><th className="th text-right">Rate</th><th className="th text-right">Taxable</th><th className="th text-right">IGST</th><th className="th text-right">CGST</th><th className="th text-right">SGST</th><th className="th text-right">Total value</th></tr>
        </thead>
        <tbody>
          {list.map((r, i) => (
            <tr key={i} className={r.warning ? 'bg-amber-50/60' : ''}>
              <td className="td font-medium">{r.hsn || '—'}{r.warning && <div className="text-[10px] text-amber-700">{r.warning}</div>}</td>
              <td className="td max-w-[220px] truncate">{r.description}</td>
              <td className="td">{r.uqc}</td>
              <td className="td text-right">{r.qty}</td>
              <td className="td text-right">{r.rate}%</td>
              <td className="td text-right"><Money v={r.taxable} /></td>
              <td className="td text-right"><Money v={r.igst} /></td>
              <td className="td text-right"><Money v={r.cgst} /></td>
              <td className="td text-right"><Money v={r.sgst} /></td>
              <td className="td text-right font-semibold"><Money v={r.value} /></td>
            </tr>
          ))}
          {!!list.length && (
            <tr className="bg-slate-50 font-bold">
              <td className="td" colSpan={5}>Total {kind}</td>
              <td className="td text-right"><Money v={sum('taxable')} /></td><td className="td text-right"><Money v={sum('igst')} /></td><td className="td text-right"><Money v={sum('cgst')} /></td><td className="td text-right"><Money v={sum('sgst')} /></td><td className="td text-right"><Money v={sum('value')} /></td>
            </tr>
          )}
        </tbody>
      </table>
      {!list.length && <div className="p-6 text-center text-sm text-slate-500">No {kind} sales in this period</div>}
    </div>
  );
}

function Outstanding() {
  const q = useQuery({ queryKey: ['rep-out'], queryFn: () => api.get<any[]>('/api/reports/outstanding') });
  if (q.isLoading) return <Loading />;
  const rows = q.data ?? [];
  const sum = (k: string) => rows.reduce((s, r) => s + (r[k] ?? 0), 0);
  return (
    <div className="card overflow-x-auto">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="text-sm">Total due <b className="text-red-600">{money(sum('balance'))}</b> from {rows.length} customer(s)</span>
        <button className="btn-secondary btn-sm" onClick={() => downloadCsv('outstanding.csv', rows, [{ key: 'name', label: 'Customer' }, { key: 'phone', label: 'Mobile' }, { key: 'invoices', label: 'Invoices' }, { key: 'd0_30', label: '0-30 days' }, { key: 'd31_60', label: '31-60' }, { key: 'd61_90', label: '61-90' }, { key: 'd90', label: '90+' }, { key: 'balance', label: 'Total' }])}><Download className="h-4 w-4" /> CSV</button>
      </div>
      <table className="w-full min-w-[700px]">
        <thead><tr><th className="th">Customer</th><th className="th text-right">0-30 days</th><th className="th text-right">31-60</th><th className="th text-right">61-90</th><th className="th text-right">90+</th><th className="th text-right">Total due</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.customerId}>
              <td className="td"><Link className="font-medium text-brand-700 hover:underline" to={`/customers/${r.customerId}`}>{r.name}</Link><div className="text-[11px] text-slate-500">{r.invoices} invoice(s) {r.phone && `· ${r.phone}`}</div></td>
              <td className="td text-right"><Money v={r.d0_30} /></td><td className="td text-right"><Money v={r.d31_60} /></td><td className="td text-right"><Money v={r.d61_90} className={r.d61_90 ? 'text-amber-700' : ''} /></td><td className="td text-right"><Money v={r.d90} className={r.d90 ? 'text-red-600' : ''} /></td>
              <td className="td text-right font-bold"><Money v={r.balance} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <div className="p-8 text-center text-sm text-slate-500">No pending dues 🎉</div>}
    </div>
  );
}

function JobworkStock() {
  const [all, setAll] = useState(false);
  const q = useQuery({ queryKey: ['jobwork-stock', all], queryFn: () => api.get<any>(`/api/reports/jobwork-stock${all ? '?all=1' : ''}`) });
  if (q.isLoading || !q.data) return <Loading />;
  const { rows, alertDays1, alertDays2 } = q.data;
  const over2 = rows.filter((r: any) => r.pending > 0 && r.ageDays >= alertDays2).length;
  const over1 = rows.filter((r: any) => r.pending > 0 && r.ageDays >= alertDays1).length;
  const cols = [
    { key: 'party', label: 'Party' }, { key: 'challanNo', label: 'Inward Challan' }, { key: 'challanDate', label: 'Date' }, { key: 'name', label: 'Quality' }, { key: 'lotNo', label: 'Lot' },
    { key: 'unit', label: 'Unit' }, { key: 'received', label: 'Received' }, { key: 'dispatched', label: 'Sent back' }, { key: 'wastage', label: 'Wastage' }, { key: 'shortage', label: 'Shortage' },
    { key: 'rejection', label: 'Rejection' }, { key: 'pending', label: 'Pending' }, { key: 'ageDays', label: 'Days' },
  ];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Lines with pending stock" value={rows.filter((r: any) => r.pending > 0).length} />
        <Stat label={`Older than ${alertDays1} days`} value={over1} tone={over1 ? 'amber' : undefined} />
        <Stat label={`Older than ${alertDays2} days`} value={over2} tone={over2 ? 'red' : undefined} />
      </div>
      <div className="card overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show completed lines too</label>
          <button className="btn-secondary btn-sm" disabled={!rows.length} onClick={() => downloadCsv('jobwork_stock.csv', rows, cols)}><Download className="h-4 w-4" /> CSV</button>
        </div>
        <table className="w-full min-w-[900px]">
          <thead><tr><th className="th">Party</th><th className="th">Inward</th><th className="th">Quality / Lot</th><th className="th text-right">Received</th><th className="th text-right">Sent back</th><th className="th text-right">Wastage</th><th className="th text-right">Short / Rej.</th><th className="th text-right">Pending</th><th className="th text-right">Days</th></tr></thead>
          <tbody>
            {rows.map((r: any) => (
              <tr key={r.lineId} className={r.pending > 0 && r.ageDays >= alertDays2 ? 'bg-red-50' : r.pending > 0 && r.ageDays >= alertDays1 ? 'bg-amber-50' : ''}>
                <td className="td font-medium">{r.party}</td>
                <td className="td"><Link className="text-brand-700 hover:underline" to={`/challans/${r.challanId}`}>{r.challanNo}</Link><div className="text-[11px] text-slate-500">{fmtDate(r.challanDate)}</div></td>
                <td className="td">{r.name}{r.lotNo && <div className="text-[11px] text-slate-500">Lot {r.lotNo}</div>}</td>
                <td className="td text-right">{r.received} <span className="text-[11px] text-slate-500">{r.unit}</span></td>
                <td className="td text-right">{r.dispatched}</td>
                <td className="td text-right">{r.wastage}</td>
                <td className="td text-right">{+(r.shortage + r.rejection).toFixed(3)}</td>
                <td className="td text-right font-bold">{r.pending}</td>
                <td className="td text-right">{r.pending > 0 && r.ageDays >= alertDays1 ? <Badge status={r.ageDays >= alertDays2 ? 'expired' : 'expiring'}>{r.ageDays}</Badge> : r.ageDays}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <div className="p-8 text-center text-sm text-slate-500">No pending job-work stock</div>}
      </div>
      <p className="text-xs text-slate-500">Under GST, goods sent for job work must normally come back within the time limit (1 year for inputs) — check old lines with your CA.</p>
    </div>
  );
}

function BrokerCommission({ from, to }: { from: string; to: string }) {
  const q = useQuery({ queryKey: ['broker-comm', from, to], queryFn: () => api.get<any[]>(`/api/reports/broker-commission${qs({ from, to })}`) });
  if (q.isLoading) return <Loading />;
  const rows = q.data ?? [];
  const byBroker = Object.values(
    rows.reduce((m: Record<string, any>, r) => {
      m[r.brokerId] ??= { broker: r.broker, invoices: 0, taxable: 0, commission: 0 };
      m[r.brokerId].invoices++;
      m[r.brokerId].taxable += r.taxable;
      m[r.brokerId].commission += r.commission;
      return m;
    }, {}),
  ) as any[];
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {byBroker.map((b) => <Stat key={b.broker} label={b.broker} value={money(b.commission)} sub={`${b.invoices} invoices · taxable ${money(b.taxable)}`} />)}
      </div>
      <div className="card overflow-x-auto">
        <div className="flex justify-end border-b border-line p-2">
          <button className="btn-secondary btn-sm" disabled={!rows.length} onClick={() => downloadCsv(`broker_commission_${from}_${to}.csv`, rows, [{ key: 'broker', label: 'Broker' }, { key: 'invoiceNo', label: 'Invoice' }, { key: 'invoiceDate', label: 'Date' }, { key: 'party', label: 'Party' }, { key: 'taxable', label: 'Taxable' }, { key: 'pct', label: 'Commission %' }, { key: 'commission', label: 'Commission' }])}><Download className="h-4 w-4" /> CSV</button>
        </div>
        <table className="w-full min-w-[640px]">
          <thead><tr><th className="th">Broker</th><th className="th">Invoice</th><th className="th">Party</th><th className="th text-right">Taxable</th><th className="th text-right">%</th><th className="th text-right">Commission</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.invoiceNo}><td className="td">{r.broker}</td><td className="td">{r.invoiceNo}<div className="text-[11px] text-slate-500">{fmtDate(r.invoiceDate)}</div></td><td className="td">{r.party}</td><td className="td text-right"><Money v={r.taxable} /></td><td className="td text-right">{r.pct}</td><td className="td text-right font-semibold"><Money v={r.commission} /></td></tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <div className="p-8 text-center text-sm text-slate-500">No broker invoices in this period</div>}
      </div>
    </div>
  );
}
