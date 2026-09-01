from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException

from lib.auth import admin_user, current_user
from lib.db import db
from lib.pricing import LABEL_BY_CODE, margin_pct, apply_discount
from lib.push import send_push, send_push_to_admins
from lib.settings import get_price_discount_settings, resolve_discount
from models.schemas import (
    BasketLine,
    BasketRequestCreate,
    DecisionInput,
    DiscountRequest,
    DiscountRequestCreate,
    Stats,
    UsageConfirmInput,
    User,
)

router = APIRouter(tags=["requests"])


def _shape(doc: dict, is_admin: bool) -> DiscountRequest:
    doc = {k: v for k, v in doc.items() if k != "_id"}
    if not is_admin:
        doc["cost"] = None
        doc["list_margin"] = None
        doc["final_margin"] = None
    return DiscountRequest(**doc)


@router.get("/requests", response_model=list[DiscountRequest])
async def list_requests(user: User = Depends(current_user)):
    query = {} if user.role == "admin" else {"staff_id": user.id}
    docs = await db.discount_requests.find(query).sort("created_at", -1).to_list(1000)
    return [_shape(d, user.role == "admin") for d in docs]


@router.post("/requests", response_model=DiscountRequest)
async def create_request(
    payload: DiscountRequestCreate,
    background_tasks: BackgroundTasks,
    user: User = Depends(current_user),
):
    product = await db.products.find_one({"id": payload.product_id})
    if not product:
        raise HTTPException(status_code=404, detail="Ürün bulunamadı")
    if payload.price_code not in LABEL_BY_CODE:
        raise HTTPException(status_code=400, detail="Geçersiz fiyat kodu")
    barcode_price = float((product.get("prices") or {}).get(payload.price_code) or 0)
    if barcode_price <= 0:
        raise HTTPException(status_code=400, detail="Bu fiyat kodu için liste fiyatı tanımlı değil")
    discounts = await get_price_discount_settings()
    category = product.get("category", "Genel")
    list_price = apply_discount(barcode_price, resolve_discount(category, payload.price_code, discounts))
    if payload.requested_price <= 0:
        raise HTTPException(status_code=400, detail="Talep edilen fiyat 0'dan büyük olmalı")
    if payload.requested_price >= list_price:
        raise HTTPException(
            status_code=400, detail="Talep edilen fiyat liste fiyatından düşük olmalı"
        )

    cost = float(product.get("cost") or 0)
    req = DiscountRequest(
        product_id=product["id"],
        product_sku=product["sku"],
        product_name=product["name"],
        price_code=payload.price_code,
        price_code_label=LABEL_BY_CODE[payload.price_code],
        list_price=list_price,
        requested_price=payload.requested_price,
        customer_name=payload.customer_name,
        reason=payload.reason,
        staff_id=user.id,
        staff_name=user.name,
        cost=cost,
        list_margin=margin_pct(cost, list_price),
        final_margin=margin_pct(cost, payload.requested_price),
    )
    await db.discount_requests.insert_one(req.model_dump())
    background_tasks.add_task(
        send_push_to_admins,
        "Yeni İndirim Talebi",
        f"{user.name} · {product['name']} ({LABEL_BY_CODE[payload.price_code]})",
        "/talepler",
    )
    return _shape(req.model_dump(), user.role == "admin")


