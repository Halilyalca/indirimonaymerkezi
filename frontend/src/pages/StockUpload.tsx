import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, PackageSearch, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { apiErrorMessage, apiUpload } from "@/lib/api";
import { useMe } from "@/lib/session";
import AppLayout from "@/components/AppLayout";
import type { UploadResult } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const HEADERS = ["Grup adı", "Marka", "Stok Kodu", "Stok Adı", "Şube", "Satılabilir Stok"];

export default function StockUpload() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<UploadResult | null>(null);

  const upload = useMutation({
    mutationFn: (file: File) => apiUpload<UploadResult>("/products/stock-upload", file),
    onSuccess: (res) => {
      setResult(res);
      qc.invalidateQueries({ queryKey: ["products"] });
      toast.success(`${res.updated} ürün güncellendi, ${res.skipped} satır eşleşmedi`);
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Dosya yüklenemedi")),
  });

  const isAdmin = me?.role === "admin";

  return (
    <AppLayout
      title="Stok Yükleme"
      subtitle="Şube bazlı satılabilir stok, kategori (Grup Adı) ve marka bilgisini mevcut ürünlerle eşleştirip günceller."
    >
      {!isAdmin ? (
        <Card className="p-10 text-center text-sm text-muted-foreground" data-testid="stock-upload-forbidden">
          Bu sayfa yalnızca yöneticiler için erişilebilir.
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
          <Card className="p-6" data-testid="stock-upload-card">
            <p className="overline">Dosya Yükle</p>
            <div className="mt-4 rounded-lg border-2 border-dashed border-border bg-muted/40 px-6 py-12 text-center">
              <PackageSearch className="mx-auto size-9 text-muted-foreground" />
              <p className="mt-3 text-sm font-medium">
                {fileName || ".xlsx, .xls veya .csv dosyanızı seçin"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                İlk satır başlık satırı olmalı; Stok Kodu veya Stok Adı zorunludur.
              </p>
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.xlsm,.xls,.csv"
                className="hidden"
                data-testid="stock-upload-file-input"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setFileName(file.name);
                    setResult(null);
                  }
                }}
              />
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Button
                  variant="outline"
                  data-testid="stock-choose-file-btn"
                  onClick={() => inputRef.current?.click()}
                >
                  Dosya Seç
                </Button>
                <Button
                  disabled={upload.isPending}
                  data-testid="stock-upload-submit-btn"
                  onClick={() => {
                    const file = inputRef.current?.files?.[0];
                    if (!file) {
                      toast.error("Önce bir dosya seçin");
                      return;
                    }
                    upload.mutate(file);
                  }}
                >
                  <UploadCloud className="size-4" />
                  {upload.isPending ? "Yükleniyor…" : "Yükle ve İşle"}
                </Button>
              </div>
            </div>

            {result && (
              <div className="mt-6 rise-in" data-testid="stock-upload-result">
                <p className="overline">Sonuç</p>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  {[
                    { label: "Güncellenen", value: result.updated, key: "updated" },
                    { label: "Eşleşmeyen", value: result.skipped, key: "skipped" },
                  ].map((s) => (
                    <div key={s.key} className="rounded-md border border-border bg-muted/50 px-4 py-3" data-testid={`stock-upload-stat-${s.key}`}>
                      <p className="overline">{s.label}</p>
                      <p className="mt-1 font-mono text-2xl font-bold">{s.value}</p>
                    </div>
                  ))}
                </div>
                {result.errors.length > 0 && (
                  <ul className="mt-4 space-y-1 rounded-md bg-rose-50 px-4 py-3 text-xs text-rose-800" data-testid="stock-upload-errors">
                    {result.errors.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Card>

          <Card className="p-6" data-testid="stock-template-card">
            <p className="overline">Şablon</p>
            <p className="mt-3 text-sm text-muted-foreground">
              Boş Excel şablonunu indirip doldurun. Sütun başlıkları aşağıdaki gibi ve bu
              sırada olmalıdır.
            </p>
            <a
              href="/api/products/stock-template/download"
              download
              data-testid="stock-template-download-btn"
              className="mt-4 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity duration-150 hover:opacity-90"
            >
              <Download className="size-4" />
              Şablonu İndir (.xlsx)
            </a>
            <div className="mt-6 space-y-1.5">
              {HEADERS.map((h) => (
                <div key={h} className="flex items-center gap-2 font-mono text-xs">
                  <span className="rounded bg-slate-900 px-2 py-0.5 text-white">{h}</span>
                </div>
              ))}
            </div>
            <div className="mt-6 space-y-2 rounded-md border border-border bg-muted/50 p-4 text-xs leading-relaxed text-muted-foreground">
              <p>
                <strong className="text-foreground">Nasıl çalışır:</strong> her satır, Stok
                Kodu'na göre (bulunamazsa Stok Adı'na göre) mevcut bir ürünle eşleştirilir.
              </p>
              <p>
                Aynı ürün için farklı şubeleri ayrı satırlar halinde ekleyebilirsiniz — her
                satır kendi şubesinin stok sayısını günceller, diğer şubeleri silmez.
              </p>
              <p>Grup Adı sütunu ürünün kategorisini, Marka sütunu markasını günceller.</p>
              <p className="font-semibold text-foreground">
                Bu yükleme fiyat ve maliyet bilgilerine dokunmaz — sadece stok/kategori/marka
                günceller.
              </p>
              <p>
                Eşleşen ürün bulunamayan satırlar atlanır; yeni ürün oluşturulmaz (yeni ürün
                eklemek için Excel Yükleme sayfasını kullanın).
              </p>
            </div>
          </Card>
        </div>
      )}
    </AppLayout>
  );
}
