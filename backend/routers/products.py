import csv
import io
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile

from lib.auth import admin_user, current_user
from lib.db import db
from lib.pricing import CODE_KEYS, PRICE_CODES, norm_header, margin_pct
from models.schemas import Product, ProductCreate, UploadResult, User

router = APIRouter(tags=["products"])

TEMPLATE_HEADERS = ["urun_kodu", "urun_adi", "kategori", "maliyet"] + [
    c["badge"].lower().replace(" ", "") for c in PRICE_CODES
]


def _shape(doc: dict, is_admin: bool) -> Product:
    doc = {k: v for k, v in doc.items() if k != "_id"}
    prices = {k: float(v) for k, v in (doc.get("prices") or {}).items()}
    cost = float(doc.get("cost") or 0)
    if is_admin:
        return Product(
            id=doc["id"],
            sku=doc["sku"],
            name=doc["name"],
            category=doc.get("category", "Genel"),
            prices=prices,
            cost=cost,
            margins={k: margin_pct(cost, v) for k, v in prices.items()},
            updated_at=doc.get("updated_at") or datetime.now(timezone.utc),
        )
    return Product(
        id=doc["id"],
        sku=doc["sku"],
        name=doc["name"],
        category=doc.get("category", "Genel"),
        prices=prices,
        cost=None,
        margins=None,
        updated_at=doc.get("updated_at") or datetime.now(timezone.utc),
    )


@router.get("/price-codes")
async def price_codes():
    return PRICE_CODES


@router.get("/products", response_model=list[Product])
async def list_products(user: User = Depends(current_user)):
    docs = await db.products.find().sort("sku", 1).to_list(2000)
    return [_shape(d, user.role == "admin") for d in docs]


@router.get("/products/{id}", response_model=Product)
async def get_product(id: str, user: User = Depends(current_user)):
    doc = await db.products.find_one({"id": id})
    if not doc:
        raise HTTPException(status_code=404, detail="Ürün bulunamadı")
    return _shape(doc, user.role == "admin")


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
    )
    doc = prod.model_dump()
    doc["margins"] = None
    await db.products.insert_one({**doc, "cost": payload.cost})
    return _shape({**doc, "cost": payload.cost}, True)


@router.delete("/products/{id}")
async def delete_product(id: str, _: User = Depends(admin_user)):
    res = await db.products.delete_one({"id": id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Ürün bulunamadı")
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
    raise HTTPException(status_code=400, detail="Sadece .xlsx veya .csv dosyaları desteklenir")


@router.post("/products/upload", response_model=UploadResult)
async def upload_products(file: UploadFile = File(...), _: User = Depends(admin_user)):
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
        payload = {
            "sku": sku,
            "name": name,
            "category": str(record.get("category") or "Genel").strip() or "Genel",
            "cost": _num(record.get("cost")),
            "prices": prices,
            "updated_at": datetime.now(timezone.utc),
        }
        existing = await db.products.find_one({"sku": sku})
        if existing:
            await db.products.update_one({"sku": sku}, {"$set": payload})
            updated += 1
        else:
            prod = Product(**{**payload, "margins": None})
            await db.products.insert_one({**prod.model_dump(), "cost": payload["cost"]})
            inserted += 1

    return UploadResult(inserted=inserted, updated=updated, skipped=skipped, errors=errors[:20])


@router.get("/products/template/download")
async def download_template(_: User = Depends(admin_user)):
    from openpyxl import Workbook

    wb = Workbook()
    ws = wb.active
    ws.title = "Urunler"
    ws.append(TEMPLATE_HEADERS)
    ws.append(["URN-001", "Örnek Ürün", "Genel", 10000, 12000, 12500, 13000, 13200,
               13500, 13900, 14200, 14600, 14300, 14700, 15100, 15400])
    buf = io.BytesIO()
    wb.save(buf)
    return Response(
        content=buf.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="urun-fiyat-sablonu.xlsx"'},
    )
