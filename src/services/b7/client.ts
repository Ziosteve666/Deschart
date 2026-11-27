import { accountHeaders } from '../b4/client';
import type { MembershipState } from '../../types/domain';

export type Duration = 1 | 3 | 6 | 12;
export const durations = [1, 3, 6, 12] as const;
export type PaymentMode = 'SANDBOX' | 'DISABLED';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'expired' | 'cancelled' | 'refunded' | 'review';
export const paymentLabels: Record<PaymentStatus, string> = {
  pending: 'Menunggu pembayaran', paid: 'Lunas', failed: 'Gagal', expired: 'Kedaluwarsa',
  cancelled: 'Dibatalkan', refunded: 'Dana dikembalikan', review: 'Perlu ditinjau',
};

export const membershipLabels: Record<MembershipState, string> = {
  FREE: 'Free', TRIAL_ACTIVE: 'Free Trial 72 Jam Aktif', TRIAL_EXPIRED: 'Masa Trial Berakhir',
  VIP_ACTIVE: 'VIP Aktif', VIP_EXPIRED: 'Masa VIP Berakhir', OWNER_ACTIVE: 'Pemilik',
  SUSPENDED: 'Ditangguhkan', DISABLED: 'Dinonaktifkan', MEMBERSHIP_UNAVAILABLE: 'Status belum tersedia',
};

export interface PlanInput { name: string; duration: Duration; price: number; enabled: boolean }
export interface Plan extends PlanInput { id: string }
export interface Catalog {
  plans: Array<Omit<Plan, 'enabled'>>;
  mode: PaymentMode;
  payment_notice: string | null;
}

export interface Quote {
  plan_id: string;
  plan_name: string;
  duration: Duration;
  base_price: number;
  discount: number;
  gross: number;
  currency: 'IDR';
  voucher_code: string | null;
}
export interface Order extends Quote {
  id: string;
  mode: 'SANDBOX';
  status: PaymentStatus;
  redirect_url: string | null;
  created_at: string;
  expires_at: string;
  checked_at: string | null;
  paid_at: string | null;
  last_error: string | null;
}
export interface AdminPayment extends Omit<Order, 'redirect_url'> {
  user_id: string;
  provider_status: string | null;
  provider_transaction: string | null;
}

export interface Overview {
  members: { registered: number; free: number; trial: number; vip: number; expiring_7d: number };
  payments: { status: PaymentStatus; total: number; settled_idr: number }[];
  payment_mode: PaymentMode;
  payment_notice: string | null;
}
export interface AdminUser {
  user_id: string;
  email: string | null;
  confirmed: boolean;
  created_at: string;
  is_admin: boolean;
  is_owner: boolean;
  state: MembershipState;
  account_status: 'ACTIVE' | 'SUSPENDED' | 'DISABLED';
  trial_ends_at: string | null;
  vip_ends_at: string | null;
}
export interface VoucherInput {
  kind: 'discount' | 'free';
  percent: number | null;
  amount: number | null;
  duration: Duration | null;
  plan_id: string | null;
  user_id: string | null;
  max_uses: number;
  expires_at: string;
  enabled: boolean;
}
export interface Voucher extends VoucherInput { code: string; uses: number }
export interface AuditRecord {
  id: string;
  actor: string | null;
  action: string;
  target: string;
  reason: string | null;
  before_value: Record<string, unknown> | null;
  after_value: Record<string, unknown> | null;
  created_at: string;
}
export interface Page<T> { items: T[]; next_offset: number | null }

export async function request<T>(path: string, options: {
  method?: 'POST' | 'PUT';
  body?: object;
  signal?: AbortSignal;
} = {}): Promise<T> {
  const response = await fetch(path.startsWith('/api/') ? path : '/api/b7' + path, {
    method: options.method, signal: options.signal, cache: 'no-store',
    headers: { ...await accountHeaders(), ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    const detail = error?.detail;
    throw new Error(typeof detail === 'string' ? detail :
      response.status === 422 ? 'Periksa kembali isian formulir.' :
      response.status === 403 ? 'Akses ditolak.' : 'Layanan belum dapat dihubungi. Coba lagi.');
  }
  return response.status === 204 ? undefined as T : response.json();
}