@router.post("/requests/basket", response_model=DiscountRequest)
async def create_basket_request(
    payload: BasketRequestCreate,
    background_tasks: BackgroundTasks,
    user: User = Depends(current_user),
):
    """Birden fazla ürün için TEK bir toplam fiyat talebi (örn. buzdolabı + çamaşır
    makinesi + bulaşık makinesi hepsi birlikte X TL'ye). Tekli ürün talebi için ayrı
    /requests uçbirimi kullanılmaya devam eder — bu, onu değiştirmez."""
    if len(payload.items) < 2:
        raise HTTPException(
            status_code=400,
            detail="Sepet talebi için en az 2 ürün seçin (tek ürün için normal talebi kullanın)",
        )

    discounts = await get_price_discount_settings()
    lines: list[BasketLine] = []
    list_total = 0.0
    cost_total = 0.0
    names: list[str] = []

    for item in payload.items:
        product = await db.products.find_one({"id": item.product_id})
        if not product:
            raise HTTPException(status_code=404, detail=f"Ürün bulunamadı: {item.product_id}")
        if item.price_code not in LABEL_BY_CODE:
            raise HTTPException(status_code=400, detail="Geçersiz fiyat kodu")
        barcode_price = float((product.get("prices") or {}).get(item.price_code) or 0)
        if barcode_price <= 0:
            raise HTTPException(
                status_code=400,
                detail=f"{product['name']} için bu fiyat kodunda liste fiyatı yok",
            )
        category = product.get("category", "Genel")
        list_price = apply_discount(barcode_price, resolve_discount(category, item.price_code, discounts))
        cost = float(product.get("cost") or 0)
        lines.append(
            BasketLine(
                product_id=product["id"],
                product_sku=product["sku"],
                product_name=product["name"],
                price_code=item.price_code,
                price_code_label=LABEL_BY_CODE[item.price_code],
                list_price=list_price,
                cost=cost,
            )
        )
        list_total += list_price
        cost_total += cost
        names.append(product["name"])

    if payload.requested_price <= 0:
        raise HTTPException(status_code=400, detail="Talep edilen fiyat 0'dan büyük olmalı")
    if payload.requested_price >= list_total:
        raise HTTPException(
            status_code=400,
            detail="Talep edilen toplam fiyat, sepetin liste fiyatı toplamından düşük olmalı",
        )

    summary_name = ", ".join(names[:3]) + (f" +{len(names) - 3}" if len(names) > 3 else "")

    req = DiscountRequest(
        product_id="",
        product_sku=f"{len(lines)} ürün",
        product_name=summary_name,
        price_code="sepet",
        price_code_label="Sepet",
        list_price=round(list_total, 2),
        requested_price=payload.requested_price,
        customer_name=payload.customer_name,
        reason=payload.reason,
        staff_id=user.id,
        staff_name=user.name,
        cost=round(cost_total, 2),
        list_margin=margin_pct(cost_total, list_total),
        items=lines,
    )
    await db.discount_requests.insert_one(req.model_dump())
    background_tasks.add_task(
        send_push_to_admins,
        "Yeni Sepet Talebi",
        f"{user.name} · {len(lines)} ürün · {payload.requested_price:,.0f} ₺".replace(",", "."),
        "/talepler",
    )
    return _shape(req.model_dump(), user.role == "admin")


@router.post("/requests/{id}/decision", response_model=DiscountRequest)
async def decide(
    id: str,
    payload: DecisionInput,
    background_tasks: BackgroundTasks,
    _: User = Depends(admin_user),
):
    doc = await db.discount_requests.find_one({"id": id})
    if not doc:
        raise HTTPException(status_code=404, detail="Talep bulunamadı")
    if doc.get("status") != "pending":
        raise HTTPException(status_code=409, detail="Bu talep zaten karara bağlanmış")

    cost = float(doc.get("cost") or 0)
    update: dict = {
        "admin_note": payload.admin_note,
        "decided_at": datetime.now(timezone.utc),
        "seen_by_admin": True,
    }
    if payload.action == "approve":
        update["status"] = "approved"
        update["approved_price"] = float(doc["requested_price"])
        update["usage_status"] = "awaiting"
    elif payload.action == "reject":
        update["status"] = "rejected"
        update["approved_price"] = None
        update["usage_status"] = None
    else:
        if not payload.counter_price or payload.counter_price <= 0:
            raise HTTPException(status_code=400, detail="Karşı teklif tutarı gerekli")
        if payload.counter_price >= float(doc["list_price"]):
            raise HTTPException(
                status_code=400, detail="Karşı teklif liste fiyatından düşük olmalı"
            )
        update["status"] = "countered"
        update["approved_price"] = float(payload.counter_price)
        update["usage_status"] = "awaiting"

    final_price = update.get("approved_price")
    update["final_margin"] = margin_pct(cost, final_price) if final_price else None
    await db.discount_requests.update_one({"id": id}, {"$set": update})
    fresh = await db.discount_requests.find_one({"id": id})
    assert fresh is not None

    product_name = doc.get("product_name", "Ürün")
    if payload.action == "approve":
        title, body = "Talebiniz Onaylandı", f"{product_name} — {final_price:,.0f} ₺".replace(",", ".")
    elif payload.action == "reject":
        title, body = "Talebiniz Reddedildi", product_name
    else:
        title, body = "Karşı Teklif Geldi", f"{product_name} — {final_price:,.0f} ₺".replace(",", ".")
    background_tasks.add_task(send_push, doc["staff_id"], title, body, "/talepler")

    return _shape(fresh, True)


