import { fmtDate } from './format';
import { stateName } from './states';
import { printLabel } from './print-i18n';
import { resolveTemplate, type PrintCompany, type PrintCustomer, type TemplateConfig } from './template';

export interface PrintChallanLine {
  name: string;
  hsn?: string;
  unit?: string;
  lotNo?: string;
  taka?: number;
  qty: number;
  stitches?: number;
  wastage?: number;
  shortage?: number;
  rejection?: number;
  inwardRef?: string;
}
export interface PrintChallan {
  type: 'IN' | 'OUT';
  challanNo: string;
  challanDate: string;
  partyChallanNo?: string;
  transport?: string;
  lrNo?: string;
  vehicleNo?: string;
  notes?: string;
  broker?: string;
}

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const num = (n?: number) => (n ? String(Number(n.toFixed(3))) : '');

/** Delivery / job-work challan (no prices). Same look as the classic invoice. */
export function renderChallanHtml(
  c: PrintCompany,
  party: PrintCustomer,
  ch: PrintChallan,
  lines: PrintChallanLine[],
  opt: { template?: Partial<TemplateConfig> | null; takaLot?: boolean; wastage?: boolean; stitches?: boolean } = {},
): string {
  // Same look as the invoice template: colour, font, logo, signature, footer.
  const T = resolveTemplate(opt.template);
  const S = T.show;
  const L = (t: string) => printLabel(T.printLang, t);
  const P = /^#[0-9a-f]{3,8}$/i.test(T.primaryColor) ? T.primaryColor : '#1d4ed8';
  const img = (src?: string) => (src && /^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,/i.test(src) ? src : '');
  const logo = S.logo ? img(c.logo) : '';
  const sign = S.signature ? img(c.signature) : '';
  const out = ch.type === 'OUT';
  const cols: { h: string; r?: boolean; v: (l: PrintChallanLine, i: number) => string }[] = [
    { h: '#', v: (_l, i) => String(i + 1) },
    { h: 'Quality / Description', v: (l) => `<b>${esc(l.name)}</b>${l.inwardRef ? `<div class="m">Against ${esc(l.inwardRef)}</div>` : ''}` },
    { h: 'HSN/SAC', v: (l) => esc(l.hsn) },
  ];
  if (opt.takaLot) {
    cols.push({ h: 'Lot No', v: (l) => esc(l.lotNo) });
    cols.push({ h: 'Taka', r: true, v: (l) => num(l.taka) });
  }
  cols.push({ h: 'Qty', r: true, v: (l) => `${num(l.qty) || '0'} <span class="m">${esc(l.unit)}</span>` });
  if (opt.stitches) cols.push({ h: 'Stitches', r: true, v: (l) => (l.stitches ? Number(l.stitches).toLocaleString('en-IN') : '') });
  if (out && opt.wastage) {
    cols.push({ h: 'Wastage', r: true, v: (l) => num(l.wastage) });
    cols.push({ h: 'Shortage', r: true, v: (l) => num(l.shortage) });
    cols.push({ h: 'Rejection', r: true, v: (l) => num(l.rejection) });
  }
  const tot = (k: keyof PrintChallanLine) => lines.reduce((s, l) => s + (Number(l[k]) || 0), 0);
  const addr = (a: { address?: string; city?: string; stateCode?: string; pincode?: string }) =>
    [a.address, [a.city, stateName(a.stateCode), a.pincode].filter(Boolean).join(', ')].filter(Boolean).map(esc).join('<br>');
  const meta: [string, string | undefined][] = [
    ['Challan No', ch.challanNo],
    ['Date', fmtDate(ch.challanDate)],
    ['Party Challan No', ch.partyChallanNo],
    ['Broker', ch.broker],
    ['Transport', ch.transport],
    ['LR No', ch.lrNo],
    ['Vehicle No', ch.vehicleNo],
  ];
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(ch.challanNo)}</title><style>
@page{size:A4;margin:8mm}*{box-sizing:border-box}body{margin:0;font-family:${T.fontFamily};font-size:${T.fontSize}px;line-height:1.4;color:#111827;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.s{width:210mm;max-width:100%;margin:0 auto;padding:6mm}.b{border:1px solid #4b5563}.m{color:#6b7280;font-size:10px}
.t{display:flex;justify-content:space-between;align-items:center;padding:6px 10px;border-bottom:1px solid #4b5563}.t h1{margin:0;font-size:16px;letter-spacing:.08em;color:${P}}
.h{padding:10px;border-bottom:1px solid #4b5563}.f{font-size:18px;font-weight:800;color:${P}}
.g{display:grid;grid-template-columns:1fr 1fr;border-bottom:1px solid #4b5563}.g>div{padding:8px 10px}.g>div+div{border-left:1px solid #4b5563}
.l{font-size:9.5px;text-transform:uppercase;letter-spacing:.05em;color:#6b7280;font-weight:700;margin-bottom:3px}
table{width:100%;border-collapse:collapse}td,th{line-height:1.35}
table.i th{background:${P};color:#fff;font-size:10px;text-transform:uppercase;padding:5px 6px;text-align:left}
table.i td{padding:5px 6px;vertical-align:top}table.i td+td,table.i th+th{border-left:1px solid #4b5563}
table.i tfoot td{font-weight:700;border-top:1px solid #4b5563;border-bottom:1px solid #4b5563}.r{text-align:right}
.sg{display:flex;justify-content:space-between;align-items:flex-end;padding:8px 10px;min-height:70px}
${T.printLang && T.printLang !== 'en' ? '.t h1,.l,table.i th{letter-spacing:0!important}' : ''}
</style></head><body><div class="s"><div class="b">
<div class="t"><h1>${L(out ? 'DELIVERY CHALLAN (JOB WORK)' : 'INWARD CHALLAN (JOB WORK)')}</h1><span class="m">${L(out ? 'Goods returned after job work' : 'Material received for job work')}</span></div>
<div class="h" style="display:flex;gap:12px;align-items:flex-start${T.headerAlign === 'center' ? ';flex-direction:column;align-items:center;text-align:center' : ''}">${logo ? `<img src="${logo}" style="max-height:60px;max-width:130px;object-fit:contain">` : ''}<div><div class="f">${esc(c.name)}</div>${S.companyAddress ? addr(c) : ''}${S.companyContact && c.phone ? `<div>${L('Ph:')} ${esc(c.phone)}</div>` : ''}${c.gstin ? `<div><b>GSTIN: ${esc(c.gstin)}</b></div>` : ''}</div></div>
<div class="g"><div><div class="l">${L(out ? 'Delivered to' : 'Received from')}</div><div style="font-weight:700;font-size:12.5px">${esc(party.name)}</div>${addr(party)}${party.gstin ? `<div><b>GSTIN: ${esc(party.gstin)}</b></div>` : ''}</div>
<div><table>${meta.filter(([, v]) => v).map(([k, v]) => `<tr><td style="color:#4b5563;padding-right:10px">${L(k)}</td><td><b>${esc(v)}</b></td></tr>`).join('')}</table></div></div>
<table class="i"><thead><tr>${cols.map((c2) => `<th${c2.r ? ' class="r"' : ''}>${L(c2.h)}</th>`).join('')}</tr></thead>
<tbody>${lines.map((l, i) => `<tr>${cols.map((c2) => `<td${c2.r ? ' class="r"' : ''}>${c2.v(l, i)}</td>`).join('')}</tr>`).join('')}
<tr style="height:${Math.max(0, 8 - lines.length) * 18}px">${cols.map(() => '<td></td>').join('')}</tr></tbody>
<tfoot><tr>${cols
    .map((c2) =>
      c2.h === 'Quality / Description'
        ? `<td>${L('Total')}</td>`
        : c2.h === 'Qty'
          ? `<td class="r">${num(tot('qty'))}</td>`
          : c2.h === 'Taka'
            ? `<td class="r">${num(tot('taka'))}</td>`
            : c2.h === 'Wastage'
              ? `<td class="r">${num(tot('wastage'))}</td>`
              : c2.h === 'Shortage'
                ? `<td class="r">${num(tot('shortage'))}</td>`
                : c2.h === 'Rejection'
                  ? `<td class="r">${num(tot('rejection'))}</td>`
                  : '<td></td>',
    )
    .join('')}</tr></tfoot></table>
${ch.notes ? `<div style="padding:6px 10px;border-bottom:1px solid #4b5563"><span class="l">${L('Notes:')} </span>${esc(ch.notes)}</div>` : ''}
<div class="sg"><div class="m">${L("Receiver's Signature")}</div><div style="text-align:right">${sign ? `<img src="${sign}" style="max-height:44px;max-width:140px;display:block;margin-left:auto">` : '<div style="height:30px"></div>'}${L('For')} <b>${esc(c.name)}</b><div class="m">${esc(L(T.signatureLabel))}</div></div></div>
</div><div class="m" style="text-align:center;padding:6px">Job-work challan — not a tax invoice. Computer generated.</div></div></body></html>`;
}
