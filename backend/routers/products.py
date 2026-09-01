import csv
import io
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from pymongo import UpdateOne

from lib.auth import admin_user, current_user
from lib.audit import log_action
from lib.db import db
from lib.pricing import CODE_KEYS, LABEL_BY_CODE, PRICE_CODES, norm_header, margin_pct, apply_discount, _tr_lower
from lib.settings import get_price_discount_settings, resolve_discount, set_price_discount_settings
from models.schemas import AuditLogEntry, PriceDiscounts, Product, ProductCreate, UploadResult, User

router = APIRouter(tags=["products"])

TEMPLATE_HEADERS = [
    "Stok Kodu",
    "Stok Adı",
    "Satış PS Kdv Dahil",
    "Satış KK TAKSİT Kdv Dahil",
    "Satış 3+3 TAKSİT Kdv Dahil",
    "Satış 5tp1 Kdv Dahil",
    "Satış 10TP1 Kdv Dahil",
    "Satış 10 taksit Kdv Dahil",
    "Satış 15TP1 Kdv Dahil",
    "Satış 15 TAKSİT Kdv Dahil",
    "Satış 20TP2 Kdv Dahil",
    "Satış 20TK Kdv Dahil",
    "Satış 6+102027 Kdv Dahil",
    "Satış PEŞİN YENİ Kdv Dahil",
    "KDV Dahil maliyet",
    "Maliyet ALIŞ-CİRO Kdv Hariç",
]


def _shape(doc: dict, is_admin: bool, discount_settings: dict) -> Product:
    doc = {k: v for k, v in doc.items() if k != "_id"}
    prices = {k: float(v) for k, v in (doc.get("prices") or {}).items()}
    category = doc.get("category", "Genel")
    list_prices = {
        k: apply_discount(v, resolve_discount(category, k, discount_settings))
        for k, v in prices.items()
    }
    stock = {k: float(v) for k, v in (doc.get("stock") or {}).items()}
    cost = float(doc.get("cost") or 0)
    cost_ex_vat = float(doc.get("cost_ex_vat") or 0)
    if is_admin:
        return Product(
            id=doc["id"],
            sku=doc["sku"],
            name=doc["name"],
            category=category,
            prices=prices,
            list_prices=list_prices,
            cost=cost,
            cost_ex_vat=cost_ex_vat,
            brand=doc.get("brand"),
            stock=stock,
            margins={k: margin_pct(cost, v) for k, v in list_prices.items()},
            updated_at=doc.get("updated_at") or datetime.now(timezone.utc),
        )
    return Product(
        id=doc["id"],
        sku=doc["sku"],
        name=doc["name"],
        category=category,
        prices=prices,
        list_prices=list_prices,
        cost=None,
        cost_ex_vat=None,
        brand=doc.get("brand"),
        stock=stock,
        margins=None,
        updated_at=doc.get("updated_at") or datetime.now(timezone.utc),
    )


@router.get("/price-codes")
async def price_codes():
    return PRICE_CODES


@router.get("/products/categories")
async def list_categories(_: User = Depends(admin_user)):
    """İskonto override'ı hangi kategoriye tanımlanacağını seçerken kullanılır —
    yazım hatasına düşmemek için mevcut ürünlerdeki gerçek kategori değerlerini döner."""
    cats = await db.products.distinct("category")
    return sorted(c for c in cats if c)


@router.get("/audit-log", response_model=list[AuditLogEntry])
async def list_audit_log(_: User = Depends(admin_user)):
    """Fiyat/iskonto/ürün verisiyle ilgili admin işlemlerinin kaydı — en yeni üstte."""
    docs = await db.audit_log.find().sort("created_at", -1).to_list(300)
    out = []
    for d in docs:
        d.pop("_id", None)
        out.append(AuditLogEntry(**d))
    return out


@router.get("/settings/price-discounts", response_model=PriceDiscounts)
async def read_price_discounts(_: User = Depends(admin_user)):
    settings = await get_price_discount_settings()
    return PriceDiscounts(**settings)


