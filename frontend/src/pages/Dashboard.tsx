import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { apiGet } from "@/lib/api";
import { useMe } from "@/lib/session";
import AppLayout, { useStats } from "@/components/AppLayout";
import type { DiscountRequest } from "@/lib/types";
import { STATUS_LABELS, pct, statusTone, tl } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

interface Kpi {
  key: string;
  label: string;
  value: string;
  hint: string;
}

export default function Dashboard() {
  const { data: me } = useMe();
  const isAdmin = me?.role === "admin";
  const { data: stats } = useStats(Boolean(me));

  const { data: requests, isError } = useQuery<DiscountRequest[]>({
    queryKey: ["requests"],
    queryFn: () => apiGet<DiscountRequest[]>("/requests"),
    enabled: Boolean(me),
  });

  const recent = (requests ?? []).slice(0, 6);

  const kpis: Kpi[] = [
    { key: "products", label: "Katalog Ürünü", value: String(stats?.products ?? 0), hint: "12 fiyat kodu ile" },
    { key: "pending", label: "Bekleyen Talep", value: String(stats?.pending ?? 0), hint: isAdmin ? "Kararınızı bekliyor" : "Onay bekliyor" },
    { key: "approved", label: "Onaylanan", value: String(stats?.approved ?? 0), hint: "Tamamlanan indirim" },
    isAdmin
      ? { key: "margin", label: "Ortalama Kâr Marjı", value: pct(stats?.avg_margin), hint: "Tüm fiyat kodları" }
      : { key: "countered", label: "Karşı Teklif", value: String(stats?.countered ?? 0), hint: "Yönetici tutar belirledi" },
  ];

  return (
    <AppLayout
      title={isAdmin ? "Yönetici Paneli" : "Personel Paneli"}
      subtitle={
        isAdmin
          ? "Maliyet, satış fiyatı ve marjlar tek ekranda."
          : "Ürün fiyatlarını görüntüleyin ve indirim talebi oluşturun."
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="kpi-grid">
        {kpis.map((k) => (
          <Card key={k.key} className="p-5" data-testid={`kpi-${k.key}`}>
            <p className="overline">{k.label}</p>
            <p className="mt-3 font-mono text-3xl font-bold tracking-tight">{k.value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{k.hint}</p>
          </Card>
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card className="p-0 overflow-hidden" data-testid="recent-requests-card">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <div>
              <h2 className="font-heading text-lg font-bold">Son İndirim Talepleri</h2>
              <p className="text-xs text-muted-foreground">En güncel 6 kayıt</p>
            </div>
            <Link to="/talepler" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Tümü <ArrowUpRight className="size-4" />
            </Link>
          </div>
          {recent.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-muted-foreground" data-testid="recent-requests-empty">
              {isError ? "Talepler şu anda yüklenemedi." : "Henüz indirim talebi yok."}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {recent.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5" data-testid={`recent-request-${r.id}`}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{r.product_name}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.staff_name} · <span className="font-mono">{r.price_code_label}</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-sm font-semibold">{tl(r.requested_price)}</p>
                    <p className="font-mono text-[11px] text-muted-foreground line-through">{tl(r.list_price)}</p>
                  </div>
                  <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusTone[r.status]}`}>
                    {STATUS_LABELS[r.status]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5" data-testid="quick-links-card">
          <p className="overline">Hızlı İşlemler</p>
          <div className="mt-4 grid gap-2.5">
            <Link to="/urunler" className={buttonVariants({ variant: "default" })}>
              Ürün & Fiyat Listesi
            </Link>
            <Link to="/talepler" className={buttonVariants({ variant: "outline" })}>
              {isAdmin ? "Onay Merkezi" : "Taleplerim"}
            </Link>
            {isAdmin && (
              <Link to="/yukleme" className={buttonVariants({ variant: "outline" })}>
                Excel ile Fiyat Yükle
              </Link>
            )}
          </div>
          <div className="mt-6 rounded-md border border-border bg-muted/50 p-4 text-xs leading-relaxed text-muted-foreground">
            {isAdmin
              ? "Bir talebi onaylarken güncel marj yüzdesi anında hesaplanır; dilerseniz karşı teklif tutarı belirleyebilirsiniz."
              : "Bir fiyat kodunu seçip yanındaki “İndirim Talep Et” butonuyla yöneticiye talep gönderin."}
          </div>
        </Card>
      </div>
    </AppLayout>
  );
}
