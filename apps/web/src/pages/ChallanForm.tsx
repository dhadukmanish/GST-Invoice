import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Save, Trash2 } from 'lucide-react';
import { UNITS, fmtDate, todayIST } from '@gst/shared';
import { api, errText } from '@/lib/api';
import { useBrokers, useCan, useCustomers, useFeatures, useItems, type Customer, type Item } from '@/lib/hooks';
import { toast } from '@/lib/store';
import { CustomerForm } from '@/components/MasterForms';
import { Combo, Field, Loading, Spinner, cx } from '@/components/ui';

interface Line {
  key: string;
  itemId: string | null;
  name: string;
  hsn: string;
  unit: string;
  lotNo: string;
  taka: string;
  qty: string;
  stitches: string;
  rate: string;
  inwardLineId: string | null;
  inwardRef: string;
  maxQty?: number;
  wastage: string;
  shortage: string;
  rejection: string;
}
type Pending = { lineId: string; challanNo: string; challanDate: string; name: string; hsn: string; unit: string; lotNo: string; taka: number; received: number; pending: number; ageDays: number; itemId: string | null };

const k = () => Math.random().toString(36).slice(2);
const blank = (): Line => ({ key: k(), itemId: null, name: '', hsn: '', unit: '', lotNo: '', taka: '', qty: '', stitches: '', rate: '', inwardLineId: null, inwardRef: '', wastage: '', shortage: '', rejection: '' });
const n = (v: string) => Number(v) || 0;

