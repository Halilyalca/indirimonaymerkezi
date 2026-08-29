import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, TicketPercent } from "lucide-react";
import { toast } from "sonner";
import { apiErrorMessage, apiGet, apiPost } from "@/lib/api";
import { useMe } from "@/lib/session";
import AppLayout from "@/components/AppLayout";
import type { DiscountRequest, Product } from "@/lib/types";
import { PRICE_CODES, marginTone, pct, tl } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface Target {
  product: Product;
  code: string;
}

export default function Products() {
  const { data: me } = useMe();
  const isAdmin = me?.role === "admin";
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [activeCode, setActiveCode] = useState("pesin");
  const [target, setTarget] = useState<Target | null>(null);
  const [requestedPrice, setRequestedPrice] = useState("");
  const [customer, setCustomer] = useState("");
  const [reason, setReason] = useState("");

  const { data: products, isError } = useQuery<Product[]>({
    queryKey: ["products"],
    queryFn: () => apiGet<Product[]>("/products"),
    enabled: Boolean(me),
  });

  const rows = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("tr");
    return (products ?? []).filter(
      (p) =>
        !q ||
        p.name.toLocaleLowerCase("tr").includes(q) ||
        p.sku.toLocaleLowerCase("tr").includes(q) ||
        p.category.toLocaleLowerCase("tr").includes(q),
    );
  }, [products, search]);

  const createRequest = useMutation({
    mutationFn: (vars: {
      product_id: string;
      price_code: string;
      requested_price: number;
      customer_name: string;
      reason: string;
    }) => apiPost<DiscountRequest>("/requests", vars),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["requests"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      toast.success("İndirim talebi yöneticiye gönderildi");
      closeDialog();
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Talep oluşturulamadı")),
  });

  const openDialog = (product: Product, code: string) => {
    setTarget({ product, code });
    const list = product.prices[code] ?? 0;
    setRequestedPrice(String(Math.round(list * 0.95)));
    setCustomer("");
    setReason("");
  };

  const closeDialog = () => setTarget(null);

  const listPrice = target ? (target.product.prices[target.code] ?? 0) : 0;
  const requested = Number(requestedPrice.replace(",", ".")) || 0;
  const discountPct = listPrice > 0 && requested > 0 ? ((listPrice - requested) / listPrice) * 100 : 0;

  return (
    <AppLayout
      title="Ürün & Fiyatlar"
      subtitle={
        isAdmin
          ? "Maliyet, 12 fiyat kodu ve anlık kâr marjı."
          : "Fiyat kodunu seçin, yanındaki butonla indirim talebi oluşturun."
      }
      actions={
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="w-56 pl-8"
            placeholder="Ürün / kod ara"
            data-testid="product-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      }
    >
      <Card className="p-4" data-testid="price-code-selector">
        <p className="overline">Fiyat Kodu Seçimi</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {PRICE_CODES.map((c) => (
            <button
              key={c.code}
              type="button"
              data-testid={`price-code-tab-${c.code}`}
              onClick={() => setActiveCode(c.code)}
              className={`rounded-md border px-3 py-1.5 font-mono text-xs font-semibold transition-colors duration-150 ${
                activeCode === c.code
                  ? "border-sky-600 bg-sky-50 text-sky-800"
                  : "border-border bg-card text-muted-foreground hover:bg-muted"
              }`}
            >
              {c.badge}
            </button>
          ))}
        </div>
      </Card>

      <Card className="mt-6 p-0 overflow-hidden" data-testid="products-card">
        {rows.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-muted-foreground" data-testid="products-empty">
            {isError ? "Ürünler şu anda yüklenemedi." : "Kayıtlı ürün bulunamadı."}
          </p>
        ) : (
          <Table data-testid="products-table">
            <TableHeader>
              <TableRow>
                <TableHead className="w-[120px]">Ürün Kodu</TableHead>
                <TableHead>Ürün Adı</TableHead>
                <TableHead className="hidden md:table-cell">Kategori</TableHead>
                {isAdmin && <TableHead className="text-right">Maliyet</TableHead>}
                <TableHead className="text-right">
                  Liste Fiyatı ({PRICE_CODES.find((c) => c.code === activeCode)?.label})
                </TableHead>
                {isAdmin && <TableHead className="text-right">Kâr Marjı</TableHead>}
                <TableHead className="text-right">İşlem</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((p) => {
                const price = p.prices[activeCode] ?? 0;
                const margin = p.margins ? p.margins[activeCode] : null;
                return (
                  <TableRow key={p.id} className="hover:bg-muted/60" data-testid={`product-row-${p.sku}`}>
                    <TableCell className="font-mono text-xs font-semibold">{p.sku}</TableCell>
                    <TableCell className="font-medium">{p.name}</TableCell>
                    <TableCell className="hidden md:table-cell text-sm text-muted-foreground">
                      {p.category}
                    </TableCell>
                    {isAdmin && (
                      <TableCell className="text-right font-mono text-sm" data-testid={`product-cost-${p.sku}`}>
                        {tl(p.cost)}
                      </TableCell>
                    )}
                    <TableCell className="text-right font-mono text-sm font-semibold" data-testid={`product-price-${p.sku}`}>
                      {tl(price)}
                    </TableCell>
                    {isAdmin && (
                      <TableCell className="text-right">
                        <span
                          data-testid={`product-margin-badge-${p.sku}`}
                          className={`inline-block rounded-md border px-2 py-0.5 font-mono text-xs font-bold ${marginTone(margin)}`}
                        >
                          {pct(margin)}
                        </span>
                      </TableCell>
                    )}
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={price <= 0}
                        data-testid={`discount-request-trigger-${p.sku}`}
                        onClick={() => openDialog(p, activeCode)}
                      >
                        <TicketPercent className="size-4" />
                        İndirim Talep Et
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>

      <Dialog open={target !== null} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent className="sm:max-w-[460px]" data-testid="discount-request-dialog">
          <DialogHeader>
            <DialogTitle>İndirim Talebi Oluştur</DialogTitle>
            <DialogDescription>
              {target?.product.name} · {target?.product.sku} ·{" "}
              {PRICE_CODES.find((c) => c.code === target?.code)?.label}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="rounded-md border border-border bg-muted/50 px-4 py-3">
              <p className="overline">Mevcut Liste Fiyatı</p>
              <p className="mt-1 font-mono text-2xl font-bold" data-testid="dialog-list-price">
                {tl(listPrice)}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="requested">Talep Edilen Fiyat (₺)</Label>
              <Input
                id="requested"
                inputMode="decimal"
                data-testid="discount-target-price-input"
                value={requestedPrice}
                onChange={(e) => setRequestedPrice(e.target.value)}
              />
              <p className="text-xs text-muted-foreground" data-testid="dialog-discount-pct">
                İndirim oranı: <span className="font-mono font-semibold">{discountPct.toFixed(1)}%</span>
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="customer">Müşteri Adı</Label>
              <Input
                id="customer"
                placeholder="Örn. Yılmaz Makina Ltd."
                data-testid="discount-customer-input"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="reason">Gerekçe</Label>
              <Textarea
                id="reason"
                rows={3}
                placeholder="Örn. rakip teklifi daha düşük, 3 adet alım sözü var."
                data-testid="discount-reason-textarea"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={closeDialog} data-testid="discount-cancel-btn">
              Vazgeç
            </Button>
            <Button
              disabled={createRequest.isPending || requested <= 0}
              data-testid="discount-submit-btn"
              onClick={() =>
                target &&
                createRequest.mutate({
                  product_id: target.product.id,
                  price_code: target.code,
                  requested_price: requested,
                  customer_name: customer,
                  reason,
                })
              }
            >
              {createRequest.isPending ? "Gönderiliyor…" : "Talebi Gönder"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
