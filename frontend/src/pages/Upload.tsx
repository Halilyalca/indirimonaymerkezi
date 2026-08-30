import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, FileSpreadsheet, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { apiErrorMessage, apiUpload } from "@/lib/api";
import { useMe } from "@/lib/session";
import AppLayout from "@/components/AppLayout";
import type { UploadResult } from "@/lib/types";
import { PRICE_CODES } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function Upload() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<UploadResult | null>(null);

  const upload = useMutation({
    mutationFn: (file: File) => apiUpload<UploadResult>("/products/upload", file),
    onSuccess: (res) => {
      setResult(res);
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      toast.success(`${res.inserted} yeni, ${res.updated} güncellenen ürün`);
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Dosya yüklenemedi")),
  });

  const isAdmin = me?.role === "admin";

  return (
    <AppLayout
      title="Excel Yükleme"
      subtitle="Maliyet ve 12 fiyat kodunu tek dosyayla toplu güncelleyin."
    >
      {!isAdmin ? (
        <Card className="p-10 text-center text-sm text-muted-foreground" data-testid="upload-forbidden">
          Bu sayfa yalnızca yöneticiler için erişilebilir.
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
          <Card className="p-6" data-testid="upload-card">
            <p className="overline">Dosya Yükle</p>
            <div className="mt-4 rounded-lg border-2 border-dashed border-border bg-muted/40 px-6 py-12 text-center">
              <FileSpreadsheet className="mx-auto size-9 text-muted-foreground" />
              <p className="mt-3 text-sm font-medium">
                {fileName || ".xlsx veya .csv dosyanızı seçin"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                İlk satır başlık satırı olmalı; ürün kodu zorunludur. (.xlsx, .xls, .csv)
              </p>
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.xlsm,.xls,.csv"
                className="hidden"
                data-testid="excel-upload-file-input"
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
                  data-testid="excel-choose-file-btn"
                  onClick={() => inputRef.current?.click()}
                >
                  Dosya Seç
                </Button>
                <Button
                  disabled={upload.isPending}
                  data-testid="excel-upload-submit-btn"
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
              <div className="mt-6 rise-in" data-testid="upload-result">
                <p className="overline">Sonuç</p>
                <div className="mt-3 grid grid-cols-3 gap-3">
                  {[
                    { label: "Eklenen", value: result.inserted, key: "inserted" },
                    { label: "Güncellenen", value: result.updated, key: "updated" },
                    { label: "Atlanan", value: result.skipped, key: "skipped" },
                  ].map((s) => (
                    <div key={s.key} className="rounded-md border border-border bg-muted/50 px-4 py-3" data-testid={`upload-stat-${s.key}`}>
                      <p className="overline">{s.label}</p>
                      <p className="mt-1 font-mono text-2xl font-bold">{s.value}</p>
                    </div>
                  ))}
                </div>
                {result.errors.length > 0 && (
                  <ul className="mt-4 space-y-1 rounded-md bg-rose-50 px-4 py-3 text-xs text-rose-800" data-testid="upload-errors">
                    {result.errors.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Card>

          <Card className="p-6" data-testid="template-card">
            <p className="overline">Şablon</p>
            <p className="mt-3 text-sm text-muted-foreground">
              Boş Excel şablonunu indirip doldurun. Sütun başlıkları aşağıdaki gibi olmalıdır.
            </p>
            <a
              href="/api/products/template/download"
              download
              data-testid="excel-template-download-btn"
              className="mt-4 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-opacity duration-150 hover:opacity-90"
            >
              <Download className="size-4" />
              Şablonu İndir (.xlsx)
            </a>
            <div className="mt-6 space-y-1.5">
              {[
                { key: "Stok Kodu", hint: "zorunlu" },
                { key: "Stok Adı", hint: "zorunlu" },
                { key: "KDV Dahil maliyet", hint: "marj hesaplamasında kullanılır" },
                { key: "Maliyet ALIŞ-CİRO Kdv Hariç", hint: "opsiyonel / referans" },
              ].map((h) => (
                <div key={h.key} className="flex items-center gap-2 font-mono text-xs">
                  <span className="rounded bg-slate-900 px-2 py-0.5 text-white">{h.key}</span>
                  <span className="text-muted-foreground">{h.hint}</span>
                </div>
              ))}
              <p className="pt-2 text-xs text-muted-foreground">
                Ayrıca 12 satış fiyat kodu sütunu (Stok Kodu/Adı'ndan sonra bu sırayla):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {PRICE_CODES.map((c) => (
                  <span key={c.code} className="rounded border border-border bg-muted px-2 py-0.5 font-mono text-[11px]">
                    {c.badge}
                  </span>
                ))}
              </div>
            </div>
          </Card>
        </div>
      )}
    </AppLayout>
  );
}
