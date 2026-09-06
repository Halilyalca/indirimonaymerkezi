"""Fiyat kodları — tek kaynak. Frontend'deki PRICE_CODES ile senkron tutulur.

Kodlar ve sıra, Halil'in ERP'sinden gelen gerçek Excel sütun başlıklarıyla birebir
eşleşecek şekilde tanımlanmıştır (bkz. HEADER_ALIASES ve routers/products.py'deki
TEMPLATE_HEADERS)."""

PRICE_CODES: list[dict[str, str]] = [
    {"code": "ps", "label": "PS", "badge": "PS"},
    {"code": "kk_taksit", "label": "KK Taksit", "badge": "KK Taksit"},
    {"code": "uc_arti_uc", "label": "3+3 Taksit", "badge": "3+3"},
    {"code": "bes_tp1", "label": "5 TP1", "badge": "5TP1"},
    {"code": "on_tp1", "label": "10 TP1", "badge": "10TP1"},
    {"code": "on_taksit", "label": "10 Taksit", "badge": "10Tk"},
    {"code": "onbes_tp1", "label": "15 TP1", "badge": "15TP1"},
    {"code": "onbes_taksit", "label": "15 Taksit", "badge": "15Tk"},
    {"code": "yirmi_tp2", "label": "20 TP2", "badge": "20TP2"},
    {"code": "yirmi_tk", "label": "20 TK", "badge": "20TK"},
    {"code": "alti_arti_on", "label": "6+10", "badge": "6+10"},
    {"code": "pesin", "label": "Peşin Yeni", "badge": "Peşin Yeni"},
]

CODE_KEYS = [c["code"] for c in PRICE_CODES]
LABEL_BY_CODE = {c["code"]: c["label"] for c in PRICE_CODES}

# Excel/CSV başlık eşlemesi — Halil'in ERP export başlıklarıyla birebir (norm_header
# uygulandıktan sonraki hali). Eski/basit başlıklar da geriye dönük uyumluluk için tutulur.
HEADER_ALIASES: dict[str, str] = {
    # kimlik alanları
    "stok_kodu": "sku",
    "urun_kodu": "sku",
    "ürün_kodu": "sku",
    "sku": "sku",
    "kod": "sku",
    "stok_adı": "name",
    "urun_adi": "name",
    "ürün_adı": "name",
    "urun_ad": "name",
    "ad": "name",
    "name": "name",
    "kategori": "category",
    "category": "category",
    "grup_adı": "category",  # 2. (stok) Excel'inde kategori "Grup Adı" sütunundan gelir
    "marka": "brand",
    "şube": "branch_no",
    "satılabilir_stok": "stock_qty",
    # maliyet — iki ayrı sütun: KDV dahil (marj hesaplarında kullanılır) ve
    # alış/ciro KDV hariç (referans amaçlı, marja dahil edilmez)
    "kdv_dahil_maliyet": "cost",
    "maliyet": "cost",
    "cost": "cost",
    "maliyet_alış_ciro_kdv_hariç": "cost_ex_vat",
    # gerçek ERP satış fiyatı başlıkları (Halil'in gönderdiği sıra ile)
    "satış_ps_kdv_dahil": "ps",
    "satış_kk_taksit_kdv_dahil": "kk_taksit",
    "satış_3+3_taksit_kdv_dahil": "uc_arti_uc",
    "satış_5tp1_kdv_dahil": "bes_tp1",
    "satış_10tp1_kdv_dahil": "on_tp1",
    "satış_10_taksit_kdv_dahil": "on_taksit",
    "satış_15tp1_kdv_dahil": "onbes_tp1",
    "satış_15_taksit_kdv_dahil": "onbes_taksit",
    "satış_20tp2_kdv_dahil": "yirmi_tp2",
    "satış_20tk_kdv_dahil": "yirmi_tk",
    "satış_6+102027_kdv_dahil": "alti_arti_on",
    "satış_peşin_yeni_kdv_dahil": "pesin",
}


def _tr_lower(s: str) -> str:
    """Python'un str.lower() metodu 'İ' harfini yanlış (bileşik/iki karakterli)
    küçültür; Türkçe başlıkların doğru normalize edilmesi için önce İ/I harflerini
    elle çeviriyoruz."""
    return s.replace("İ", "i").replace("I", "ı").lower()


def norm_header(raw: object) -> str:
    s = str(raw or "").strip()
    s = _tr_lower(s)
    s = " ".join(s.split())  # tekrarlayan/çoklu boşlukları teke indir
    s = s.replace(" ", "_").replace("-", "_").replace(".", "")
    return HEADER_ALIASES.get(s, s)


def margin_pct(cost: float, price: float) -> float:
    """Kâr marjı — maliyet üzerinden (markup): (Satış - Maliyet) / Maliyet * 100.
    Not: 'satış fiyatı üzerinden marj' değil, 'maliyet üzerinden marj' yöntemidir."""
    if not cost:
        return 0.0
    return round(((price - cost) / cost) * 100, 2)


def apply_discount(price: float, pct: float) -> float:
    """Barkod fiyatından standart iskonto düşülmüş liste fiyatını hesaplar."""
    if not pct:
        return round(price, 2)
    return round(price * (1 - pct / 100), 2)
