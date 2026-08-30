import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Percent, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiErrorMessage, apiGet, apiPut } from "@/lib/api";
import { useMe } from "@/lib/session";
import AppLayout from "@/components/AppLayout";
import { PRICE_CODES } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface PriceDiscounts {
  discounts: Record<string, number>;
  category_overrides: Record<string, Record<string, number>>;
}

const GENERAL = "__genel__";

export default function DiscountSettings() {
  const { data: me } = useMe();
  const isAdmin = me?.role === "admin";
  const qc = useQueryClient();

  const [scope, setScope] = useState<string>(GENERAL);
  const [newCategory, setNewCategory] = useState("");
  // scope -> { code: "değer" }
  const [draft, setDraft] = useState<Record<string, Record<string, string>>>({});

  const { data, isError } = useQuery<PriceDiscounts>({
    queryKey: ["price-discounts"],
    queryFn: () => apiGet<PriceDiscounts>("/settings/price-discounts"),
    enabled: Boolean(isAdmin),
  });

  const { data: categories } = useQuery<string[]>({
    queryKey: ["product-categories"],
    queryFn: () => apiGet<string[]>("/products/categories"),
    enabled: Boolean(isAdmin),
  });

  useEffect(() => {
    if (!data) return;
    const next: Record<string, Record<string, string>> = {
      [GENERAL]: Object.fromEntries(PRICE_CODES.map((c) => [c.code, String(data.discounts[c.code] ?? 0)])),
    };
    for (const [cat, codes] of Object.entries(data.category_overrides)) {
      next[cat] = Object.fromEntries(
        PRICE_CODES.map((c) => [c.code, String(codes[c.code] ?? "")]),
      );
    }
    setDraft(next);
  }, [data]);

  const scopeCategories = Object.keys(draft).filter((k) => k !== GENERAL);
  const currentValues = draft[scope] ?? {};

  const setValue = (code: string, value: string) => {
    setDraft((prev) => ({ ...prev, [scope]: { ...(prev[scope] ?? {}), [code]: value } }));
  };

  const addCategory = () => {
    const name = newCategory.trim();
    if (!name) return;
    if (draft[name]) {
      toast.error("Bu kategori zaten ekli");
      return;
    }
    setDraft((prev) => ({
      ...prev,
      [name]: Object.fromEntries(PRICE_CODES.map((c) => [c.code, ""])),
    }));
    setScope(name);
    setNewCategory("");
  };

  const removeCurrentCategory = () => {
    if (scope === GENERAL) return;
    setDraft((prev) => {
      const next = { ...prev };
      delete next[scope];
      return next;
    });
    setScope(GENERAL);
  };

  const save = useMutation({
    mutationFn: () => {
      const toNum = (v: string | undefined) => {
        const n = Number(String(v ?? "").replace(",", "."));
        return Number.isFinite(n) ? n : 0;
      };
      const discounts: Record<string, number> = {};
      for (const c of PRICE_CODES) discounts[c.code] = toNum(draft[GENERAL]?.[c.code]);

      const category_overrides: Record<string, Record<string, number>> = {};
      for (const cat of scopeCategories) {
        const codes: Record<string, number> = {};
        for (const c of PRICE_CODES) {
          const raw = draft[cat]?.[c.code];
          if (raw !== undefined && raw.trim() !== "") codes[c.code] = toNum(raw);
        }
        category_overrides[cat] = codes;
      }
      return apiPut<PriceDiscounts>("/settings/price-discounts", { discounts, category_overrides });
    },
    onSuccess: (res) => {
      toast.success("İskonto oranları kaydedildi");
      qc.setQueryData(["price-discounts"], res);
    },
    onError: (err) => toast.error(apiErrorMessage(err, "Kaydedilemedi")),
  });

  return (
    <AppLayout
      title="İskonto Ayarları"
      subtitle="Fiyat kodu bazlı standart iskonto — barkod fiyatından bu oran düşülerek personele gösterilir."
    >
      {!isAdmin ? (
        <Card className="p-10 text-center text-sm text-muted-foreground" data-testid="discount-settings-forbidden">
          Bu sayfa yalnızca yöneticiler için erişilebilir.
        </Card>
      ) : (
        <Card className="p-6" data-testid="discount-settings-card">
          <p className="overline">Fiyat Kodu Bazlı Standart İskonto (%)</p>
          <p className="mt-2 text-sm text-muted-foreground">
            "Genel" sekmesi tüm ürünlere uygulanır. Belirli bir kategori için farklı
            oranlar tanımlamak isterseniz (örn. Spor Outdoor), aşağıdan yeni bir
            kategori ekleyin — o kategoride boş bıraktığınız kodlarda Genel'deki oran
            kullanılır.
          </p>

          <Tabs value={scope} onValueChange={setScope} className="mt-6">
            <TabsList className="flex-wrap">
              <TabsTrigger value={GENERAL} data-testid="scope-tab-general">
                Genel
              </TabsTrigger>
              {scopeCategories.map((cat) => (
                <TabsTrigger key={cat} value={cat} data-testid={`scope-tab-${cat}`}>
                  {cat}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          <div className="mt-4 flex flex-wrap items-end gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="new-category" className="text-xs">
                Kategoriye özel oran ekle
              </Label>
              <div className="flex gap-2">
                {categories && categories.length > 0 ? (
                  <Select value={newCategory} onValueChange={setNewCategory}>
                    <SelectTrigger id="new-category" className="w-56" data-testid="new-category-select">
                      <SelectValue placeholder="Kategori seçin" />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id="new-category"
                    className="w-56"
                    placeholder="Örn. Spor Outdoor"
                    data-testid="new-category-input"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                  />
                )}
                <Button type="button" variant="outline" onClick={addCategory} data-testid="add-category-btn">
                  <Plus className="size-4" />
                  Ekle
                </Button>
              </div>
            </div>
            {scope !== GENERAL && (
              <Button
                type="button"
                variant="outline"
                className="text-red-600 hover:text-red-700"
                onClick={removeCurrentCategory}
                data-testid="remove-category-btn"
              >
                <Trash2 className="size-4" />
                "{scope}" override'ını kaldır
              </Button>
            )}
          </div>

          {isError ? (
            <p className="mt-6 text-sm text-rose-700">Ayarlar yüklenemedi.</p>
          ) : (
            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="discount-inputs-grid">
              {PRICE_CODES.map((c) => (
                <div key={c.code} className="space-y-1.5">
                  <Label htmlFor={`discount-${c.code}`} className="font-mono text-xs">
                    {c.label}
                  </Label>
                  <div className="relative">
                    <Input
                      id={`discount-${c.code}`}
                      inputMode="decimal"
                      className="pr-7"
                      placeholder={scope === GENERAL ? "0" : "Genel oran kullanılır"}
                      data-testid={`discount-input-${c.code}`}
                      value={currentValues[c.code] ?? ""}
                      onChange={(e) => setValue(c.code, e.target.value)}
                    />
                    <Percent className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  </div>
                </div>
              ))}
            </div>
          )}
          <Button
            className="mt-6"
            disabled={save.isPending}
            data-testid="discount-settings-save-btn"
            onClick={() => save.mutate()}
          >
            <Save className="size-4" />
            {save.isPending ? "Kaydediliyor…" : "Kaydet"}
          </Button>
        </Card>
      )}
    </AppLayout>
  );
}
