import { useQuery } from '@tanstack/react-query';
import { can, type Permission } from '@gst/shared';
import { api } from './api';
import { useAuth } from './store';

export interface Customer {
  id: string;
  name: string;
  gstin: string;
  stateCode: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  pincode: string;
  openingBalance: number;
  creditDays: number;
  brokerId: string | null;
  notes: string;
  isActive: boolean;
  outstanding?: number;
  invoiceCount?: number;
}
export interface Item {
  id: string;
  name: string;
  description: string;
  hsn: string;
  unit: string;
  rate: number;
  gstRate: number;
  stitches: number;
  isActive: boolean;
}

export const useCustomers = (all = false) => useQuery({ queryKey: ['customers', all], queryFn: () => api.get<Customer[]>(`/api/customers?active=${all ? 'all' : 'active'}`) });
export const useItems = (all = false) => useQuery({ queryKey: ['items', all], queryFn: () => api.get<Item[]>(`/api/items?active=${all ? 'all' : 'active'}`) });
export const useCompany = () => useQuery({ queryKey: ['company'], queryFn: () => api.get<Record<string, any>>('/api/settings/company') });
export const useInvoiceSettings = () => useQuery({ queryKey: ['invoice-settings'], queryFn: () => api.get<any>('/api/settings/invoice') });

export interface Broker {
  id: string;
  name: string;
  phone: string;
  commissionPct: number;
  notes: string;
  isActive: boolean;
  parties?: number;
}
export interface Features {
  billingStyle: 'direct' | 'inward' | 'outward' | 'full';
  brokers: boolean;
  stitches: boolean;
  takaLot: boolean;
  wastage: boolean;
  kasarTds: boolean;
  alertDays1: number;
  alertDays2: number;
}
export const useFeatures = () => useQuery({ queryKey: ['features'], queryFn: () => api.get<Features>('/api/settings/features'), staleTime: 60_000 });
export const useBrokers = () => useQuery({ queryKey: ['brokers'], queryFn: () => api.get<Broker[]>('/api/brokers') });
/** Which challan types this business uses. */
export const challanTypes = (f?: Features) => {
  const s = f?.billingStyle ?? 'direct';
  return { IN: s === 'inward' || s === 'full', OUT: s === 'outward' || s === 'full' };
};

/** What the signed-in user's role may do (the API enforces the same rules). */
export function useCan() {
  const role = useAuth((s) => s.session?.user.role);
  return (p: Permission) => can(role, p);
}
