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
import { apiGet } from "@/lib/api";
import { useMe } from "@/lib/session";
import AppLayout from "@/components/AppLayout";
import type { MarginReport } from "@/lib/types";
import { marginTone, pct, tl } from "@/lib/types";
import { Card } from "@/components/ui/card";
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

export default function Reports() {
  const { data: me } = useMe();
  const isAdmin = me?.role === "admin";

  const { data: report, isError } = useQuery<MarginReport>({
    queryKey: ["reports", "margin"],
    queryFn: () => apiGet<MarginReport>("/reports/margin"),
    enabled: Boolean(isAdmin),
  });

  const monthly = report?.monthly ?? [];
  const staff = report?.staff ?? [];

  return (
    <AppLayout
      title="Marj Raporu"
      subtitle="Personel bazlı indirim tutarları ve aylık kâr marjı etkisi."
    >
      {!isAdmin ? (
        <Card className="p-10 text-center text-sm text-muted-foreground" data-testid="reports-forbidden">
          Bu sayfa yalnızca yöneticiler için erişilebilir.
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3" data-testid="report-kpis">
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
                        formatter={(v: number) => tl(v)}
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
                En çok indirim veren personel üstte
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