@router.put("/settings/price-discounts", response_model=PriceDiscounts)
async def write_price_discounts(payload: PriceDiscounts, user: User = Depends(admin_user)):
    before = await get_price_discount_settings()
    settings = await set_price_discount_settings(payload.discounts, payload.category_overrides)

    changed_codes = sorted(
        {
            LABEL_BY_CODE.get(k, k)
            for k in set(before["discounts"]) | set(settings["discounts"])
            if before["discounts"].get(k, 0) != settings["discounts"].get(k, 0)
        }
    )
    parts = []
    if changed_codes:
        parts.append(f"Genel: {', '.join(changed_codes)}")
    cat_keys = set(before["category_overrides"]) | set(settings["category_overrides"])
    changed_cats = sorted(
        c for c in cat_keys if before["category_overrides"].get(c) != settings["category_overrides"].get(c)
    )
    if changed_cats:
        parts.append(f"Kategori override: {', '.join(changed_cats)}")
    summary = "İskonto ayarları güncellendi" + (f" — {'; '.join(parts)}" if parts else "")
    await log_action(
        user.id, user.name, "price_discounts_updated", summary,
        {"before": before, "after": settings},
    )
    return PriceDiscounts(**settings)


@router.get("/products", response_model=list[Product])
async def list_products(user: User = Depends(current_user)):
    docs = await db.products.find().sort("sku", 1).to_list(2000)
    settings = await get_price_discount_settings()
    return [_shape(d, user.role == "admin", settings) for d in docs]


@router.get("/products/{id}", response_model=Product)
async def get_product(id: str, user: User = Depends(current_user)):
    doc = await db.products.find_one({"id": id})
    if not doc:
        raise HTTPException(status_code=404, detail="Ürün bulunamadı")
    settings = await get_price_discount_settings()
    return _shape(doc, user.role == "admin", settings)


@router.post("/products", response_model=Product)
async def create_product(payload: ProductCreate, _: User = Depends(admin_user)):
    if await db.products.find_one({"sku": payload.sku}):
        raise HTTPException(status_code=409, detail="Bu ürün kodu zaten var")
    prod = Product(
        sku=payload.sku,
        name=payload.name,
        category=payload.category,
        prices={k: float(v) for k, v in payload.prices.items() if k in CODE_KEYS},
        cost=payload.cost,
        cost_ex_vat=payload.cost_ex_vat,
    )
    doc = prod.model_dump()
    doc["margins"] = None
    await db.products.insert_one(
        {**doc, "cost": payload.cost, "cost_ex_vat": payload.cost_ex_vat}
    )
    discounts = await get_price_discount_settings()
    return _shape({**doc, "cost": payload.cost, "cost_ex_vat": payload.cost_ex_vat}, True, discounts)


@router.delete("/products/all")
async def delete_all_products(user: User = Depends(admin_user)):
    count = await db.products.count_documents({})
    res = await db.products.delete_many({})
    await log_action(
        user.id, user.name, "all_products_deleted",
        f"Tüm ürünler silindi ({res.deleted_count} adet)",
        {"deleted": res.deleted_count},
    )
    return {"ok": True, "deleted": res.deleted_count}


@router.delete("/products/{id}")
async def delete_product(id: str, user: User = Depends(admin_user)):
    doc = await db.products.find_one({"id": id})
    if not doc:
        raise HTTPException(status_code=404, detail="Ürün bulunamadı")
    await db.products.delete_one({"id": id})
    await log_action(
        user.id, user.name, "product_deleted",
        f"Ürün silindi: {doc.get('name', '?')} ({doc.get('sku', '?')})",
        {"sku": doc.get("sku"), "name": doc.get("name")},
    )
    return {"ok": True}


def _num(value: object) -> float:
    if value is None or value == "":
        return 0.0
    s = str(value).strip().replace("₺", "").replace(" ", "").replace("TL", "")
    if "," in s and "." in s:
        s = s.replace(".", "").replace(",", ".")
    else:
        s = s.replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return 0.0


_HTML_TABLE_ENCODINGS = ["utf-8", "windows-1254", "iso-8859-9", "cp1252"]


def _decode_html_bytes(raw: bytes) -> str:
    """Türkçe ERP exportları genelde UTF-8 ya da Windows-1254 ile kaydedilir; hangisinin
    doğru olduğunu Türkçe karakterlerin bozulup bozulmadığına bakarak seçiyoruz."""
    fallback = None
    for enc in _HTML_TABLE_ENCODINGS:
        try:
            text = raw.decode(enc)
        except (UnicodeDecodeError, LookupError):
            continue
        if fallback is None:
            fallback = text
        if "Ã" not in text and "Ä°" not in text and "\ufffd" not in text:
            return text
    return fallback if fallback is not None else raw.decode("utf-8", errors="replace")


