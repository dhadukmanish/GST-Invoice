import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, Check, ChevronDown, Plus } from 'lucide-react';
import { STATES, roleName, stateFromGstin } from '@gst/shared';
import { api, queryClient } from '@/lib/api';
import { useAuth, toast, type Session } from '@/lib/store';
import { Field, Modal, Spinner } from '@/components/ui';
import { useT } from '@/lib/i18n';

interface Firm { id: string; name: string; gstin: string; city: string; role: string; isMain: boolean; active: boolean }

/** Teams-style firm switcher: shown when the account can hold more than one firm. */
export function CompanySwitcher() {
  const session = useAuth((s) => s.session);
  const setAuth = useAuth((s) => s.setAuth);
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const tr = useT();
  const t = session?.tenant ?? null;
  const enabled = !!t && ((t.firms ?? 1) > 1 || (t.maxCompanies ?? 1) > 1);
  const list = useQuery({ queryKey: ['companies'], queryFn: () => api.get<{ companies: Firm[]; used: number; max: number }>('/api/companies'), enabled });
  if (!enabled) return null;

  const switchTo = async (id: string) => {
    if (id === t!.id) return setOpen(false);
    setBusy(id);
    try {
      const r = await api.post<{ token: string } & Session>('/api/auth/switch', { tenantId: id });
      queryClient.clear();
      setAuth(r.token, r);
      setOpen(false);
      nav('/');
      toast.success(`Switched to ${r.tenant?.businessName}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const d = list.data;
  const canAdd = session?.user.role === 'admin' && d && d.used < d.max;
  return (
    <>
      <div className="relative">
        <button
          className="flex max-w-[220px] items-center gap-2 rounded-md bg-white/70 px-2.5 py-1.5 text-sm font-semibold text-slate-800 shadow-fluent hover:bg-white"
          onClick={() => setOpen(!open)}
          title={tr('Switch firm')}
        >
          <Building2 className="h-4 w-4 shrink-0 text-brand-600" />
          <span className="truncate">{t!.businessName}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
        </button>
        {open && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
            <div className="absolute right-0 z-40 mt-1 w-72 rounded-lg bg-white py-1 shadow-fluent28 sm:left-0 sm:right-auto">
              <div className="px-3 pb-1 pt-2 text-[11px] font-semibold text-slate-500">{tr('Your firms')} {d && `(${d.used} of ${d.max})`}</div>
              {list.isLoading && <div className="px-3 py-3 text-sm text-slate-500"><Spinner /> Loading…</div>}
              {d?.companies.map((c) => (
                <button key={c.id} className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-slate-50" onClick={() => switchTo(c.id)}>
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold ${c.active ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-700'}`}>
                    {c.name.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-slate-800">{c.name}</span>
                    <span className="block truncate text-[11px] text-slate-500">{[c.gstin || 'No GSTIN', c.isMain ? 'Main firm' : null, roleName(c.role)].filter(Boolean).join(' · ')}</span>
                  </span>
                  {busy === c.id ? <Spinner /> : c.active && <Check className="h-4 w-4 text-brand-600" />}
                </button>
              ))}
              {session?.user.role === 'admin' && d && (
                <div className="mt-1 border-t border-line pt-1">
                  {canAdd ? (
                    <button className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-semibold text-brand-700 hover:bg-brand-50" onClick={() => { setOpen(false); setAdding(true); }}>
                      <Plus className="h-4 w-4" /> {tr('Add another firm')}
                    </button>
                  ) : (
                    <div className="px-3 py-2 text-xs text-slate-500">Your plan allows {d.max} firm{d.max === 1 ? '' : 's'}. Contact support to add more.</div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
      <AddFirm open={adding} onClose={() => setAdding(false)} onCreated={(id) => { setAdding(false); queryClient.invalidateQueries({ queryKey: ['companies'] }); switchTo(id); }} />
    </>
  );
}

function AddFirm({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const [f, setF] = useState({ businessName: '', gstin: '', stateCode: '' });
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const t = await api.post<{ id: string }>('/api/companies', f);
      setF({ businessName: '', gstin: '', stateCode: '' });
      onCreated(t.id);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add another firm"
      size="sm"
      footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !f.businessName.trim()} onClick={submit}>{busy && <Spinner />} Create firm</button></>}
    >
      <div className="space-y-3">
        <p className="text-sm text-slate-600">Each firm keeps its own customers, invoices, series, templates and settings. You can switch between firms from the top bar.</p>
        <Field label="Firm name" required><input className="input" autoFocus value={f.businessName} onChange={(e) => setF({ ...f, businessName: e.target.value })} /></Field>
        <Field label="GSTIN" hint="Optional — can be added later in Company settings">
          <input className="input uppercase" maxLength={15} value={f.gstin} onChange={(e) => { const g = e.target.value.toUpperCase(); setF({ ...f, gstin: g, stateCode: stateFromGstin(g) || f.stateCode }); }} />
        </Field>
        <Field label="State">
          <select className="input" value={f.stateCode} onChange={(e) => setF({ ...f, stateCode: e.target.value })}>
            <option value="">Select state</option>
            {STATES.map((s) => <option key={s.code} value={s.code}>{s.code} - {s.name}</option>)}
          </select>
        </Field>
      </div>
    </Modal>
  );
}
