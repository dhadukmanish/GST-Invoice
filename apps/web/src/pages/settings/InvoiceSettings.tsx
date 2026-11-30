import { useEffect, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import { BILLING_STYLES, GST_RATES, formatInvoiceNo, todayIST } from '@gst/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Features } from '@/lib/hooks';
import { useSave } from '@/lib/api';
import { useInvoiceSettings } from '@/lib/hooks';
import { Field, Loading, PageHeader, Spinner, Switch } from '@/components/ui';

export default function InvoiceSettings() {
  const q = useInvoiceSettings();
  const [f, setF] = useState<any>(null);
  const save = useSave({ invalidate: ['invoice-settings'], success: 'Invoice settings saved' });
  useEffect(() => {
    if (q.data) setF(q.data);
  }, [q.data]);
  if (!f) return <Loading />;
  const set = (k: string, v: unknown) => setF((p: any) => ({ ...p, [k]: v }));
  const fields: any[] = f.customFields ?? [];
  return (
    <div className="max-w-3xl">
      <PageHeader title="Invoice Settings" subtitle="Numbering, defaults and extra fields" actions={<button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate({ method: 'put', url: '/api/settings/invoice', body: f })}>{save.isPending ? <Spinner /> : <Save className="h-4 w-4" />} Save</button>} />
      <div className="space-y-4">
        <div className="card grid gap-3 p-4 sm:grid-cols-3">
          <h3 className="text-sm font-semibold sm:col-span-3">Invoice numbering</h3>
          <Field label="Prefix" hint="{FY} = 2026-27, {YY}, {YYYY}, {MM}"><input className="input" value={f.prefix} onChange={(e) => set('prefix', e.target.value)} /></Field>
          <Field label="Next number"><input className="input" type="number" min={1} value={f.nextNumber} onChange={(e) => set('nextNumber', Number(e.target.value))} /></Field>
          <Field label="Digits"><input className="input" type="number" min={1} max={8} value={f.padding} onChange={(e) => set('padding', Number(e.target.value))} /></Field>
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm sm:col-span-3">Next invoice: <b>{formatInvoiceNo(f.prefix, f.nextNumber, f.padding, todayIST())}</b></div>
          <div className="sm:col-span-3"><Switch checked={f.resetEveryFY} onChange={(v) => set('resetEveryFY', v)} label="Restart from 1 every financial year (1 April)" /></div>
        </div>
        <div className="card grid gap-3 p-4 sm:grid-cols-2">
          <h3 className="text-sm font-semibold sm:col-span-2">Defaults</h3>
          <Field label="Payment due after (days)"><input className="input" type="number" min={0} value={f.dueDays} onChange={(e) => set('dueDays', Number(e.target.value))} /></Field>
          <Field label="Default GST rate">
            <select className="input" value={f.defaultGstRate} onChange={(e) => set('defaultGstRate', Number(e.target.value))}>{GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}</select>
          </Field>
          <Field label="HSN digits (GSTR-1)" hint="Turnover up to ₹5 crore: 4 digits · above ₹5 crore: 6 digits">
            <select className="input" value={f.hsnDigits ?? 4} onChange={(e) => set('hsnDigits', Number(e.target.value))}>
              <option value={4}>4 digits (turnover up to ₹5 crore)</option>
              <option value={6}>6 digits (turnover above ₹5 crore)</option>
            </select>
          </Field>
          <div />
          <Switch checked={f.roundOff} onChange={(v) => set('roundOff', v)} label="Round off total to nearest rupee" />
          <Switch checked={f.priceIncludesTax} onChange={(v) => set('priceIncludesTax', v)} label="Rates include GST by default" hint="Common for retail / MRP pricing" />
        </div>
        <WorkflowSettings />
        <div className="card p-4">
          <h3 className="text-sm font-semibold">Extra invoice fields</h3>
          <p className="mb-3 text-xs text-slate-500">Shown on the invoice form and printed in the invoice header (e.g. PO No, Vehicle No, E-Way Bill).</p>
          <div className="space-y-2">
            {fields.map((cf, i) => (
              <div key={i} className="flex items-center gap-2">
                <input className="input" value={cf.label} onChange={(e) => set('customFields', fields.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <Switch checked={cf.enabled} onChange={(v) => set('customFields', fields.map((x, j) => (j === i ? { ...x, enabled: v } : x)))} />
                <button className="rounded p-2 text-slate-400 hover:text-red-600" onClick={() => set('customFields', fields.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
          {fields.length < 8 && (
            <button className="btn-secondary btn-sm mt-3" onClick={() => set('customFields', [...fields, { key: `f_${Date.now().toString(36)}`, label: 'New field', enabled: true }])}><Plus className="h-4 w-4" /> Add field</button>
          )}
        </div>
      </div>
    </div>
  );
}

/** How this business bills (direct / via challans) and which job-work fields are shown. */
function WorkflowSettings() {
  const q = useQuery({ queryKey: ['features'], queryFn: () => api.get<Features>('/api/settings/features') });
  const series = useQuery({ queryKey: ['challan-series'], queryFn: () => api.get<any>('/api/settings/challan-series') });
  const [f, setF] = useState<Features | null>(null);
  const [sr, setSr] = useState<any>(null);
  const save = useSave({ invalidate: ['features', 'dashboard'], success: 'Workflow saved' });
  const saveSr = useSave({ invalidate: ['challan-series'], success: 'Challan numbering saved' });
  useEffect(() => {
    if (q.data) setF(q.data);
  }, [q.data]);
  useEffect(() => {
    if (series.data) setSr(series.data);
  }, [series.data]);
  if (!f) return null;
  const set = <K extends keyof Features>(k: K, v: Features[K]) => setF({ ...f, [k]: v });
  const usesChallans = f.billingStyle !== 'direct';
  return (
    <div className="card space-y-3 p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Billing style & job-work options</h3>
        <button className="btn-primary btn-sm" disabled={save.isPending} onClick={() => save.mutate({ method: 'put', url: '/api/settings/features', body: f })}>{save.isPending ? <Spinner /> : <Save className="h-4 w-4" />} Save</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {(Object.keys(BILLING_STYLES) as Features['billingStyle'][]).map((k, i) => (
          <label key={k} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm ${f.billingStyle === k ? 'border-brand-600 bg-brand-50' : 'border-line'}`}>
            <input type="radio" className="mt-0.5 accent-brand-600" checked={f.billingStyle === k} onChange={() => set('billingStyle', k)} />
            <span><b>{i + 1}.</b> {BILLING_STYLES[k]}</span>
          </label>
        ))}
      </div>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Switch checked={f.brokers} onChange={(v) => set('brokers', v)} label="Brokers" hint="Broker on party, challan and invoice + commission report" />
        <Switch checked={f.stitches} onChange={(v) => set('stitches', v)} label="Stitches" hint="Stitch count on challans (embroidery)" />
        <Switch checked={f.takaLot} onChange={(v) => set('takaLot', v)} label="Taka / Lot numbers" hint="On challans" />
        <Switch checked={f.wastage} onChange={(v) => set('wastage', v)} label="Wastage / Shortage / Rejection" hint="On outward challans" />
        <Switch checked={f.kasarTds} onChange={(v) => set('kasarTds', v)} label="Kasar / Claim / TDS on payments" hint="Settle a bill with discount, shortage claim or TDS deducted by the party" />
      </div>
      {usesChallans && (
        <div className="grid grid-cols-2 gap-3 border-t border-line pt-3">
          <Field label="Stock alert 1 (days)" hint="Pending inward stock older than this is flagged">
            <input className="input" type="number" value={f.alertDays1} onChange={(e) => set('alertDays1', Number(e.target.value))} />
          </Field>
          <Field label="Stock alert 2 (days)">
            <input className="input" type="number" value={f.alertDays2} onChange={(e) => set('alertDays2', Number(e.target.value))} />
          </Field>
        </div>
      )}
      {usesChallans && sr && (
        <div className="border-t border-line pt-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">Challan numbering</span>
            <button className="btn-secondary btn-sm" disabled={saveSr.isPending} onClick={() => saveSr.mutate({ method: 'put', url: '/api/settings/challan-series', body: sr })}>Save numbering</button>
          </div>
          {(['IN', 'OUT'] as const).map((t) => (
            <div key={t} className="mb-2 grid grid-cols-3 gap-2">
              <Field label={`${t === 'IN' ? 'Inward' : 'Outward'} prefix`}><input className="input" value={sr[t].prefix} onChange={(e) => setSr({ ...sr, [t]: { ...sr[t], prefix: e.target.value } })} /></Field>
              <Field label="Next number"><input className="input" type="number" min={1} value={sr[t].nextNumber} onChange={(e) => setSr({ ...sr, [t]: { ...sr[t], nextNumber: Number(e.target.value) } })} /></Field>
              <Field label="Digits"><input className="input" type="number" min={1} max={8} value={sr[t].padding} onChange={(e) => setSr({ ...sr, [t]: { ...sr[t], padding: Number(e.target.value) } })} /></Field>
            </div>
          ))}
          <p className="text-[11px] text-slate-500">Next: {formatInvoiceNo(sr.IN.prefix, sr.IN.nextNumber, sr.IN.padding, todayIST())} · {formatInvoiceNo(sr.OUT.prefix, sr.OUT.nextNumber, sr.OUT.padding, todayIST())} — restarts every 1 April</p>
        </div>
      )}
    </div>
  );
}
