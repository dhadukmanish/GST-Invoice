/**
 * HSN / SAC helpers: digit rules for GSTR-1 Table 12, unit → UQC mapping, and a short list of
 * common codes for quick pick (textile / job-work first). Rates in the list are typical rates only;
 * the business (and its CA) decides the final rate per item.
 */

/** Minimum HSN digits by aggregate turnover: up to ₹5 crore → 4, above → 6. */
export type HsnDigits = 4 | 6;

/** '' when fine, otherwise a short warning. */
export function hsnWarning(hsn: string | null | undefined, minDigits: HsnDigits): string {
  const h = (hsn ?? '').replace(/\s/g, '');
  if (!h) return 'HSN/SAC missing';
  if (!/^\d+$/.test(h)) return 'HSN/SAC must be digits only';
  if (h.length < minDigits) return `HSN/SAC needs at least ${minDigits} digits`;
  if (h.length > 8) return 'HSN/SAC can be at most 8 digits';
  return '';
}

export const isService = (hsn?: string | null) => (hsn ?? '').trim().startsWith('99');

/** Our units → GST UQC codes used in GSTR-1. Unknown units go as OTH. */
const UQC: Record<string, string> = {
  PCS: 'PCS',
  NOS: 'NOS',
  KG: 'KGS',
  KGS: 'KGS',
  GM: 'GMS',
  GMS: 'GMS',
  LTR: 'LTR',
  MTR: 'MTR',
  BOX: 'BOX',
  PACK: 'PAC',
  PAC: 'PAC',
  SET: 'SET',
  DOZ: 'DOZ',
  PAIR: 'PRS',
  PRS: 'PRS',
  BAG: 'BAG',
  SQFT: 'SQF',
  SAREE: 'PCS',
  TAKA: 'ROL',
  ROLL: 'ROL',
  BALE: 'BAL',
  YDS: 'YDS',
};
export const toUqc = (unit?: string | null) => UQC[(unit ?? '').trim().toUpperCase()] ?? 'OTH';

/** Billing unit where the rate is per 1,000 stitches (embroidery job work). */
export const STITCH_UNIT = 'STITCH';

export interface HsnEntry {
  code: string;
  description: string;
  rate: number;
}

export const COMMON_HSN: HsnEntry[] = [
  // Textile job work (services)
  { code: '998821', description: 'Textile manufacturing services (job work: weaving, embroidery, dyeing, printing)', rate: 5 },
  { code: '998822', description: 'Wearing apparel manufacturing services (stitching job work)', rate: 5 },
  { code: '9988', description: 'Manufacturing services on inputs owned by others (job work)', rate: 18 },
  // Fabrics / textiles (goods)
  { code: '5007', description: 'Woven fabrics of silk', rate: 5 },
  { code: '5208', description: 'Woven fabrics of cotton', rate: 5 },
  { code: '5407', description: 'Woven fabrics of synthetic filament yarn (polyester)', rate: 5 },
  { code: '5408', description: 'Woven fabrics of artificial filament yarn (viscose)', rate: 5 },
  { code: '5512', description: 'Woven fabrics of synthetic staple fibres', rate: 5 },
  { code: '5810', description: 'Embroidery in the piece, strips or motifs', rate: 5 },
  { code: '6006', description: 'Knitted or crocheted fabrics', rate: 5 },
  { code: '5402', description: 'Synthetic filament yarn', rate: 5 },
  { code: '5309', description: 'Woven fabrics of flax', rate: 5 },
  { code: '6211', description: 'Garments (other)', rate: 5 },
  { code: '6204', description: "Women's suits, dresses, skirts", rate: 5 },
  { code: '6203', description: "Men's suits, trousers", rate: 5 },
  { code: '5208', description: 'Grey cotton fabric', rate: 5 },
  // General
  { code: '9401', description: 'Seats / chairs', rate: 18 },
  { code: '9403', description: 'Other furniture', rate: 18 },
  { code: '4802', description: 'Paper, uncoated', rate: 18 },
  { code: '8471', description: 'Computers & parts', rate: 18 },
  { code: '8544', description: 'Insulated wire / cables', rate: 18 },
  { code: '9954', description: 'Construction services', rate: 18 },
  { code: '9983', description: 'Professional, technical & business services', rate: 18 },
  { code: '9987', description: 'Maintenance, repair & installation services', rate: 18 },
  { code: '9965', description: 'Goods transport services', rate: 5 },
].filter((e, i, a) => a.findIndex((x) => x.code === e.code) === i);
