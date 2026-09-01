import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Download } from "lucide-react";
import { apiGet } from "@/lib/api";
import { useMe } from "@/lib/session";
import AppLayout from "@/components/AppLayout";
import type { MarginReport, User } from "@/lib/types";
import { marginTone, pct, tl } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const compact = (v: number) =>
  new Intl.NumberFormat("tr-TR", { notation: "compact", maximumFractionDigits: 1 }).format(v);

const toISODate = (d: Date) => d.toISOString().slice(0, 10);

const ALL_STAFF = "__tumu__";

const RANGE_PRESETS: { label: string; get: () => [string, string] }[] = [
  {
    label: "Bu Ay",
    get: () => {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return [toISODate(start), toISODate(now)];
    },
  },
  {
    label: "Geçen Ay",
    get: () => {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      return [toISODate(start), toISODate(end)];
    },
  },
  {
    label: "Son 3 Ay",
    get: () => {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth() - 2, 1);
      return [toISODate(start), toISODate(now)];
    },
  },
  {
    label: "Bu Yıl",
    get: () => {
      const now = new Date();
      const start = new Date(now.getFullYear(), 0, 1);
      return [toISODate(start), toISODate(now)];
    },
  },
];

export default function Reports() {
  const { data: me } = useMe();
  const isAdmin = me?.role === "admin";
  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");
  const [staffFilter, setStaffFilter] = useState(ALL_STAFF);

  const { data: users } = useQuery<User[]>({
    queryKey: ["users"],
    queryFn: () => apiGet<User[]>("/auth/users"),
    enabled: Boolean(isAdmin),
  });
  const staffOptions = (users ?? [])
    .filter((u) => u.role === "staff")
    .sort((a, b) => a.name.localeCompare(b.name, "tr"));

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (rangeStart) params.set("start", rangeStart);
    if (rangeEnd) params.set("end", rangeEnd);
    if (staffFilter !== ALL_STAFF) params.set("staff_id", staffFilter);
    const qs = params.toString();
    return qs ? `?${qs}` : "";
  }, [rangeStart, rangeEnd, staffFilter]);

  const { data: report, isError } = useQuery<MarginReport>({
    queryKey: ["reports", "margin", rangeStart, rangeEnd, staffFilter],
    queryFn: () => apiGet<MarginReport>(`/reports/margin${query}`),
    enabled: Boolean(isAdmin),
  });

  const monthly = report?.monthly ?? [];
  const staff = report?.staff ?? [];

  return (
    <AppLayout
      title="Marj Raporu"
      subtitle="Personel bazlı indirim tutarları, marj kaybı ve aylık kâr marjı etkisi."
    >
      {!isAdmin ? (
        <Card className="p-10 text-center text-sm text-muted-foreground" data-testid="reports-forbidden">
          Bu sayfa yalnızca yöneticiler için erişilebilir.
        </Card>
      ) : (
        <>
          <Card className="p-4" data-testid="report-date-filter">
            <p className="overline">Filtreler</p>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="staff-filter" className="text-xs">Personel</Label>
                <Select value={staffFilter} onValueChange={setStaffFilter}>
                  <SelectTrigger id="staff-filter" className="w-48" data-testid="report-staff-filter">
                    <SelectValue placeholder="Tüm Personel" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_STAFF}>Tüm Personel</SelectItem>
                    {staffOptions.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="range-start" className="text-xs">Başlangıç</Label>
                <Input
                  id="range-start"
                  type="date"
                  className="w-40"
                  data-testid="report-range-start"
                  value={rangeStart}
                  onChange={(e) => setRangeStart(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="range-end" className="text-xs">Bitiş</Label>
                <Input
                  id="range-end"
                  type="date"
                  className="w-40"
                  data-testid="report-range-end"
                  value={rangeEnd}
                  onChange={(e) => setRangeEnd(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {RANGE_PRESETS.map((p) => (
                  <Button
                    key={p.label}
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid={`report-range-preset-${p.label}`}
                    onClick={() => {
                      const [s, e] = p.get();
                      setRangeStart(s);
                      setRangeEnd(e);
                    }}
                  >
                    {p.label}
                  </Button>
                ))}
                {(rangeStart || rangeEnd || staffFilter !== ALL_STAFF) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="report-range-clear"
                    onClick={() => {
                      setRangeStart("");
                      setRangeEnd("");
                      setStaffFilter(ALL_STAFF);
                    }}
                  >
                    Filtreleri Temizle
                  </Button>
                )}
              </div>
              <a
                href={`/api/reports/margin/export${query}`}
                data-testid="report-export-excel-btn"
                className="ml-auto inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity duration-150 hover:opacity-90"
              >
                <Download className="size-4" />
                Excel'e Aktar
              </a>
            </div>
          </Card>

          <div className="mt-6 grid gap-4 sm:grid-cols-3" data-testid="report-kpis">
            <Card className="p-5" data-testid="report-kpi-discount">
              <p className="overline">Verilen Toplam İndirim</p>
              <p className="mt-3 font-mono text-3xl font-bold tracking-tight">
                {tl(report?.total_discount ?? 0)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Onaylanan + karşı teklifler</p>
            </Card>
            <Card className="p-5" data-testid="report-kpi-granted">
              <p className="overline">İndirim Verilen Talep</p>
              <p className="mt-3 font-mono text-3xl font-bold tracking-tight">
                {report?.total_granted ?? 0}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Adet</p>
            </Card>
            <Card className="p-5" data-testid="report-kpi-avg-pct">
              <p className="overline">Ortalama İndirim Oranı</p>
              <p className="mt-3 font-mono text-3xl font-bold tracking-tight">
                {pct(report?.avg_discount_pct ?? 0)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Liste fiyatı üzerinden</p>
            </Card>
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-2">
            <Card className="p-5" data-testid="monthly-discount-chart">
              <p className="overline">Aylık Verilen İndirim (₺)</p>
              {monthly.length === 0 ? (
                <p className="py-16 text-center text-sm text-muted-foreground" data-testid="monthly-discount-empty">
                  {isError ? "Rapor yüklenemedi." : "Henüz karara bağlanmış talep yok."}
                </p>
              ) : (
                <div className="mt-4 h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthly} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#475569" }} />
                      <YAxis tickFormatter={compact} tick={{ fontSize: 11, fill: "#475569" }} />
                      <Tooltip
                        formatter={(v) => tl(Number(v))}
                        contentStyle={{ borderRadius: 8, borderColor: "#E2E8F0", fontSize: 12 }}
                      />
                      <Bar dataKey="discount_total" name="Verilen indirim" fill="#0284C7" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            <Card className="p-5" data-testid="monthly-margin-chart">
              <p className="overline">Aylık Ortalama Kâr Marjı (%) & Talep Adedi</p>
              {monthly.length === 0 ? (
                <p className="py-16 text-center text-sm text-muted-foreground" data-testid="monthly-margin-empty">
                  {isError ? "Rapor yüklenemedi." : "Grafik için yeterli veri yok."}
                </p>
              ) : (
                <div className="mt-4 h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={monthly} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#475569" }} />
                      <YAxis tick={{ fontSize: 11, fill: "#475569" }} />
                      <Tooltip contentStyle={{ borderRadius: 8, borderColor: "#E2E8F0", fontSize: 12 }} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Line
                        type="monotone"
                        dataKey="avg_margin"
                        name="Ort. marj %"
                        stroke="#16A34A"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="requests"
                        name="Talep adedi"
                        stroke="#D97706"
                        strokeWidth={2}
                        dot={{ r: 3 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          </div>

          <Card className="mt-6 p-0 overflow-hidden" data-testid="staff-report-card">
            <div className="border-b border-border px-5 py-4">
              <h2 className="font-heading text-lg font-bold">Personel Bazlı Döküm</h2>
              <p className="text-xs text-muted-foreground">
                En çok indirim veren personel üstte · "Marj Kaybı" = liste fiyatındaki marj
                ile onaylanan fiyattaki marj arasındaki fark (puan) · sadece personelin
                "müşteri kullandı" olarak onayladığı talepler sayılır
              </p>
            </div>
            {staff.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-muted-foreground" data-testid="staff-report-empty">
                {isError ? "Rapor yüklenemedi." : "Henüz talep kaydı yok."}
              </p>
            ) : (
              <Table data-testid="staff-report-table">
                <TableHeader>
                  <TableRow>
                    <TableHead>Personel</TableHead>
                    <TableHead className="text-right">Talep</TableHead>
                    <TableHead className="text-right">Onay</TableHead>
                    <TableHead className="text-right">Karşı Teklif</TableHead>
                    <TableHead className="text-right">Red</TableHead>
                    <TableHead className="text-right">Verilen İndirim</TableHead>
                    <TableHead className="text-right">Ort. İndirim</TableHead>
                    <TableHead className="text-right">Ort. Marj</TableHead>
                    <TableHead className="text-right">Ort. Marj Kaybı</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {staff.map((s) => (
                    <TableRow key={s.staff_id} className="hover:bg-muted/60" data-testid={`staff-report-row-${s.staff_id}`}>
                      <TableCell className="font-medium">{s.staff_name}</TableCell>
                      <TableCell className="text-right font-mono text-sm">{s.total}</TableCell>
                      <TableCell className="text-right font-mono text-sm text-emerald-700">{s.approved}</TableCell>
                      <TableCell className="text-right font-mono text-sm text-amber-700">{s.countered}</TableCell>
                      <TableCell className="text-right font-mono text-sm text-rose-700">{s.rejected}</TableCell>
                      <TableCell className="text-right font-mono text-sm font-semibold" data-testid={`staff-report-discount-${s.staff_id}`}>
                        {tl(s.discount_total)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm">{pct(s.avg_discount_pct)}</TableCell>
                      <TableCell className="text-right">
                        <span className={`inline-block rounded-md border px-2 py-0.5 font-mono text-xs font-bold ${marginTone(s.avg_final_margin)}`}>
                          {pct(s.avg_final_margin)}
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm font-semibold text-rose-700" data-testid={`staff-report-margin-loss-${s.staff_id}`}>
                        {s.avg_margin_loss_pct === null ? "—" : `-${s.avg_margin_loss_pct.toFixed(1)} puan`}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </>
      )}
    </AppLayout>
  );
}
