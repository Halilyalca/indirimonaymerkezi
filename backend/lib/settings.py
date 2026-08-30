"""Uygulama genel ayarları — fiyat kodu bazlı standart iskonto oranları.

İki katman var:
- discounts: genel/varsayılan oranlar (tüm ürünlere uygulanır)
- category_overrides: belirli bir ürün kategorisi (örn. "Spor Outdoor") için,
  sadece o kategoride farklı olan kodların oranlarını üzerine yazar. Override'da
  olmayan kodlarda genel orana geri düşülür.
"""

from lib.db import db
from lib.pricing import CODE_KEYS

PRICE_DISCOUNTS_ID = "price_discounts"

PriceDiscountSettings = dict  # {"discounts": {...}, "category_overrides": {...}}


async def get_price_discount_settings() -> PriceDiscountSettings:
    doc = await db.settings.find_one({"id": PRICE_DISCOUNTS_ID}) or {}
    discounts = {k: float((doc.get("discounts") or {}).get(k) or 0) for k in CODE_KEYS}
    overrides_raw = doc.get("category_overrides") or {}
    overrides = {
        str(cat): {k: float(v) for k, v in (codes or {}).items() if k in CODE_KEYS and float(v) > 0}
        for cat, codes in overrides_raw.items()
        if str(cat).strip()
    }
    overrides = {cat: codes for cat, codes in overrides.items() if codes}
    return {"discounts": discounts, "category_overrides": overrides}


async def set_price_discount_settings(
    discounts: dict[str, float], category_overrides: dict[str, dict[str, float]]
) -> PriceDiscountSettings:
    clean_discounts = {
        k: max(0.0, min(100.0, float(v))) for k, v in (discounts or {}).items() if k in CODE_KEYS
    }
    clean_overrides: dict[str, dict[str, float]] = {}
    for cat, codes in (category_overrides or {}).items():
        cat = str(cat).strip()
        if not cat:
            continue
        clean_codes = {
            k: max(0.0, min(100.0, float(v)))
            for k, v in (codes or {}).items()
            if k in CODE_KEYS and float(v) > 0
        }
        if clean_codes:
            clean_overrides[cat] = clean_codes
    await db.settings.update_one(
        {"id": PRICE_DISCOUNTS_ID},
        {
            "$set": {
                "id": PRICE_DISCOUNTS_ID,
                "discounts": clean_discounts,
                "category_overrides": clean_overrides,
            }
        },
        upsert=True,
    )
    return await get_price_discount_settings()


def resolve_discount(category: str, code: str, settings: PriceDiscountSettings) -> float:
    """Bir ürünün kategorisine göre uygulanacak iskonto yüzdesini bulur —
    o kategori için override tanımlıysa ve bu kod override'da varsa onu, yoksa
    genel orana geri düşer."""
    cat_key = (category or "").strip().lower()
    for cat, codes in (settings.get("category_overrides") or {}).items():
        if cat.strip().lower() == cat_key and code in codes:
            return codes[code]
    return (settings.get("discounts") or {}).get(code, 0.0)
