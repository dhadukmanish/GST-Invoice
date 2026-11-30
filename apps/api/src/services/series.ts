import { and, eq, sql as dsql } from 'drizzle-orm';
import { financialYear, formatInvoiceNo } from '@gst/shared';
import { schema, type Tx } from '../db/client';
import { getSetting, setSetting } from './settings';

export interface Series {
  prefix: string;
  nextNumber: number;
  padding: number;
  seqFy?: string;
}

/**
 * Next number of a document series kept in settings (resets every financial year).
 * Locks the settings row so two users never get the same number; skips numbers already used.
 */
export async function nextSeriesNo(
  tx: Tx,
  tenantId: string,
  key: string,
  defaults: Series,
  date: string,
  exists: (no: string) => Promise<boolean>,
): Promise<string> {
  await tx.insert(schema.settings).values({ tenantId, key, value: defaults }).onConflictDoNothing();
  await tx.execute(dsql`SELECT 1 FROM settings WHERE tenant_id = ${tenantId} AND key = ${key} FOR UPDATE`);
  const s = { ...defaults, ...(await getSetting<Partial<Series>>(tenantId, key, tx)) };
  const fy = financialYear(date);
  let seq = s.seqFy && s.seqFy !== fy ? 1 : s.nextNumber;
  for (let guard = 0; guard < 1000; guard++, seq++) {
    const no = formatInvoiceNo(s.prefix, seq, s.padding, date);
    if (!(await exists(no))) {
      await setSetting(tenantId, key, { ...s, nextNumber: seq + 1, seqFy: fy }, tx);
      return no;
    }
  }
  throw new Error('Could not find a free number in the series');
}

export async function previewSeriesNo(tenantId: string, key: string, defaults: Series, date: string, tx: Tx) {
  const s = { ...defaults, ...(await getSetting<Partial<Series>>(tenantId, key, tx)) };
  const fy = financialYear(date);
  return formatInvoiceNo(s.prefix, s.seqFy && s.seqFy !== fy ? 1 : s.nextNumber, s.padding, date);
}

export const CHALLAN_SERIES: Record<'IN' | 'OUT', Series> = {
  IN: { prefix: 'IN/{FY}/', nextNumber: 1, padding: 4 },
  OUT: { prefix: 'DC/{FY}/', nextNumber: 1, padding: 4 },
};

export const challanExists = (tx: Tx, tenantId: string, type: string) => async (no: string) => {
  const [hit] = await tx
    .select({ id: schema.challans.id })
    .from(schema.challans)
    .where(and(eq(schema.challans.tenantId, tenantId), eq(schema.challans.type, type), eq(schema.challans.challanNo, no)));
  return Boolean(hit);
};
