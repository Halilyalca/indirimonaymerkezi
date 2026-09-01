import { AlertTriangle, Check, X } from "lucide-react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiErrorMessage, apiGet, apiPost } from "@/lib/api";
import { useMe } from "@/lib/session";
import AppLayout from "@/components/AppLayout";
import type { DiscountRequest, RequestStatus } from "@/lib/types";
import {
  STATUS_LABELS,
  USAGE_STATUS_LABELS,
  isBelowCost,
  marginTone,
  pct,
  statusTone,
  tl,
} from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const FILTERS: { value: string; label: string }[] = [
  { value: "all", label: "Tümü" },
  { value: "pending", label: "Bekleyen" },
  { value: "usage_awaiting", label: "Personel Onayı Bekliyor" },
  { value: "approved", label: "Onaylanan" },
  { value: "countered", label: "Karşı Teklif" },
  { value: "rejected", label: "Reddedilen" },
];

export default function Requests() {
  const { data: me } = useMe();
  const isAdmin = me?.role === "admin";
  const qc = useQueryClient();
  const [filter, setFilter] = useState("all");
  const [active, setActive] = useState<DiscountRequest | null>(null);
  const [counterPrice, setCounterPrice] = useState("");
  const [note, setNote] = useState("");

  const { data: requests, isError } = useQuery<DiscountRequest[]>({
    queryKey: ["requests"],
    queryFn: () => apiGet<DiscountRequest[]>("/requests"),
    enabled: Boolean(me),
    refetchInterval: 30_000,
  });

  const decide = useMutation({
    mutationFn: (vars: {
      id: string;
      action: "approve" | "reject" | "counter";
      counter_price?: number;
      admin_note: string;
    }) =>
      apiPost<DiscountRequest>(`/requests/${vars.id}/decision`, {
        action: vars.action,
        counter_price: vars.counter_price ?? null,
        admin_note: vars.admin_note,
      }),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["requests"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      toast.success(
        vars.action === "approve"
          ? "Talep onaylandı"
          : vars.action === "reject"
            ? "Talep reddedildi"
            : "Karşı teklif gönderildi",
      );
      setActive(null);
    },
    onError: (err) => toast.error(apiErrorMessage(err, "İşlem tamamlanamadı")),
  });

  const confirmUsage = useMutation({
    mutationFn: (vars: { id: string; used: boolean }) =>
      apiPost<DiscountRequest>(`/requests/${vars.id}/confirm-usage`, { used: vars.used }),
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: ["requests"] });
      qc.invalidateQueries({ queryKey: ["reports"] });
      toast.success(vars.used ? "Kullanıldı olarak işaretlendi" : "Kullanılmadı olarak işaretlendi");
    },
    onError: (err) => toast.error(apiErrorMessage(err, "İşlem tamamlanamadı")),
  });

  const rows = (requests ?? []).filter((r) => {
    if (filter === "all") return true;
    if (filter === "usage_awaiting") return r.usage_status === "awaiting";
    return r.status === filter;
  });

  const openDetail = (r: DiscountRequest) => {
    setActive(r);
    setCounterPrice(String(Math.round((r.requested_price + r.list_price) / 2)));
    setNote("");
  };

  const counter = Number(counterPrice.replace(",", ".")) || 0;
  const counterMargin =
    active && active.cost !== null && active.cost > 0 && counter > 0
      ? ((counter - active.cost) / active.cost) * 100
      : null;

  return (
    <AppLayout
      title={isAdmin ? "Onay Merkezi" : "Taleplerim"}
      subtitle={
        isAdmin
          ? "Onaylayın, reddedin veya yeni tutar belirleyin."
          : "Gönderdiğiniz indirim taleplerinin durumu."
      }
    >
      <Tabs value={filter} onValueChange={setFilter}>
        <TabsList variant="line" data-testid="request-filter-tabs">
          {FILTERS.map((f) => (
            <TabsTrigger key={f.value} value={f.value} data-testid={`request-filter-${f.value}`}>
              {f.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="mt-6 grid gap-4" data-testid="requests-list">
        {rows.length === 0 && (
          <Card className="p-12 text-center text-sm text-muted-foreground" data-testid="requests-empty">
            {isError ? "Talepler şu anda yüklenemedi." : "Bu filtrede talep bulunmuyor."}
          </Card>
        )}
        {rows.map((r) => (
          <Card key={r.id} className="p-5" data-testid={`request-card-${r.id}`}>
            <div className="flex flex-wrap items-start gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusTone[r.status]}`} data-testid={`request-status-${r.id}`}>
                    {STATUS_LABELS[r.status as RequestStatus]}
                  </span>
                  <span className="rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-[11px] font-semibold">
                    {r.price_code_label}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">{r.product_sku}</span>
                </div>
                <p className="mt-2 font-heading text-base font-bold">
                  {r.items && r.items.length > 0 ? `Sepet (${r.items.length} ürün)` : r.product_name}
                </p>
                {r.items && r.items.length > 0 && (
                  <ul className="mt-1.5 space-y-1 rounded-md border border-border bg-muted/40 p-2" data-testid={`request-basket-items-${r.id}`}>
                    {r.items.map((it) => (
                      <li key={it.product_id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate">{it.product_name} <span className="text-muted-foreground">({it.price_code_label})</span></span>
                        <span className="shrink-0 font-mono font-medium">{tl(it.list_price)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-xs text-muted-foreground">
                  {r.staff_name}
                  {r.customer_name ? ` · Müşteri: ${r.customer_name}` : ""} ·{" "}
                  {new Date(r.created_at).toLocaleString("tr-TR")}
                </p>
                {r.reason && <p className="mt-2 text-sm text-foreground/80">“{r.reason}”</p>}
                {r.admin_note && (
                  <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid={`request-admin-note-${r.id}`}>
                    Yönetici notu: {r.admin_note}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
                <div>
                  <p className="overline">Liste</p>
                  <p className="font-mono text-sm font-semibold">{tl(r.list_price)}</p>
                </div>
                <div>
                  <p className="overline">Talep Edilen</p>
                  <p className="font-mono text-sm font-semibold text-sky-700" data-testid={`request-requested-price-${r.id}`}>
                    {tl(r.requested_price)}
                  </p>
                </div>
                {isAdmin && (
                  <div>
                    <p className="overline">Maliyet</p>
                    <p className="font-mono text-sm font-semibold">{tl(r.cost)}</p>
                  </div>
                )}
                {isAdmin && (
                  <div>
                    <p className="overline">Liste Marjı</p>
                    <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-bold ${marginTone(r.list_margin)}`}>
                      {isBelowCost(r.list_margin) && <AlertTriangle className="size-3" />}
                      {pct(r.list_margin)}
                    </span>
                  </div>
                )}
                {isAdmin && (
                  <div>
                    <p className="overline">Talep Marjı</p>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-bold ${marginTone(r.final_margin)}`}
                      data-testid={`request-final-margin-${r.id}`}
                    >
                      {isBelowCost(r.final_margin) && <AlertTriangle className="size-3" />}
                      {pct(r.final_margin)}
                    </span>
                    {isBelowCost(r.final_margin) && (
                      <p className="mt-0.5 text-[11px] font-semibold text-red-600">
                        Maliyetin altında!
                      </p>
                    )}
                  </div>
                )}
                {r.approved_price !== null && (
                  <div>
                    <p className="overline">Onaylanan Tutar</p>
                    <p className="font-mono text-sm font-bold text-emerald-700" data-testid={`request-approved-price-${r.id}`}>
                      {tl(r.approved_price)}
                    </p>
                  </div>
                )}
                {r.usage_status && r.usage_status !== "awaiting" && (
                  <div>
                    <p className="overline">Kullanım</p>
                    <span
                      className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                        r.usage_status === "used"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-border bg-muted text-muted-foreground"
                      }`}
                      data-testid={`request-usage-status-${r.id}`}
                    >
                      {USAGE_STATUS_LABELS[r.usage_status]}
                    </span>
                  </div>
                )}
                {isAdmin && r.usage_status === "awaiting" && (
                  <div>
                    <p className="overline">Kullanım</p>
                    <span
                      className="inline-block rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
                      data-testid={`request-usage-status-${r.id}`}
                    >
                      Personel Onayı Bekliyor
                    </span>
                  </div>
                )}
              </div>

              {!isAdmin && r.usage_status === "awaiting" && (
                <div className="w-full rounded-md border border-amber-200 bg-amber-50 p-3 sm:w-auto">
                  <p className="text-xs font-semibold text-amber-900">
                    Müşteri bu fiyatı kullandı mı?
                  </p>
                  <div className="mt-2 flex gap-2">
                    <Button
                      size="sm"
                      className="bg-emerald-600 text-white hover:bg-emerald-700"
                      disabled={confirmUsage.isPending}
                      data-testid={`confirm-usage-used-btn-${r.id}`}
                      onClick={() => confirmUsage.mutate({ id: r.id, used: true })}
                    >
                      <Check className="size-4" />
                      Evet, Kullanıldı
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={confirmUsage.isPending}
                      data-testid={`confirm-usage-not-used-btn-${r.id}`}
                      onClick={() => confirmUsage.mutate({ id: r.id, used: false })}
                    >
                      <X className="size-4" />
                      Hayır, Kullanılmadı
                    </Button>
                  </div>
                </div>
              )}

              {isAdmin && r.status === "pending" && (
                <div className="flex w-full flex-wrap gap-2 border-t border-border pt-4 sm:w-auto sm:border-0 sm:pt-0">
                  <Button
                    size="sm"
                    className="bg-emerald-600 text-white hover:bg-emerald-700"
                    data-testid={`admin-approve-request-btn-${r.id}`}
                    onClick={() => decide.mutate({ id: r.id, action: "approve", admin_note: "" })}
                  >
                    Onayla
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    data-testid={`admin-counter-open-btn-${r.id}`}
                    onClick={() => openDetail(r)}
                  >
                    Yeni Tutar Belirle
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    data-testid={`admin-reject-request-btn-${r.id}`}
                    onClick={() => decide.mutate({ id: r.id, action: "reject", admin_note: "" })}
                  >
                    Reddet
                  </Button>
                </div>
              )}
            </div>
          </Card>
        ))}
      </div>

      <Dialog open={active !== null} onOpenChange={(open) => !open && setActive(null)}>
        <DialogContent className="sm:max-w-[440px]" data-testid="counter-offer-dialog">
          <DialogHeader>
            <DialogTitle>Karşı Teklif / Yeni Tutar</DialogTitle>
            <DialogDescription>
              {active?.items && active.items.length > 0
                ? `Sepet (${active.items.length} ürün)`
                : `${active?.product_name} · ${active?.price_code_label}`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-md border border-border bg-muted/50 px-3 py-2">
                <p className="overline">Liste</p>
                <p className="font-mono text-sm font-bold">{tl(active?.list_price)}</p>
              </div>
              <div className="rounded-md border border-border bg-muted/50 px-3 py-2">
                <p className="overline">Talep Edilen</p>
                <p className="font-mono text-sm font-bold">{tl(active?.requested_price)}</p>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="counter">Belirlediğiniz Tutar (₺)</Label>
              <Input
                id="counter"
                inputMode="decimal"
                data-testid="admin-counter-price-input"
                value={counterPrice}
                onChange={(e) => setCounterPrice(e.target.value)}
              />
              {counterMargin !== null && (
                <div data-testid="counter-margin-preview">
                  <p className="text-xs text-muted-foreground">
                    Bu tutarda kâr marjı:{" "}
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono font-semibold ${marginTone(counterMargin)}`}
                    >
                      {counterMargin < 0 && <AlertTriangle className="size-3" />}
                      {counterMargin.toFixed(1)}%
                    </span>
                  </p>
                  {counterMargin < 0 && (
                    <p className="mt-1 text-xs font-semibold text-red-600">
                      ⚠ Bu tutar maliyetin altında, zarar demektir.
                    </p>
                  )}
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="note">Personele Not</Label>
              <Textarea
                id="note"
                rows={3}
                placeholder="Örn. En fazla bu tutara inebiliriz."
                data-testid="admin-counter-note-textarea"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setActive(null)} data-testid="counter-cancel-btn">
              Vazgeç
            </Button>
            <Button
              disabled={decide.isPending || counter <= 0}
              data-testid="admin-counter-offer-submit-btn"
              onClick={() =>
                active &&
                decide.mutate({
                  id: active.id,
                  action: "counter",
                  counter_price: counter,
                  admin_note: note,
                })
              }
            >
              {decide.isPending ? "Gönderiliyor…" : "Tutarı Bildir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
