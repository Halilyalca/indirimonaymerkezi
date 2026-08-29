"""Fiyat kodları — tek kaynak. Frontend'deki PRICE_CODES ile senkron tutulur."""

PRICE_CODES: list[dict[str, str]] = [
    {"code": "pesin", "label": "Peşin", "badge": "Peşin"},
    {"code": "kredi_karti", "label": "Kredi Kartı", "badge": "KK"},
    {"code": "taksit", "label": "Taksit", "badge": "Taksit"},
    {"code": "uc_arti_uc", "label": "3+3", "badge": "3+3"},
    {"code": "bes_tp", "label": "5 TP", "badge": "5TP"},
    {"code": "on_tp", "label": "10 TP", "badge": "10TP"},
    {"code": "onbes_tp", "label": "15 TP", "badge": "15TP"},
    {"code": "yirmi_tp", "label": "20 TP", "badge": "20TP"},
    {"code": "on_tk", "label": "10 TK", "badge": "10TK"},
    {"code": "onbes_tk", "label": "15 TK", "badge": "15TK"},
    {"code": "yirmi_tk", "label": "20 TK", "badge": "20TK"},
    {"code": "alti_arti_on", "label": "6+10", "badge": "6+10"},
]

CODE_KEYS = [c["code"] for c in PRICE_CODES]
LABEL_BY_CODE = {c["code"]: c["label"] for c in PRICE_CODES}

# Excel/CSV başlık eşlemesi (küçük harf, boşluk/nokta temizlenmiş)
HEADER_ALIASES: dict[str, str] = {
    "urun_kodu": "sku",
    "ürün_kodu": "sku",
    "sku": "sku",
    "kod": "sku",
    "urun_adi": "name",
    "ürün_adı": "name",
    "urun_ad": "name",
    "ad": "name",
    "name": "name",
    "kategori": "category",
    "category": "category",
    "maliyet": "cost",
    "cost": "cost",
    "pesin": "pesin",
    "peşin": "pesin",
    "kredi_karti": "kredi_karti",
    "kredi_kartı": "kredi_karti",
    "kk": "kredi_karti",
    "taksit": "taksit",
    "3+3": "uc_arti_uc",
    "uc_arti_uc": "uc_arti_uc",
    "5tp": "bes_tp",
    "10tp": "on_tp",
    "15tp": "onbes_tp",
    "20tp": "yirmi_tp",
    "10tk": "on_tk",
    "15tk": "onbes_tk",
    "20tk": "yirmi_tk",
    "6+10": "alti_arti_on",
    "alti_arti_on": "alti_arti_on",
}


def norm_header(raw: object) -> str:
    s = str(raw or "").strip().lower()
    s = s.replace(" ", "_").replace("-", "_").replace(".", "")
    return HEADER_ALIASES.get(s, s)


def margin_pct(cost: float, price: float) -> float:
    if not price:
        return 0.0
    return round(((price - cost) / price) * 100, 2)
