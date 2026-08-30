// Backend Pydantic modellerinin (backend/models/schemas.py) elle yazılmış TS karşılıkları.
// Bir model değiştiğinde burası aynı düzenlemede güncellenir.

export type Role = "admin" | "staff";
export type RequestStatus = "pending" | "approved" | "rejected" | "countered";

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  created_at: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  prices: Record<string, number>;
  cost: number | null;
  margins: Record<string, number> | null;
  updated_at: string;
}

export interface UploadResult {
  inserted: number;
  updated: number;
  skipped: number;
  errors: string[];
}

export interface DiscountRequest {
  id: string;
  product_id: string;
  product_sku: string;
  product_name: string;
  price_code: string;
  price_code_label: string;
  list_price: number;
  requested_price: number;
  customer_name: string;
  reason: string;
  status: RequestStatus;
  staff_id: string;
  staff_name: string;
  admin_note: string;
  approved_price: number | null;
  cost: number | null;
  list_margin: number | null;
  final_margin: number | null;
  created_at: string;
  decided_at: string | null;
  seen_by_admin: boolean;
}

export interface Stats {  products: number;
  pending: number;
  approved: number;
  rejected: number;
  countered: number;
  avg_margin: number | null;
}

// backend/routers/reports.py karşılıkları
export interface StaffRow {
  staff_id: string;
  staff_name: string;
  total: number;
  approved: number;
  countered: number;
  rejected: number;
  pending: number;
  discount_total: number;
  avg_discount_pct: number;
  avg_final_margin: number | null;
}

export interface MonthPoint {
  month: string;
  label: string;
  requests: number;
  granted: number;
  discount_total: number;
  avg_margin: number | null;
}

export interface MarginReport {
  staff: StaffRow[];
  monthly: MonthPoint[];
  total_discount: number;
  total_granted: number;
  avg_discount_pct: number;
}

export interface PriceCode {  code: string;
  label: string;
  badge: string;
}

// backend/lib/pricing.py PRICE_CODES ile senkron
export const PRICE_CODES: PriceCode[] = [
  { code: "pesin", label: "Peşin", badge: "Peşin" },
  { code: "kredi_karti", label: "Kredi Kartı", badge: "KK" },
  { code: "taksit", label: "Taksit", badge: "Taksit" },
  { code: "uc_arti_uc", label: "3+3", badge: "3+3" },
  { code: "bes_tp", label: "5 TP", badge: "5TP" },
  { code: "on_tp", label: "10 TP", badge: "10TP" },
  { code: "onbes_tp", label: "15 TP", badge: "15TP" },
  { code: "yirmi_tp", label: "20 TP", badge: "20TP" },
  { code: "on_tk", label: "10 TK", badge: "10TK" },
  { code: "onbes_tk", label: "15 TK", badge: "15TK" },
  { code: "yirmi_tk", label: "20 TK", badge: "20TK" },
  { code: "alti_arti_on", label: "6+10", badge: "6+10" },
];

export const STATUS_LABELS: Record<RequestStatus, string> = {
  pending: "Bekliyor",
  approved: "Onaylandı",
  rejected: "Reddedildi",
  countered: "Karşı Teklif",
};

export const tl = (value: number | null | undefined): string =>
  value === null || value === undefined
    ? "—"
    : new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 }).format(value) + " ₺";

export const pct = (value: number | null | undefined): string =>
  value === null || value === undefined ? "—" : `${value.toFixed(1)}%`;

export const marginTone = (m: number | null | undefined): string => {
  if (m === null || m === undefined) return "bg-muted text-muted-foreground border-border";
  if (m >= 25) return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (m >= 15) return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-rose-50 text-rose-700 border-rose-200";
};

export const statusTone: Record<RequestStatus, string> = {
  pending: "bg-blue-50 text-blue-700 border-blue-200",
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-rose-50 text-rose-700 border-rose-200",
  countered: "bg-amber-50 text-amber-800 border-amber-200",
};
