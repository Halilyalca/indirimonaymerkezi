import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Package, Search, Trash2, TicketPercent } from "lucide-react";
import { toast } from "sonner";
import { apiDelete, apiErrorMessage, apiGet, apiPost } from "@/lib/api";
import { useMe } from "@/lib/session";
import AppLayout from "@/components/AppLayout";
import type { DiscountRequest, Product } from "@/lib/types";
import {
  DEPARTMENT_LABELS,
  DEPARTMENT_OPTIONS,
  PRICE_CODES,
  adet,
  isBelowCost,
  marginTone,
  pct,
  stockTone,
  tl,
  totalStock,
} from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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

const ALL_DEPARTMENTS = "__tumu__";

// Ürünün kategori metnini (Excel'den serbest metin) departman etiketiyle karşılaştırır
const categoryMatchesDepartment = (category: string, departmentLabel: string): boolean =>
  category.trim().toLocaleLowerCase("tr") === departmentLabel.trim().toLocaleLowerCase("tr");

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
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [deleteAllText, setDeleteAllText] = useState("");
  const [stockDetail, setStockDetail] = useState<Product | null>(null);
  // Departman filtresi: personel varsayılan olarak kendi departmanını görür, ama
  // başka bir bölüme destek olmak isterse değiştirebilir. Admin varsayılan "Tümü".
  const [deptFilter, setDeptFilter] = useState<string>(ALL_DEPARTMENTS);
  const [deptFilterReady, setDeptFilterReady] = useState(false);

  useEffect(() => {
    if (!deptFilterReady && me) {
      if (!isAdmin && me.department) setDeptFilter(me.department);
      setDeptFilterReady(true);
    }
  }, [me, isAdmin, deptFilterReady]);

  const effectiveDeptLabel =
    deptFilter === ALL_DEPARTMENTS
      ? null
      : DEPARTMENT_LABELS[deptFilter as keyof typeof DEPARTMENT_LABELS];

  const { data: products, isError } = useQuery<Product[]>({
    queryKey: ["products"],
    queryFn: () => apiGet<Product[]>("/products"),
    enabled: Boolean(me),
  });

  const rows = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("tr");
    return (products ?? []).filter((p) => {
      const matchesSearch =
        !q ||
        p.name.toLocaleLowerCase("tr").includes(q) ||
        p.sku.toLocaleLowerCase("tr").includes(q) ||
        p.category.toLocaleLowerCase("tr").includes(q);
      const matchesDept = !effectiveDeptLabel || categoryMatchesDepartment(p.category, effectiveDeptLabel);
      return matchesSearch && matchesDept;
    });
  }, [products, search, effectiveDeptLabel]);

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

  const deleteProduct = useMutation({
    mutationFn: (id: string) => apiDelete<{ ok: boolean }>(`/products/${id}`),
    onSuccess: (_data, id) => {
      qc.setQueryData<Product[]>(["products"], (old) => (old ?? []).filter((p) => p.id !== id));
      qc.invalidateQueries({ queryKey: ["stats"] });
      toast.success("Ürün silindi");
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Ürün silinemedi")),
  });

  const deleteAllProducts = useMutation({
    mutationFn: () => apiDelete<{ ok: boolean; deleted: number }>("/products/all"),
    onSuccess: (res) => {
      qc.setQueryData<Product[]>(["products"], []);
      qc.invalidateQueries({ queryKey: ["stats"] });
      toast.success(`${res.deleted} ürün silindi`);
      setConfirmDeleteAll(false);
      setDeleteAllText("");
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Ürünler silinemedi")),
  });

  const openDialog = (product: Product, code: string) => {
    setTarget({ product, code });
    const list = product.list_prices[code] ?? 0;
    setRequestedPrice(String(Math.round(list * 0.95)));
    setCustomer("");
    setReason("");
  };

  const closeDialog = () => setTarget(null);

  const listPrice = target ? (target.product.list_prices[target.code] ?? 0) : 0;
  const barcodePrice = target ? (target.product.prices[target.code] ?? 0) : 0;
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
        <div className="flex flex-wrap items-center gap-2">
          <Select value={deptFilter} onValueChange={setDeptFilter}>
            <SelectTrigger className="w-40 sm:w-48" data-testid="department-filter-select">
              <SelectValue placeholder="Departman" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_DEPARTMENTS}>Tüm Departmanlar</SelectItem>
              {DEPARTMENT_OPTIONS.map((d) => (
                <SelectItem key={d.value} value={d.value}>
                  {d.label}
                  {!isAdmin && me?.department === d.value ? " (sizin)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {!isAdmin && me?.department && deptFilter !== me.department && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="reset-to-own-department-btn"
              onClick={() => setDeptFilter(me.department!)}
            >
              Kendi Departmanım
            </Button>
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="w-36 sm:w-56 pl-8"
              placeholder="Ürün / kod ara"
              data-testid="product-search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {isAdmin && (products?.length ?? 0) > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="text-red-600 hover:text-red-700"
              data-testid="delete-all-products-btn"
              onClick={() => setConfirmDeleteAll(true)}
            >
              <Trash2 className="size-4" />
              <span className="hidden sm:inline">Tüm Ürünleri Sil</span>
            </Button>
          )}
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
            {isError
              ? "Ürünler şu anda yüklenemedi."
              : effectiveDeptLabel
                ? `"${effectiveDeptLabel}" departmanında ürün bulunamadı. Ürünlerin kategori bilgisinin bu isimle birebir eşleştiğinden emin olun.`
                : "Kayıtlı ürün bulunamadı."}
          </p>
        ) : (
          <>
            {/* Telefon: kart listesi (yan kaydırma gerektirmez) */}
            <div className="divide-y divide-border md:hidden" data-testid="products-mobile-list">
              {rows.map((p) => {
                const price = p.list_prices[activeCode] ?? 0;
                const barcode = p.prices[activeCode] ?? 0;
                const margin = p.margins ? p.margins[activeCode] : null;
                return (
                  <div key={p.id} className="p-4" data-testid={`product-card-${p.sku}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] font-semibold text-muted-foreground">{p.sku}</p>
                        <p className="font-heading text-sm font-bold leading-snug">{p.name}</p>
                        <button
                          type="button"
                          className={`mt-1 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-semibold ${stockTone(totalStock(p.stock))}`}
                          data-testid={`product-stock-mobile-${p.sku}`}
                          onClick={() => setStockDetail(p)}
                        >
                          <Package className="size-3" />
                          {adet(totalStock(p.stock))} adet
                        </button>
                      </div>
                      <div className="shrink-0 text-right">
                        {barcode > price && (
                          <p className="font-mono text-[11px] text-muted-foreground line-through">
                            {tl(barcode)}
                          </p>
                        )}
                        <p className="font-mono text-base font-bold" data-testid={`product-price-mobile-${p.sku}`}>
                          {tl(price)}
                        </p>
                        {isAdmin && (
                          <span
                            className={`mt-1 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold ${marginTone(margin)}`}
                          >
                            {isBelowCost(margin) && <AlertTriangle className="size-3" />}
                            {pct(margin)}
                          </span>
                        )}
                      </div>
                    </div>
                    {isAdmin && (
                      <p className="mt-1 text-xs text-muted-foreground">Maliyet: {tl(p.cost)}</p>
                    )}
                    <div className="mt-3 flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1"
                        disabled={price <= 0}
                        data-testid={`discount-request-trigger-mobile-${p.sku}`}
                        onClick={() => openDialog(p, activeCode)}
                      >
                        <TicketPercent className="size-4" />
                        İndirim Talep Et
                      </Button>
                      {isAdmin && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-red-600 hover:text-red-700"
                          aria-label="Ürünü sil"
                          disabled={deleteProduct.isPending}
                          data-testid={`delete-product-mobile-${p.sku}`}
                          onClick={() => {
                            if (window.confirm(`"${p.name}" ürününü silmek istediğinize emin misiniz?`)) {
                              deleteProduct.mutate(p.id);
                            }
                          }}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Tablet & masaüstü: tablo */}
            <div className="hidden md:block">
              <Table data-testid="products-table">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[120px]">Ürün Kodu</TableHead>
                    <TableHead>Ürün Adı</TableHead>
                    <TableHead className="text-right">Satılabilir Stok</TableHead>
                    <TableHead className="hidden lg:table-cell">Kategori</TableHead>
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
                    const price = p.list_prices[activeCode] ?? 0;
                    const barcode = p.prices[activeCode] ?? 0;
                    const margin = p.margins ? p.margins[activeCode] : null;
                    return (
                      <TableRow key={p.id} className="hover:bg-muted/60" data-testid={`product-row-${p.sku}`}>
                        <TableCell className="font-mono text-xs font-semibold">{p.sku}</TableCell>
                        <TableCell className="font-medium">{p.name}</TableCell>
                        <TableCell className="text-right">
                          <button
                            type="button"
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-semibold ${stockTone(totalStock(p.stock))}`}
                            data-testid={`product-stock-${p.sku}`}
                            onClick={() => setStockDetail(p)}
                          >
                            <Package className="size-3" />
                            {adet(totalStock(p.stock))}
                          </button>
                        </TableCell>
                        <TableCell className="hidden lg:table-cell text-sm text-muted-foreground">
                          {p.category}
                        </TableCell>
                        {isAdmin && (
                          <TableCell className="text-right font-mono text-sm" data-testid={`product-cost-${p.sku}`}>
                            {tl(p.cost)}
                          </TableCell>
                        )}
                        <TableCell className="text-right font-mono text-sm font-semibold" data-testid={`product-price-${p.sku}`}>
                          {barcode > price && (
                            <span className="mr-1.5 text-[11px] font-normal text-muted-foreground line-through">
                              {tl(barcode)}
                            </span>
                          )}
                          {tl(price)}
                        </TableCell>
                        {isAdmin && (
                          <TableCell className="text-right">
                            <span
                              data-testid={`product-margin-badge-${p.sku}`}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-bold ${marginTone(margin)}`}
                            >
                              {isBelowCost(margin) && <AlertTriangle className="size-3" />}
                              {pct(margin)}
                            </span>
                          </TableCell>
                        )}
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2">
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
                            {isAdmin && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-red-600 hover:text-red-700"
                                aria-label="Ürünü sil"
                                disabled={deleteProduct.isPending}
                                data-testid={`delete-product-${p.sku}`}
                                onClick={() => {
                                  if (window.confirm(`"${p.name}" ürününü silmek istediğinize emin misiniz?`)) {
                                    deleteProduct.mutate(p.id);
                                  }
                                }}
                              >
                                <Trash2 className="size-4" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </>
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
              {barcodePrice > listPrice && (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Barkod fiyatı: <span className="line-through">{tl(barcodePrice)}</span> — standart
                  iskonto uygulandı
                </p>
              )}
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

      <Dialog open={confirmDeleteAll} onOpenChange={(open) => !open && setConfirmDeleteAll(false)}>
        <DialogContent className="sm:max-w-[420px]" data-testid="delete-all-confirm-dialog">
          <DialogHeader>
            <DialogTitle>Tüm Ürünleri Sil</DialogTitle>
            <DialogDescription>
              Kataloğdaki <strong>{products?.length ?? 0} ürünün tamamı</strong> kalıcı olarak
              silinecek. Bu işlem geri alınamaz.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="delete-all-confirm-input">
              Onaylamak için <span className="font-mono font-bold">SİL</span> yazın
            </Label>
            <Input
              id="delete-all-confirm-input"
              data-testid="delete-all-confirm-input"
              value={deleteAllText}
              onChange={(e) => setDeleteAllText(e.target.value)}
              placeholder="SİL"
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setConfirmDeleteAll(false);
                setDeleteAllText("");
              }}
              data-testid="delete-all-cancel-btn"
            >
              Vazgeç
            </Button>
            <Button
              variant="destructive"
              disabled={deleteAllText.trim().toLocaleUpperCase("tr") !== "SİL" || deleteAllProducts.isPending}
              data-testid="delete-all-confirm-btn"
              onClick={() => deleteAllProducts.mutate()}
            >
              {deleteAllProducts.isPending ? "Siliniyor…" : "Tümünü Kalıcı Olarak Sil"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={stockDetail !== null} onOpenChange={(open) => !open && setStockDetail(null)}>
        <DialogContent className="sm:max-w-[380px]" data-testid="stock-detail-dialog">
          <DialogHeader>
            <DialogTitle>Şube Bazlı Satılabilir Stok</DialogTitle>
            <DialogDescription>
              {stockDetail?.name} · {stockDetail?.sku}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[50vh] overflow-y-auto rounded-md border border-border">
            {stockDetail && Object.keys(stockDetail.stock).length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">
                Bu ürün için henüz stok verisi yüklenmemiş.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-left">
                    <th className="px-3 py-2 font-medium text-muted-foreground">Şube No</th>
                    <th className="px-3 py-2 text-right font-medium text-muted-foreground">Stok</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(stockDetail?.stock ?? {})
                    .sort((a, b) => a[0].localeCompare(b[0], "tr", { numeric: true }))
                    .map(([branch, qty]) => (
                      <tr key={branch} className="border-b border-border last:border-0">
                        <td className="px-3 py-2 font-mono">{branch}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold">{adet(qty)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="flex items-center justify-between rounded-md bg-muted/50 px-3 py-2 text-sm">
            <span className="font-medium">Toplam</span>
            <span className="font-mono font-bold" data-testid="stock-detail-total">
              {adet(totalStock(stockDetail?.stock))}
            </span>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStockDetail(null)} data-testid="stock-detail-close-btn">
              Kapat
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