def _rows_from_xls_like(raw: bytes) -> list[list[object]]:
    """.xls uzantılı dosyalar aslında birkaç farklı biçimde olabilir: gerçek eski
    Excel (BIFF), zip tabanlı xlsx'in yanlış uzantıyla kaydedilmiş hali, ya da bazı
    ERP'lerin (Logo/Netsis/Mikro vb.) ürettiği HTML tablosu. Sırayla dener."""
    # 1) gerçek eski Excel (.xls / BIFF)
    try:
        import xlrd

        wb = xlrd.open_workbook(file_contents=raw)
        ws = wb.sheet_by_index(0)
        return [ws.row_values(r) for r in range(ws.nrows)]
    except Exception:
        pass

    # 2) aslında xlsx (zip) olup .xls uzantısıyla kaydedilmiş olabilir
    try:
        from openpyxl import load_workbook

        wb = load_workbook(io.BytesIO(raw), data_only=True, read_only=True)
        ws = wb.active
        return [list(r) for r in ws.iter_rows(values_only=True)]
    except Exception:
        pass

    # 3) HTML tablo (bazı ERP'ler .xls uzantılı ama içi HTML olan dosya üretir)
    try:
        import pandas as pd

        text = _decode_html_bytes(raw)
        tables = pd.read_html(io.StringIO(text))
        if tables:
            df = tables[0]
            df = df.where(df.notna(), None)
            return [list(df.columns)] + df.values.tolist()
    except Exception:
        pass

    raise HTTPException(
        status_code=400,
        detail=(
            "xls dosyası okunamadı. Dosya bozuk olabilir ya da desteklenmeyen bir "
            "biçimde olabilir. Excel'de açıp 'Farklı Kaydet' ile .xlsx olarak "
            "kaydedip tekrar deneyin."
        ),
    )


def _rows_from_file(filename: str, raw: bytes) -> list[list[object]]:
    lower = filename.lower()
    if lower.endswith(".csv"):
        text = raw.decode("utf-8-sig", errors="replace")
        delim = ";" if text.count(";") > text.count(",") else ","
        return [list(r) for r in csv.reader(io.StringIO(text), delimiter=delim)]
    if lower.endswith((".xlsx", ".xlsm")):
        from openpyxl import load_workbook

        wb = load_workbook(io.BytesIO(raw), data_only=True, read_only=True)
        ws = wb.active
        return [list(r) for r in ws.iter_rows(values_only=True)]
    if lower.endswith(".xls"):
        return _rows_from_xls_like(raw)
    raise HTTPException(
        status_code=400, detail="Sadece .xlsx, .xls veya .csv dosyaları desteklenir"
    )


