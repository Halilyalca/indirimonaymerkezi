import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { apiGet } from "@/lib/api";
import { useMe } from "@/lib/session";
import AppLayout from "@/components/AppLayout";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface AuditLogEntry {
  id: string;
  actor_id: string;
  actor_name: string;
  action: string;
  summary: string;
  detail: Record<string, unknown>;
  created_at: string;
}

const ACTION_LABELS: Record<string, string> = {
  price_discounts_updated: "İskonto Ayarı",
  products_uploaded: "Fiyat/Excel Yükleme",
  stock_uploaded: "Stok Yükleme",
  product_deleted: "Ürün Silindi",
  all_products_deleted: "Tüm Ürünler Silindi",
};

const ACTION_TONE: Record<string, string> = {
  price_discounts_updated: "border-sky-200 bg-sky-50 text-sky-800",
  products_uploaded: "border-emerald-200 bg-emerald-50 text-emerald-800",
  stock_uploaded: "border-emerald-200 bg-emerald-50 text-emerald-800",
  product_deleted: "border-rose-200 bg-rose-50 text-rose-800",
  all_products_deleted: "border-rose-200 bg-rose-50 text-rose-800",
};

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export default function AuditLog() {
  const { data: me } = useMe();
  const isAdmin = me?.role === "admin";

  const { data: entries, isError } = useQuery<AuditLogEntry[]>({
    queryKey: ["audit-log"],
    queryFn: () => apiGet<AuditLogEntry[]>("/audit-log"),
    enabled: Boolean(isAdmin),
  });

  return (
    <AppLayout
      title="Denetim Kaydı"
      subtitle="Fiyat, iskonto ve ürün verisiyle ilgili işlemleri kim ne zaman yaptı."
    >
      {!isAdmin ? (
        <Card className="p-10 text-center text-sm text-muted-foreground" data-testid="audit-log-forbidden">
          Bu sayfa yalnızca yöneticiler için erişilebilir.
        </Card>
      ) : (
        <Card className="p-0 overflow-hidden" data-testid="audit-log-card">
          {(entries ?? []).length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-muted-foreground" data-testid="audit-log-empty">
              {isError ? "Kayıtlar yüklenemedi." : "Henüz bir kayıt yok."}
            </p>
          ) : (
            <Table data-testid="audit-log-table">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[160px]">Tarih</TableHead>
                  <TableHead className="w-[140px]">Kullanıcı</TableHead>
                  <TableHead className="w-[160px]">İşlem</TableHead>
                  <TableHead>Özet</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(entries ?? []).map((e) => (
                  <TableRow key={e.id} data-testid={`audit-log-row-${e.id}`}>
                    <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                      {fmtDate(e.created_at)}
                    </TableCell>
                    <TableCell className="font-medium">{e.actor_name}</TableCell>
                    <TableCell>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${ACTION_TONE[e.action] ?? "border-border bg-muted text-muted-foreground"}`}
                      >
                        <History className="size-3" />
                        {ACTION_LABELS[e.action] ?? e.action}
                      </span>
                    </TableCell>
                    <TableCell className="text-sm">{e.summary}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      )}
    </AppLayout>
  );
}
