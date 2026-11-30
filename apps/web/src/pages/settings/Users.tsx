import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link2, Pencil, Plus, Trash2 } from 'lucide-react';
import { ROLES, roleName } from '@gst/shared';
import { api, useSave } from '@/lib/api';
import { useAuth } from '@/lib/store';
import { Badge, Confirm, Field, Loading, Modal, PageHeader, Spinner, Switch } from '@/components/ui';

export default function Users() {
  const me = useAuth((s) => s.session);
  const list = useQuery({ queryKey: ['users'], queryFn: () => api.get<any[]>('/api/users') });
  const [edit, setEdit] = useState<any>(null);
  const [del, setDel] = useState<any>(null);
  const save = useSave({ invalidate: ['users'], success: 'User saved', onSuccess: () => setEdit(null) });
  const remove = useSave({ invalidate: ['users'], success: 'User deleted', onSuccess: () => setDel(null) });
  const [grant, setGrant] = useState<{ userId: string; role: string } | null>(null);
  const multi = (me?.tenant?.firms ?? 1) > 1;
  const group = useQuery({ queryKey: ['users', 'group'], queryFn: () => api.get<any[]>('/api/users/group'), enabled: multi });
  const access = useSave({ invalidate: ['users'], success: 'Access updated', onSuccess: () => setGrant(null) });
  const candidates = (group.data ?? []).filter((g) => !list.data?.some((u) => u.id === g.id));
  if (list.isLoading) return <Loading />;
  const max = me?.tenant?.maxUsers ?? 1;
  const n = list.data?.length ?? 0;
  return (
    <div className="max-w-3xl">
      <PageHeader title="Users" subtitle={`${n} of ${max} users in your plan`} actions={<div className="flex gap-2">{multi && <button className="btn-secondary" disabled={n >= max || !candidates.length} title={candidates.length ? '' : 'No users in your other firms'} onClick={() => setGrant({ userId: candidates[0]?.id ?? '', role: 'accountant' })}><Link2 className="h-4 w-4" /> Give access</button>}<button className="btn-primary" disabled={n >= max} onClick={() => setEdit({ name: '', username: '', password: '', role: 'accountant', isActive: true })}><Plus className="h-4 w-4" /> Add user</button></div>} />
      <div className="card divide-y divide-slate-100">
        {list.data!.map((u) => (
          <div key={u.id} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{u.name} {u.id === me?.user.id && <span className="text-xs font-normal text-slate-500">(you)</span>}</div>
              <div className="text-xs text-slate-500">{u.username}{u.shared && <span className="ml-1 rounded bg-brand-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-brand-700">From other firm</span>} · last login {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'never'}</div>
            </div>
            <Badge status={u.isActive ? 'active' : 'suspended'}>{roleName(u.role)}</Badge>
            <button className="rounded p-2 text-slate-500 hover:bg-slate-100" onClick={() => (u.shared ? setGrant({ userId: u.id, role: u.role }) : setEdit({ ...u, password: '' }))}><Pencil className="h-4 w-4" /></button>
            {u.id !== me?.user.id && <button className="rounded p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => setDel(u)}><Trash2 className="h-4 w-4" /></button>}
          </div>
        ))}
      </div>
      <div className="mt-3 rounded-lg bg-white p-3 text-xs text-slate-600 shadow-fluent">
        {(Object.keys(ROLES) as (keyof typeof ROLES)[]).map((r) => <div key={r} className="py-0.5"><b className="text-slate-800">{ROLES[r].name}:</b> {ROLES[r].description}</div>)}
        <div className="mt-1 text-slate-500">Need more users? Contact support.</div>
      </div>
      <Modal
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit?.id ? 'Edit user' : 'Add user'}
        size="sm"
        footer={<><button className="btn-secondary" onClick={() => setEdit(null)}>Cancel</button><button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate({ method: edit.id ? 'put' : 'post', url: edit.id ? `/api/users/${edit.id}` : '/api/users', body: edit })}>{save.isPending && <Spinner />} Save</button></>}
      >
        {edit && (
          <div className="space-y-3">
            <Field label="Name"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Username" hint="Used to sign in (must be unique)"><input className="input" autoCapitalize="none" value={edit.username} onChange={(e) => setEdit({ ...edit, username: e.target.value.toLowerCase() })} /></Field>
            <Field label={edit.id ? 'New password (leave blank to keep)' : 'Password'}><input className="input" type="text" value={edit.password} onChange={(e) => setEdit({ ...edit, password: e.target.value })} /></Field>
            <Field label="Role" hint={ROLES[(edit.role === 'staff' ? 'accountant' : edit.role) as keyof typeof ROLES]?.description}><select className="input" value={edit.role === 'staff' ? 'accountant' : edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>
                {(Object.keys(ROLES) as (keyof typeof ROLES)[]).map((r) => <option key={r} value={r}>{ROLES[r].name}</option>)}
              </select></Field>
            <Switch checked={edit.isActive} onChange={(v) => setEdit({ ...edit, isActive: v })} label="Active" />
          </div>
        )}
      </Modal>
      <Modal
        open={!!grant}
        onClose={() => setGrant(null)}
        title="Access to this firm"
        size="sm"
        footer={<><button className="btn-secondary" onClick={() => setGrant(null)}>Cancel</button><button className="btn-primary" disabled={access.isPending || !grant?.userId} onClick={() => access.mutate({ method: 'post', url: '/api/users/access', body: grant })}>{access.isPending && <Spinner />} Save</button></>}
      >
        {grant && (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">A user of your other firm can open <b>{me?.tenant?.businessName}</b> with their own login, using the firm switcher.</p>
            {list.data?.some((u) => u.id === grant.userId) ? (
              <Field label="User"><input className="input" disabled value={list.data.find((u) => u.id === grant.userId)?.name ?? ''} /></Field>
            ) : (
              <Field label="User"><select className="input" value={grant.userId} onChange={(e) => setGrant({ ...grant, userId: e.target.value })}>
                  {candidates.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.username})</option>)}
                </select></Field>
            )}
            <Field label="Role in this firm" hint={ROLES[(grant.role === 'staff' ? 'accountant' : grant.role) as keyof typeof ROLES]?.description}><select className="input" value={grant.role === 'staff' ? 'accountant' : grant.role} onChange={(e) => setGrant({ ...grant, role: e.target.value })}>
                {(Object.keys(ROLES) as (keyof typeof ROLES)[]).map((r) => <option key={r} value={r}>{ROLES[r].name}</option>)}
              </select></Field>
          </div>
        )}
      </Modal>
      <Confirm open={!!del} onClose={() => setDel(null)} title={del?.shared ? 'Remove access?' : 'Delete user?'} text={del?.shared ? `${del?.name} will no longer be able to open this firm. Their own firm is not affected.` : `${del?.name} (${del?.username}) will no longer be able to sign in.`} danger confirmText={del?.shared ? 'Remove' : 'Delete'} busy={remove.isPending} onConfirm={() => remove.mutate({ method: 'del', url: del.shared ? `/api/users/${del.id}/access` : `/api/users/${del.id}` })} />
    </div>
  );
}