@router.post("/products/upload", response_model=UploadResult)
async def upload_products(file: UploadFile = File(...), user: User = Depends(admin_user)):
    raw = await file.read()
    rows = _rows_from_file(file.filename or "", raw)
    rows = [r for r in rows if any(c not in (None, "") for c in r)]
    if not rows:
        raise HTTPException(status_code=400, detail="Dosya boş görünüyor")

    headers = [norm_header(c) for c in rows[0]]
    if "sku" not in headers:
        raise HTTPException(
            status_code=400,
            detail="Başlık satırında 'urun_kodu' sütunu bulunamadı. Şablonu indirip kullanın.",
        )

    inserted = updated = skipped = 0
    errors: list[str] = []

    # Tüm mevcut ürün kodlarını TEK sorguda çek — satır satır sorgu büyük
    # dosyalarda (binlerce satır) çok yavaş kalıp zaman aşımına yol açıyordu.
    existing_docs = await db.products.find({}, {"id": 1, "sku": 1}).to_list(50000)
    existing_by_sku = {d["sku"]: d["id"] for d in existing_docs if d.get("sku")}

    # Aynı ürün kodu dosyada birden fazla satırda geçerse SON satır kazanır
    # (normal bir tablonun davranışı) — bu sözlük sayesinde aynı sku için iki
    # ayrı ekleme denemesi (ve bundan doğacak "zaten var" hatası) da önlenmiş olur.
    payload_by_sku: dict[str, dict] = {}
    for idx, row in enumerate(rows[1:], start=2):
        record = {headers[i]: row[i] for i in range(min(len(headers), len(row)))}
        sku = str(record.get("sku") or "").strip()
        if not sku:
            skipped += 1
            continue
        name = str(record.get("name") or sku).strip()
        prices = {k: _num(record.get(k)) for k in CODE_KEYS if _num(record.get(k)) > 0}
        if not prices:
            errors.append(f"Satır {idx}: hiçbir fiyat kodu okunamadı ({sku})")
        payload_by_sku[sku] = {
            "sku": sku,
            "name": name,
            "category": str(record.get("category") or "Genel").strip() or "Genel",
            "cost": _num(record.get("cost")),
            "cost_ex_vat": _num(record.get("cost_ex_vat")),
            "prices": prices,
            "updated_at": datetime.now(timezone.utc),
        }

    update_ops: list[UpdateOne] = []
    insert_docs: list[dict] = []
    for sku, payload in payload_by_sku.items():
        if sku in existing_by_sku:
            update_ops.append(UpdateOne({"sku": sku}, {"$set": payload}))
            updated += 1
        else:
            prod = Product(**{**payload, "margins": None})
            insert_docs.append(
                {**prod.model_dump(), "cost": payload["cost"], "cost_ex_vat": payload["cost_ex_vat"]}
            )
            inserted += 1

    for i in range(0, len(update_ops), 1000):
        batch = update_ops[i : i + 1000]
        if batch:
            await db.products.bulk_write(batch, ordered=False)
    for i in range(0, len(insert_docs), 1000):
        batch = insert_docs[i : i + 1000]
        if batch:
            await db.products.insert_many(batch)

    await log_action(
        user.id, user.name, "products_uploaded",
        f"Fiyat/Excel yükleme: {inserted} yeni, {updated} güncellenen, {skipped} atlanan ürün ({file.filename})",
        {"inserted": inserted, "updated": updated, "skipped": skipped, "filename": file.filename},
    )
    return UploadResult(inserted=inserted, updated=updated, skipped=skipped, errors=errors[:20])


@router.get("/products/template/download")
async def download_template(_: User = Depends(admin_user)):
    from openpyxl import Workbook

    wb = Workbook()
    ws = wb.active
    ws.title = "Urunler"
    ws.append(TEMPLATE_HEADERS)
    # sıra: Stok Kodu, Stok Adı, 12 satış fiyat kodu, KDV Dahil maliyet, Maliyet ALIŞ-CİRO Kdv Hariç
    ws.append(
        ["URN-001", "Örnek Ürün", 12000, 12500, 12800, 13000, 13200, 13100,
         13500, 13400, 13900, 13800, 14200, 11800, 10000, 9500]
    )
    buf = io.BytesIO()
    wb.save(buf)
    return Response(
        content=buf.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="urun-fiyat-sablonu.xlsx"'},
    )


# ---------- Stok yükleme (2. Excel) ----------
# Bu yükleme fiyat/maliyet YAZMAZ; sadece kategori (Grup Adı), marka ve şube bazlı
# satılabilir stok bilgisini var olan ürünlerle (Stok Kodu, yoksa Stok Adı ile)
# eşleştirip günceller. Eşleşmeyen satırlar atlanır — bu akış yeni ürün OLUŞTURMAZ.
STOCK_TEMPLATE_HEADERS = ["Grup adı", "Marka", "Stok Kodu", "Stok Adı", "Şube", "Satılabilir Stok"]


@router.get("/products/stock-template/download")
async def download_stock_template(_: User = Depends(admin_user)):
    from openpyxl import Workbook

    wb = Workbook()
    ws = wb.active
    ws.title = "Stok"
    ws.append(STOCK_TEMPLATE_HEADERS)
    ws.append(["Beyaz Eşya", "Örnek Marka", "URN-001", "Örnek Ürün", "1", 12])
    ws.append(["Beyaz Eşya", "Örnek Marka", "URN-001", "Örnek Ürün", "2", 5])
    buf = io.BytesIO()
    wb.save(buf)
    return Response(
        content=buf.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="stok-sablonu.xlsx"'},
    )


