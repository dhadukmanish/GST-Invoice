import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Ban, Download, FileText, Pencil, Printer, Trash2 } from 'lucide-react';
import { fmtDate, renderChallanHtml, resolveTemplate } from '@gst/shared';
import { api, errText, useSave } from '@/lib/api';
import { useCan, useCompany, useFeatures } from '@/lib/hooks';
import { downloadBlob, htmlToPdf, printHtml } from '@/lib/pdf';
import { toast } from '@/lib/store';
import { InvoicePreview } from '@/components/InvoicePreview';
import { Badge, Confirm, Loading, Spinner } from '@/components/ui';

export default function ChallanView() {
  const { id } = useParams();
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['challan', id], queryFn: () => api.get<any>(`/api/challans/${id}`) });
  const company = useCompany();
  const f = useFeatures();
  const tpl = useQuery({ queryKey: ['templates'], queryFn: () => api.get<any[]>('/api/templates') });
  const [confirm, setConfirm] = useState<'' | 'cancel' | 'delete'>('');
  const [tplId, setTplId] = useState('');
  const [busy, setBusy] = useState(false);
  const act = useSave({ invalidate: ['challans', 'challan', 'pending-inward', 'dashboard'], onSuccess: () => setConfirm('') });
  const c = q.data;
  const allow = useCan();
  const canWrite = allow('challan');
  const html = useMemo(() => {
    if (!c || !company.data) return '';
    const template = resolveTemplate((tplId ? tpl.data?.find((t) => t.id === tplId) : tpl.data?.find((t) => t.isDefault))?.config);
    return renderChallanHtml(
      { ...(company.data as any), name: company.data.name || 'My Business' },
      c.customer,
      { type: c.type, challanNo: c.challanNo, challanDate: c.challanDate, partyChallanNo: c.partyChallanNo, transport: c.transport, lrNo: c.lrNo, vehicleNo: c.vehicleNo, notes: c.notes, broker: c.broker ?? undefined },
      c.lines.map((l: any) => ({ ...l, inwardRef: l.inwardRef })),
      { template, takaLot: f.data?.takaLot || c.lines.some((l: any) => l.taka || l.lotNo), wastage: f.data?.wastage, stitches: f.data?.stitches },
    );
  }, [c, company.data, f.data, tpl.data, tplId]);

  if (q.isLoading) return <Loading />;
  if (q.error || !c) return <div className="card p-8 text-center text-slate-600">{errText(q.error)}</div>;
  const style = f.data?.billingStyle;
  const canBill = allow('bill') && c.status === 'open' && ((style === 'inward' && c.type === 'IN') || ((style === 'outward' || style === 'full') && c.type === 'OUT'));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold">{c.challanNo}</h1>
            <Badge status={c.status === 'open' ? 'new' : c.status === 'billed' ? 'paid' : 'cancelled'}>{c.status}</Badge>
          </div>
          <div className="text-sm text-slate-500">
            {c.type === 'IN' ? 'Inward' : 'Outward'} · {c.customer.name} · {fmtDate(c.challanDate, true)}
            {c.invoiceId && <> · billed in <Link className="font-semibold text-brand-700" to={`/invoices/${c.invoiceId}`}>{c.invoiceNo}</Link></>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canBill && <button className="btn-primary" onClick={() => nav(`/invoices/new?challans=${c.id}`)}><FileText className="h-4 w-4" /> Create invoice</button>}
          {canWrite && c.status === 'open' && <button className="btn-secondary" onClick={() => nav(`/challans/${c.id}/edit`)}><Pencil className="h-4 w-4" /> Edit</button>}
          <button className="btn-secondary" onClick={() => printHtml(html)} disabled={!html}><Printer className="h-4 w-4" /> Print</button>
          <button
            className="btn-secondary"
            disabled={!html || busy}
            onClick={async () => {
              setBusy(true);
              try {
                downloadBlob(await htmlToPdf(html), `${c.challanNo.replace(/[^\w-]+/g, '_')}.pdf`);
              } catch (e) {
                toast.error(errText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? <Spinner /> : <Download className="h-4 w-4" />} PDF
          </button>
          {canWrite && c.status === 'open' && <button className="btn-danger" onClick={() => setConfirm('cancel')}><Ban className="h-4 w-4" /> Cancel</button>}
          {canWrite && c.status !== 'billed' && <button className="btn-ghost text-red-600" onClick={() => setConfirm('delete')}><Trash2 className="h-4 w-4" /></button>}
        </div>
      </div>

      {c.type === 'IN' && (
        <div className="card overflow-x-auto">
          <div className="border-b border-line px-4 py-2.5 text-sm font-semibold">Job-work status</div>
          <table className="w-full min-w-[640px]">
            <thead><tr><th className="th">Quality</th><th className="th">Lot</th><th className="th text-right">Received</th><th className="th text-right">Sent back</th><th className="th text-right">Wastage+Short+Rej.</th><th className="th text-right">Pending</th></tr></thead>
            <tbody>
              {c.lines.map((l: any) => (
                <tr key={l.id}>
                  <td className="td font-medium">{l.name}</td>
                  <td className="td">{l.lotNo}</td>
                  <td className="td text-right">{l.qty} {l.unit}</td>
                  <td className="td text-right">{l.progress?.dispatched ?? 0}</td>
                  <td className="td text-right">{l.progress ? +(l.progress.wastage + l.progress.shortage + l.progress.rejection).toFixed(3) : 0}</td>
                  <td className="td text-right font-semibold">{l.progress?.pending ?? l.qty}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-3 py-2">
          <span className="text-xs font-semibold text-slate-500">Preview</span>
          {(tpl.data?.length ?? 0) > 1 && (
            <select className="input w-auto py-1 text-xs" value={tplId} onChange={(e) => setTplId(e.target.value)}>
              <option value="">Default template</option>
              {tpl.data!.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          )}
        </div>
        {html ? <InvoicePreview html={html} /> : <Loading />}
      </div>

      <Confirm open={confirm === 'cancel'} onClose={() => setConfirm('')} title="Cancel challan?" text="The challan stays in the list as CANCELLED and is left out of stock." confirmText="Cancel challan" danger busy={act.isPending} onConfirm={() => act.mutate({ method: 'post', url: `/api/challans/${id}/cancel` })} />
      <Confirm open={confirm === 'delete'} onClose={() => setConfirm('')} title="Delete challan permanently?" text="This cannot be undone." confirmText="Delete" danger busy={act.isPending} onConfirm={() => act.mutate({ method: 'del', url: `/api/challans/${id}` }, { onSuccess: () => nav(`/challans?type=${c.type}`, { replace: true }) })} />
    </div>
  );
}
