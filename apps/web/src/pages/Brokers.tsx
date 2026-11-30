import { useEffect, useState } from 'react';
import { Handshake, Pencil, Plus, Trash2 } from 'lucide-react';
import { useSave } from '@/lib/api';
import { useBrokers, useCan, type Broker } from '@/lib/hooks';
import { Badge, Confirm, Empty, Field, Loading, Modal, PageHeader, Spinner, Switch } from '@/components/ui';

export default function Brokers() {
  const list = useBrokers();
  const canEdit = useCan()('bill');
  const [edit, setEdit] = useState<Partial<Broker> | null>(null);
  const [del, setDel] = useState<Broker | null>(null);
  const save = useSave({ invalidate: ['brokers'], success: 'Broker saved', onSuccess: () => setEdit(null) });
  const remove = useSave({ invalidate: ['brokers', 'customers'], success: 'Broker deleted', onSuccess: () => setDel(null) });
  return (
    <div className="max-w-3xl">
      <PageHeader title="Brokers" subtitle="Agents and their commission %" actions={canEdit && <button className="btn-primary" onClick={() => setEdit({ name: '', phone: '', commissionPct: 0, notes: '', isActive: true })}><Plus className="h-4 w-4" /> Add</button>} />
      {list.isLoading ? (
        <Loading />
      ) : !list.data?.length ? (
        <div className="card"><Empty icon={<Handshake className="h-10 w-10" />} title="No brokers yet" text="Add brokers, then set a default broker on each party. Commission report is in Reports." /></div>
      ) : (
        <div className="card divide-y divide-slate-100">
          {list.data.map((b) => (
            <div key={b.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><span className="font-semibold">{b.name}</span>{!b.isActive && <Badge>inactive</Badge>}</div>
                <div className="text-xs text-slate-500">{b.phone || '—'} · {b.parties} part{b.parties === 1 ? 'y' : 'ies'}</div>
              </div>
              <div className="font-semibold">{b.commissionPct}%</div>
              {canEdit && <button className="rounded p-2 text-slate-500 hover:bg-slate-100" onClick={() => setEdit(b)}><Pencil className="h-4 w-4" /></button>}
              {canEdit && <button className="rounded p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => setDel(b)}><Trash2 className="h-4 w-4" /></button>}
            </div>
          ))}
        </div>
      )}
      <BrokerModal value={edit} onClose={() => setEdit(null)} busy={save.isPending} onSave={(b) => save.mutate({ method: b.id ? 'put' : 'post', url: b.id ? `/api/brokers/${b.id}` : '/api/brokers', body: b })} />
      <Confirm open={!!del} onClose={() => setDel(null)} title="Delete broker?" text={`${del?.name} will be removed from parties. Brokers used in invoices can only be marked inactive.`} danger confirmText="Delete" busy={remove.isPending} onConfirm={() => del && remove.mutate({ method: 'del', url: `/api/brokers/${del.id}` })} />
    </div>
  );
}

function BrokerModal({ value, onClose, onSave, busy }: { value: Partial<Broker> | null; onClose: () => void; onSave: (b: Partial<Broker>) => void; busy: boolean }) {
  const [f, setF] = useState<Partial<Broker>>({});
  useEffect(() => {
    if (value) setF(value);
  }, [value]);
  return (
    <Modal open={!!value} onClose={onClose} title={f.id ? 'Edit broker' : 'Add broker'} size="sm" footer={<><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !f.name?.trim()} onClick={() => onSave(f)}>{busy && <Spinner />} Save</button></>}>
      <div className="space-y-3">
        <Field label="Name" required><input className="input" value={f.name ?? ''} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
        <Field label="Mobile"><input className="input" inputMode="tel" value={f.phone ?? ''} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Commission %" hint="On taxable value of the invoice"><input className="input" type="number" inputMode="decimal" value={f.commissionPct ?? 0} onChange={(e) => setF({ ...f, commissionPct: Number(e.target.value) })} /></Field>
        <Field label="Notes"><input className="input" value={f.notes ?? ''} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <Switch checked={f.isActive !== false} onChange={(v) => setF({ ...f, isActive: v })} label="Active" />
      </div>
    </Modal>
  );
}