@router.post("/requests/{id}/confirm-usage", response_model=DiscountRequest)
async def confirm_usage(
    id: str,
    payload: UsageConfirmInput,
    background_tasks: BackgroundTasks,
    user: User = Depends(current_user),
):
    """Personel, admin'in onayladığı/karşı teklif verdiği fiyatı müşterinin gerçekten
    kullanıp kullanmadığını bildirir. Raporlardaki indirim/marj kaybı rakamları sadece
    'used' olarak onaylanan talepleri sayar — müşteri vazgeçtiyse rapor şişmez."""
    doc = await db.discount_requests.find_one({"id": id})
    if not doc:
        raise HTTPException(status_code=404, detail="Talep bulunamadı")
    if user.role != "admin" and doc.get("staff_id") != user.id:
        raise HTTPException(status_code=403, detail="Bu talep size ait değil")
    if doc.get("status") not in ("approved", "countered"):
        raise HTTPException(
            status_code=409,
            detail="Sadece onaylanmış veya karşı teklifli talepler için kullanım bildirilebilir",
        )
    usage_status = "used" if payload.used else "not_used"
    await db.discount_requests.update_one({"id": id}, {"$set": {"usage_status": usage_status}})
    fresh = await db.discount_requests.find_one({"id": id})
    assert fresh is not None

    product_name = doc.get("product_name", "Ürün")
    staff_name = doc.get("staff_name", "Personel")
    if usage_status == "used":
        title, body = "Fiyat Kullanıldı", f"{staff_name} · {product_name} — müşteri onaylanan fiyatı kullandı"
    else:
        title, body = "Fiyat Kullanılmadı", f"{staff_name} · {product_name} — müşteri vazgeçti"
    background_tasks.add_task(send_push_to_admins, title, body, "/talepler")

    return _shape(fresh, user.role == "admin")


@router.post("/requests/mark-seen")
async def mark_seen(_: User = Depends(admin_user)):
    await db.discount_requests.update_many(
        {"seen_by_admin": False}, {"$set": {"seen_by_admin": True}}
    )
    return {"ok": True}


@router.get("/stats", response_model=Stats)
async def stats(user: User = Depends(current_user)):
    query = {} if user.role == "admin" else {"staff_id": user.id}
    # Sadece sayım için gereken alanı çek (tüm talep dokümanını değil)
    status_docs = await db.discount_requests.find(query, {"status": 1}).to_list(5000)
    counts = {"pending": 0, "approved": 0, "rejected": 0, "countered": 0}
    for d in status_docs:
        s = d.get("status", "pending")
        if s in counts:
            counts[s] += 1
    products = await db.products.count_documents({})
    avg = None
    if user.role == "admin":
        # Ortalama marjı MongoDB içinde hesapla — tüm ürün/fiyat verisini
        # uygulamaya çekmek yerine (katalog büyüdükçe bu çok ağırlaşıyordu)
        pipeline = [
            {"$project": {"cost": 1, "prices": {"$objectToArray": "$prices"}}},
            {"$unwind": "$prices"},
            {"$match": {"prices.v": {"$gt": 0}}},
            {
                "$project": {
                    "margin": {
                        "$cond": [
                            {"$gt": ["$cost", 0]},
                            {
                                "$multiply": [
                                    {"$divide": [{"$subtract": ["$prices.v", "$cost"]}, "$cost"]},
                                    100,
                                ]
                            },
                            0,
                        ]
                    }
                }
            },
            {"$group": {"_id": None, "avg": {"$avg": "$margin"}}},
        ]
        agg = await db.products.aggregate(pipeline).to_list(1)
        avg = round(agg[0]["avg"], 2) if agg else None
    return Stats(products=products, avg_margin=avg, **counts)
