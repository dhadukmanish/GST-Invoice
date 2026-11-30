import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FlaskConical, Trash2 } from 'lucide-react';
import { api, errText, queryClient } from '@/lib/api';
import { toast, useAuth } from '@/lib/store';
import { Confirm, Spinner } from '@/components/ui';

/** Dashboard card: try the app with sample data in an empty firm, and remove it in one click. */
export function SampleData() {
  const role = useAuth((s) => s.session?.user.role);
  const setupDone = useAuth((s) => s.session?.tenant?.setupDone);
  const q = useQuery({ queryKey: ['sample'], queryFn: () => api.get<{ loaded: boolean; canLoad: boolean }>('/api/sample'), enabled: role === 'admin' });
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  if (role !== 'admin' || !q.data || (!q.data.loaded && !q.data.canLoad)) return null;

  const run = async (method: 'post' | 'del') => {
    setBusy(true);
    try {
      await (method === 'post' ? api.post('/api/sample', {}) : api.del('/api/sample'));
      await queryClient.invalidateQueries();
      toast.success(method === 'post' ? 'Sample data added' : 'Sample data removed');
      setAsk(false);
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  };

  if (q.data.loaded)
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-brand-50 px-3 py-2.5 text-sm text-brand-900 ring-1 ring-brand-200">
        <FlaskConical className="h-5 w-5 shrink-0 text-brand-600" />
        <span className="min-w-[200px] flex-1">You are looking at sample data. Remove it before you start real billing — your invoice numbers start again from 1.</span>
        <button className="btn-secondary btn-sm" onClick={() => setAsk(true)}><Trash2 className="h-4 w-4" /> Remove sample data</button>
        <Confirm open={ask} onClose={() => setAsk(false)} title="Remove sample data?" text="The sample customers, items, invoices and payments will be deleted. Anything you created yourself stays." danger confirmText="Remove" busy={busy} onConfirm={() => run('del')} />
      </div>
    );

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg bg-white p-4 shadow-fluent">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-brand-50 text-brand-600"><FlaskConical className="h-5 w-5" /></span>
      <div className="min-w-[220px] flex-1">
        <div className="font-semibold text-slate-900">Try it with sample data</div>
        <div className="text-sm text-slate-500">Adds 3 customers, 4 items and 3 invoices so you can explore reports, payments and WhatsApp. Remove it with one click later.</div>
      </div>
      {setupDone ? (
        <button className="btn-primary" disabled={busy} onClick={() => run('post')}>{busy && <Spinner />} Load sample data</button>
      ) : (
        <Link to="/settings/company" className="btn-secondary">Add company state first</Link>
      )}
    </div>
  );
}
