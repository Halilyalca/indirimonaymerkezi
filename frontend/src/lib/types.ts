// Backend Pydantic modellerinin (backend/models/schemas.py) elle yazılmış TS karşılıkları.
// Bir model değiştiğinde burası aynı düzenlemede güncellenir.

export type Role = "admin" | "staff";
export type RequestStatus = "pending" | "approved" | "rejected" | "countered";
export type UserStatus = "pending" | "active" | "rejected";
export type Department = "beyaz_esya" | "televizyon" | "kucuk_ev_aletleri" | "spor_outdoor";

export interface User {
  id: string;
  name: string;
  role: Role;
  branch_no: string | null;
  department: Department | null;
  status: UserStatus;
  created_at: string;
}

// backend/models/schemas.py DEPARTMENT_LABELS ile senkron
export const DEPARTMENT_OPTIONS: { value: Department; label: string }[] = [
  { value: "beyaz_esya", label: "Beyaz Eşya & Ankastre" },
  { value: "televizyon", label: "Ev Elektroniği" },
  { value: "kucuk_ev_aletleri", label: "Küçük Ev Aletleri" },
  { value: "spor_outdoor", label: "Spor & Outdoor" },
];

export const DEPARTMENT_LABELS: Record<Department, string> = {
  beyaz_esya: "Beyaz Eşya & Ankastre",
  televizyon: "Ev Elektroniği",
  kucuk_ev_aletleri: "Küçük Ev Aletleri",
  spor_outdoor: "Spor & Outdoor",
};

export const USER_STATUS_LABELS: Record<UserStatus, string> = {
  pending: "Onay Bekliyor",
  active: "Aktif",
  rejected: "Reddedildi",
};

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  brand: string | null;
  stock: Record<string, number>;
  prices: Record<string, number>;
  list_prices: Record<string, number>;
  cost: number | null;
  cost_ex_vat: number | null;
  margins: Record<string, number> | null;
  updated_at: string;
}

export interface UploadResult {
  inserted: number;
  updated: number;
  skipped: number;
  errors: string[];
}

export type UsageStatus = "awaiting" | "used" | "not_used";

export interface BasketLine {
  product_id: string;
  product_sku: string;
  product_name: string;
  price_code: string;
  price_code_label: string;
  list_price: number;
  cost: number | null;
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
  usage_status: UsageStatus | null;
  items: BasketLine[] | null;
  cost: number | null;
  list_margin: number | null;
  final_margin: number | null;
  created_at: string;
  decided_at: string | null;
  seen_by_admin: boolean;
}

export const USAGE_STATUS_LABELS: Record<UsageStatus, string> = {
  awaiting: "Kullanım Onayı Bekliyor",
  used: "Müşteri Kullandı",
  not_used: "Kullanılmadı",
};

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
  avg_margin_loss_pct: number | null;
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
  range_start: string | null;
  range_end: string | null;
}

export interface PriceCode {  code: string;
  label: string;
  badge: string;
}

// backend/lib/pricing.py PRICE_CODES ile senkron — Halil'in ERP'sindeki gerçek
// Satış fiyat kodu sırası ve isimleri
export const PRICE_CODES: PriceCode[] = [
  { code: "ps", label: "PS", badge: "PS" },
  { code: "kk_taksit", label: "KK Taksit", badge: "KK Taksit" },
  { code: "uc_arti_uc", label: "3+3 Taksit", badge: "3+3" },
  { code: "bes_tp1", label: "5 TP1", badge: "5TP1" },
  { code: "on_tp1", label: "10 TP1", badge: "10TP1" },
  { code: "on_taksit", label: "10 Taksit", badge: "10Tk" },
  { code: "onbes_tp1", label: "15 TP1", badge: "15TP1" },
  { code: "onbes_taksit", label: "15 Taksit", badge: "15Tk" },
  { code: "yirmi_tp2", label: "20 TP2", badge: "20TP2" },
  { code: "yirmi_tk", label: "20 TK", badge: "20TK" },
  { code: "alti_arti_on", label: "6+10", badge: "6+10" },
  { code: "pesin", label: "Peşin Yeni", badge: "Peşin Yeni" },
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

export const adet = (value: number): string =>
  new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 }).format(value);

export const totalStock = (stock: Record<string, number> | null | undefined): number =>
  Object.values(stock ?? {}).reduce((sum, v) => sum + v, 0);

export const stockTone = (total: number): string => {
  if (total <= 0) return "bg-red-50 text-red-700 border-red-200";
  if (total < 5) return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-muted text-foreground border-border";
};

export const marginTone = (m: number | null | undefined): string => {
  if (m === null || m === undefined) return "bg-muted text-muted-foreground border-border";
  if (m < 0) return "bg-red-600 text-white border-red-700";
  if (m >= 25) return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (m >= 15) return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-rose-50 text-rose-700 border-rose-200";
};

export const isBelowCost = (m: number | null | undefined): boolean =>
  m !== null && m !== undefined && m < 0;

export const statusTone: Record<RequestStatus, string> = {
  pending: "bg-blue-50 text-blue-700 border-blue-200",
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-rose-50 text-rose-700 border-rose-200",
  countered: "bg-amber-50 text-amber-800 border-amber-200",
};