export default function ChallanForm() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const editing = Boolean(id);
  const existing = useQuery({ queryKey: ['challan', id], queryFn: () => api.get<any>(`/api/challans/${id}`), enabled: editing });
  const type = (existing.data?.type ?? sp.get('type') ?? 'IN') as 'IN' | 'OUT';
  const out = type === 'OUT';
  const f = useFeatures();
  const F = f.data;
  const seeRates = useCan()('money');
  const customers = useCustomers();
  const items = useItems();
  const brokers = useBrokers();
  const [h, setH] = useState({ challanNo: '', challanDate: todayIST(), customerId: '', partyChallanNo: '', brokerId: '', transport: '', lrNo: '', vehicleNo: '', notes: '' });
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [nextNo, setNextNo] = useState('');
  const [saving, setSaving] = useState(false);
  const [custModal, setCustModal] = useState<{ open: boolean; name?: string }>({ open: false });
  const [ready, setReady] = useState(!editing);

  useEffect(() => {
    if (!editing || ready || !existing.data) return;
    const c = existing.data;
    setH({ challanNo: c.challanNo, challanDate: c.challanDate, customerId: c.customerId, partyChallanNo: c.partyChallanNo, brokerId: c.brokerId ?? '', transport: c.transport, lrNo: c.lrNo, vehicleNo: c.vehicleNo, notes: c.notes });
    setLines(
      c.lines.map((l: any) => ({
        key: k(),
        itemId: l.itemId,
        name: l.name,
        hsn: l.hsn,
        unit: l.unit,
        lotNo: l.lotNo,
        taka: l.taka ? String(l.taka) : '',
        qty: String(l.qty),
        stitches: l.stitches ? String(l.stitches) : '',
        rate: l.rate ? String(l.rate) : '',
        inwardLineId: l.inwardLineId,
        inwardRef: l.inwardRef,
        wastage: l.wastage ? String(l.wastage) : '',
        shortage: l.shortage ? String(l.shortage) : '',
        rejection: l.rejection ? String(l.rejection) : '',
      })),
    );
    setReady(true);
  }, [editing, existing.data, ready]);

  useEffect(() => {
    if (editing) return;
    api.get<{ challanNo: string }>(`/api/challans/next-no?type=${type}&date=${h.challanDate}`).then((r) => setNextNo(r.challanNo)).catch(() => undefined);
  }, [type, h.challanDate, editing]);

  const fullFlow = out && F?.billingStyle === 'full';
  const pending = useQuery({
    queryKey: ['pending-inward', h.customerId],
    queryFn: () => api.get<Pending[]>(`/api/challans/pending-inward?customerId=${h.customerId}`),
    enabled: fullFlow && !!h.customerId,
  });
  const customer = customers.data?.find((c) => c.id === h.customerId) ?? (existing.data ? { ...existing.data.customer, id: existing.data.customerId } : undefined);

  const setLine = (key: string, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const pickItem = (key: string, it: Item) =>
    setLines((ls) =>
      ls.map((l) =>
        l.key === key
          ? { ...l, itemId: it.id, name: it.name, hsn: it.hsn || l.hsn, unit: (out && l.inwardLineId ? l.unit : it.unit) || l.unit, rate: it.rate ? String(it.rate) : l.rate, stitches: it.stitches ? String(it.stitches) : l.stitches }
          : l,
      ),
    );
  const pickCustomer = (c: Customer) => setH((p) => ({ ...p, customerId: c.id, brokerId: c.brokerId ?? p.brokerId }));
  const addFromInward = (p: Pending) => {
    if (lines.some((l) => l.inwardLineId === p.lineId)) return toast.info('Already added');
    const line: Line = { ...blank(), inwardLineId: p.lineId, inwardRef: `${p.challanNo}${p.lotNo ? ` / Lot ${p.lotNo}` : ''} · ${p.name}`, maxQty: p.pending, name: '', unit: p.unit, lotNo: p.lotNo, qty: String(p.pending) };
    setLines((ls) => [...ls.filter((l) => l.name.trim() || l.inwardLineId), line]);
  };

  const save = async () => {
    if (!h.customerId) return toast.error('Select a party');
    const valid = lines.filter((l) => l.name.trim() || l.inwardLineId);
    if (!valid.length) return toast.error('Add at least one line');
    if (valid.some((l) => !l.name.trim())) return toast.error(out ? 'Select the job / finished item on every line' : 'Enter the quality on every line');
    setSaving(true);
    try {
      const body = {
        type,
        ...h,
        brokerId: h.brokerId || null,
        lines: valid.map((l) => ({
          itemId: l.itemId,
          name: l.name.trim(),
          hsn: l.hsn,
          unit: l.unit,
          lotNo: l.lotNo,
          taka: n(l.taka),
          qty: n(l.qty),
          stitches: n(l.stitches),
          rate: n(l.rate),
          inwardLineId: l.inwardLineId,
          wastage: n(l.wastage),
          shortage: n(l.shortage),
          rejection: n(l.rejection),
        })),
      };
      const r = editing ? await api.put<any>(`/api/challans/${id}`, body) : await api.post<any>('/api/challans', body);
      ['challans', 'challan', 'pending-inward', 'dashboard', 'jobwork-stock'].forEach((x) => qc.invalidateQueries({ queryKey: [x] }));
      toast.success(`Challan ${r.challanNo} saved`);
      nav(`/challans/${r.id}`, { replace: true });
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setSaving(false);
    }
  };

  if (!ready || customers.isLoading || items.isLoading || f.isLoading) return <Loading />;
  const totQty = lines.reduce((s, l) => s + n(l.qty), 0);
  const totTaka = lines.reduce((s, l) => s + n(l.taka), 0);

  return (
    <div className="pb-24 lg:pb-0">
      <div className="mb-3 flex items-center gap-2">
        <span className={cx('rounded-full px-3 py-1 text-xs font-bold', out ? 'bg-purple-100 text-purple-800' : 'bg-emerald-100 text-emerald-800')}>{out ? 'OUTWARD — goods sent back' : 'INWARD — material received'}</span>
      </div>
      <div className="space-y-4">
        <div className="card grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
          <Field label="Challan No" hint={!editing && !h.challanNo ? `Auto: ${nextNo}` : undefined}>
            <input className="input" value={h.challanNo} placeholder={nextNo || 'Auto'} onChange={(e) => setH({ ...h, challanNo: e.target.value })} />
          </Field>
          <Field label="Date"><input className="input" type="date" value={h.challanDate} onChange={(e) => setH({ ...h, challanDate: e.target.value })} /></Field>
          <Field label="Party" required className="col-span-2">
            <Combo
              items={customers.data ?? []}
              value={customer?.name ?? ''}
              getKey={(c) => c.id}
              getLabel={(c) => c.name}
              onSelect={pickCustomer}
              placeholder="Search or add party"
              onCreate={(t) => setCustModal({ open: true, name: t })}
              createLabel="Add party"
            />
          </Field>
          {!out && <Field label="Party challan no"><input className="input" value={h.partyChallanNo} onChange={(e) => setH({ ...h, partyChallanNo: e.target.value })} /></Field>}
          {F?.brokers && (
            <Field label="Broker">
              <select className="input" value={h.brokerId} onChange={(e) => setH({ ...h, brokerId: e.target.value })}>
                <option value="">— none —</option>
                {(brokers.data ?? []).filter((b) => b.isActive || b.id === h.brokerId).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </Field>
          )}
          {out && (
            <>
              <Field label="Transport"><input className="input" value={h.transport} onChange={(e) => setH({ ...h, transport: e.target.value })} /></Field>
              <Field label="LR No"><input className="input" value={h.lrNo} onChange={(e) => setH({ ...h, lrNo: e.target.value })} /></Field>
              <Field label="Vehicle No"><input className="input uppercase" value={h.vehicleNo} onChange={(e) => setH({ ...h, vehicleNo: e.target.value.toUpperCase() })} /></Field>
            </>
          )}
        </div>

        {fullFlow && h.customerId && (
          <div className="card">
            <div className="border-b border-line px-4 py-2.5 text-sm font-semibold">Pending inward stock of this party — tap to dispatch</div>
            {pending.isLoading ? (
              <Loading />
            ) : !pending.data?.length ? (
              <div className="px-4 py-4 text-sm text-slate-500">No pending inward stock for this party.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {pending.data.map((p) => (
                  <button key={p.lineId} className={cx('flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-slate-50', lines.some((l) => l.inwardLineId === p.lineId) && 'bg-brand-50')} onClick={() => addFromInward(p)}>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{p.name}</div>
                      <div className="text-xs text-slate-500">{p.challanNo} · {fmtDate(p.challanDate)}{p.lotNo && ` · Lot ${p.lotNo}`} · {p.ageDays} days</div>
                    </div>
                    <div className="text-right"><b>{p.pending}</b> <span className="text-xs text-slate-500">{p.unit} pending</span></div>
                    <Plus className="h-4 w-4 text-brand-700" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="card p-3 sm:p-4">
          <h3 className="mb-2 text-sm font-semibold">{out ? 'Goods sent' : 'Material received'}</h3>
          <div className="space-y-2">
            {lines.map((l, idx) => (
              <div key={l.key} className="rounded-lg border border-line p-2">
                {l.inwardRef && <div className="mb-1 text-[11px] font-medium text-purple-700">Against {l.inwardRef} · max {l.maxQty ?? '—'} </div>}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-6 lg:grid-cols-10">
                  <div className="col-span-2 sm:col-span-3 lg:col-span-3">
                    <span className="label">{out ? 'Job / finished item' : 'Quality / material'}</span>
                    <Combo
                      items={items.data ?? []}
                      value={l.name}
                      getKey={(i) => i.id}
                      getLabel={(i) => i.name}
                      onSelect={(i) => pickItem(l.key, i)}
                      onTextChange={(t) => setLine(l.key, { name: t, itemId: null })}
                      placeholder={`Line ${idx + 1}`}
                    />
                  </div>
                  <label><span className="label">HSN/SAC</span><input className="input" inputMode="numeric" value={l.hsn} onChange={(e) => setLine(l.key, { hsn: e.target.value.replace(/[^\d]/g, '') })} /></label>
                  <label><span className="label">Unit</span><input className="input uppercase" list="ch-units" value={l.unit} onChange={(e) => setLine(l.key, { unit: e.target.value.toUpperCase() })} /></label>
                  {F?.takaLot && (
                    <>
                      <label><span className="label">Lot No</span><input className="input" value={l.lotNo} onChange={(e) => setLine(l.key, { lotNo: e.target.value })} /></label>
                      <label><span className="label">Taka</span><input className="input text-right" type="number" inputMode="decimal" value={l.taka} onChange={(e) => setLine(l.key, { taka: e.target.value })} /></label>
                    </>
                  )}
                  <label><span className="label">Qty</span><input className="input text-right font-semibold" type="number" inputMode="decimal" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} /></label>
                  {F?.stitches && <label><span className="label">Stitches</span><input className="input text-right" type="number" inputMode="numeric" value={l.stitches} onChange={(e) => setLine(l.key, { stitches: e.target.value })} /></label>}
                  {out && F?.wastage && (
                    <>
                      <label><span className="label">Wastage</span><input className="input text-right" type="number" inputMode="decimal" value={l.wastage} onChange={(e) => setLine(l.key, { wastage: e.target.value })} /></label>
                      <label><span className="label">Shortage</span><input className="input text-right" type="number" inputMode="decimal" value={l.shortage} onChange={(e) => setLine(l.key, { shortage: e.target.value })} /></label>
                      <label><span className="label">Rejection</span><input className="input text-right" type="number" inputMode="decimal" value={l.rejection} onChange={(e) => setLine(l.key, { rejection: e.target.value })} /></label>
                    </>
                  )}
                  {seeRates && (out || F?.billingStyle === 'inward') && <label><span className="label">Bill rate</span><input className="input text-right" type="number" inputMode="decimal" value={l.rate} placeholder="for invoice" onChange={(e) => setLine(l.key, { rate: e.target.value })} /></label>}
                  <div className="flex items-end justify-end">
                    <button className="rounded-lg p-2 text-red-500 hover:bg-red-50 disabled:opacity-30" disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
                {l.maxQty !== undefined && n(l.qty) + n(l.wastage) + n(l.shortage) + n(l.rejection) > l.maxQty + 0.0005 && (
                  <div className="mt-1 text-[11px] text-red-600">Qty + wastage + shortage + rejection is more than the pending {l.maxQty}</div>
                )}
              </div>
            ))}
          </div>
          <datalist id="ch-units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            {!fullFlow ? <button className="btn-secondary" onClick={() => setLines((ls) => [...ls, blank()])}><Plus className="h-4 w-4" /> Add line</button> : <span className="text-xs text-slate-500">Add lines from the pending stock above</span>}
            <div className="text-sm">Total qty <b>{totQty}</b>{F?.takaLot && totTaka > 0 && <> · <b>{totTaka}</b> taka</>}</div>
          </div>
        </div>

        <div className="card p-4">
          <Field label="Notes"><textarea className="input" rows={2} value={h.notes} onChange={(e) => setH({ ...h, notes: e.target.value })} /></Field>
        </div>
        <div className="hidden justify-end lg:flex">
          <button className="btn-primary px-6 py-2.5" onClick={save} disabled={saving}>{saving ? <Spinner /> : <Save className="h-4 w-4" />} Save challan</button>
        </div>
      </div>
      <div className="safe-bottom fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-line bg-white px-4 py-3 lg:hidden">
        <div className="flex-1 text-sm">Qty <b>{totQty}</b></div>
        <button className="btn-primary px-6 py-3" onClick={save} disabled={saving}>{saving ? <Spinner /> : <Save className="h-4 w-4" />} Save</button>
      </div>
      <CustomerForm open={custModal.open} initialName={custModal.name} onClose={() => setCustModal({ open: false })} onSaved={pickCustomer} />
    </div>
  );
}