@router.post("/products/stock-upload", response_model=UploadResult)
async def upload_stock(file: UploadFile = File(...), user: User = Depends(admin_user)):
    raw = await file.read()
    rows = _rows_from_file(file.filename or "", raw)
    rows = [r for r in rows if any(c not in (None, "") for c in r)]
    if not rows:
        raise HTTPException(status_code=400, detail="Dosya boş görünüyor")

    headers = [norm_header(c) for c in rows[0]]
    if "sku" not in headers and "name" not in headers:
        raise HTTPException(
            status_code=400,
            detail="Başlık satırında 'Stok Kodu' ya da 'Stok Adı' sütunu bulunamadı. Şablonu indirip kullanın.",
        )

    # Tüm ürünleri TEK sorguda belleğe al — satır satır (binlerce ayrı) sorgu
    # yapmak büyük dosyalarda çok yavaş kalıp isteğin zaman aşımına uğramasına
    # yol açıyordu. Eşleştirmeyi burada, bellekte yapıyoruz.
    all_products = await db.products.find({}, {"id": 1, "sku": 1, "name": 1}).to_list(50000)
    by_sku = {p["sku"]: p["id"] for p in all_products if p.get("sku")}
    by_name: dict[str, str] = {}
    for p in all_products:
        key = _tr_lower((p.get("name") or "").strip())
        if key and key not in by_name:
            by_name[key] = p["id"]

    updated = skipped = 0
    errors: list[str] = []
    ops: list[UpdateOne] = []

    for idx, row in enumerate(rows[1:], start=2):
        record = {headers[i]: row[i] for i in range(min(len(headers), len(row)))}
        sku = str(record.get("sku") or "").strip()
        name = str(record.get("name") or "").strip()
        # Dikkat: "or" burada kullanılamaz — Excel'de şube kodu 0 (örn. merkez depo)
        # olabilir ve 0, Python'da "boş/yok" ile aynı (falsy) sayılır; "or" kullanılsaydı
        # gerçek "0" şubesi yanlışlıkla "eksik" sayılıp atlanırdı. Ayrıca Excel sayısal
        # hücreleri bazen "1.0" gibi ondalıklı verebiliyor — personelin kayıt olurken
        # yazdığı düz "1" ile eşleşmesi için tam sayıya çeviriyoruz.
        branch_raw = record.get("branch_no")
        if branch_raw is None:
            branch_no = ""
        elif isinstance(branch_raw, float) and branch_raw.is_integer():
            branch_no = str(int(branch_raw))
        else:
            branch_no = str(branch_raw).strip()
        stock_qty = _num(record.get("stock_qty"))

        product_id = by_sku.get(sku) if sku else None
        if not product_id and name:
            product_id = by_name.get(_tr_lower(name))
        if not product_id:
            skipped += 1
            if len(errors) < 200:
                errors.append(f"Satır {idx}: eşleşen ürün bulunamadı ({sku or name or '—'})")
            continue
        if not branch_no:
            skipped += 1
            if len(errors) < 200:
                errors.append(f"Satır {idx}: şube bilgisi eksik ({sku or name})")
            continue

        update: dict = {f"stock.{branch_no}": stock_qty, "updated_at": datetime.now(timezone.utc)}
        category = str(record.get("category") or "").strip()
        if category:
            update["category"] = category
        brand = str(record.get("brand") or "").strip()
        if brand:
            update["brand"] = brand

        ops.append(UpdateOne({"id": product_id}, {"$set": update}))
        updated += 1

    # Binlerce ayrı yazma yerine, parçalar (1000'lik) halinde tek seferde gönder
    for i in range(0, len(ops), 1000):
        batch = ops[i : i + 1000]
        if batch:
            await db.products.bulk_write(batch, ordered=False)

    await log_action(
        user.id, user.name, "stock_uploaded",
        f"Stok yükleme: {updated} ürün güncellendi, {skipped} eşleşmeyen satır ({file.filename})",
        {"updated": updated, "skipped": skipped, "filename": file.filename},
    )
    return UploadResult(inserted=0, updated=updated, skipped=skipped, errors=errors[:20])