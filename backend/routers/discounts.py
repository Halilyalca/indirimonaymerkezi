from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import admin_user, current_user
from lib.db import db
from lib.pricing import LABEL_BY_CODE, margin_pct
from models.schemas import (
    DecisionInput,
    DiscountRequest,
    DiscountRequestCreate,
    Stats,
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
async def create_request(payload: DiscountRequestCreate, user: User = Depends(current_user)):
    product = await db.products.find_one({"id": payload.product_id})
    if not product:
        raise HTTPException(status_code=404, detail="Ürün bulunamadı")
    if payload.price_code not in LABEL_BY_CODE:
        raise HTTPException(status_code=400, detail="Geçersiz fiyat kodu")
    list_price = float((product.get("prices") or {}).get(payload.price_code) or 0)
    if list_price <= 0:
        raise HTTPException(status_code=400, detail="Bu fiyat kodu için liste fiyatı tanımlı değil")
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
    return _shape(req.model_dump(), user.role == "admin")


@router.post("/requests/{id}/decision", response_model=DiscountRequest)
async def decide(id: str, payload: DecisionInput, _: User = Depends(admin_user)):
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
    elif payload.action == "reject":
        update["status"] = "rejected"
        update["approved_price"] = None
    else:
        if not payload.counter_price or payload.counter_price <= 0:
            raise HTTPException(status_code=400, detail="Karşı teklif tutarı gerekli")
        if payload.counter_price >= float(doc["list_price"]):
            raise HTTPException(
                status_code=400, detail="Karşı teklif liste fiyatından düşük olmalı"
            )
        update["status"] = "countered"
        update["approved_price"] = float(payload.counter_price)

    final_price = update.get("approved_price")
    update["final_margin"] = margin_pct(cost, final_price) if final_price else None
    await db.discount_requests.update_one({"id": id}, {"$set": update})
    fresh = await db.discount_requests.find_one({"id": id})
    assert fresh is not None
    return _shape(fresh, True)


@router.post("/requests/mark-seen")
async def mark_seen(_: User = Depends(admin_user)):
    await db.discount_requests.update_many(
        {"seen_by_admin": False}, {"$set": {"seen_by_admin": True}}
    )
    return {"ok": True}


@router.get("/stats", response_model=Stats)
async def stats(user: User = Depends(current_user)):
    query = {} if user.role == "admin" else {"staff_id": user.id}
    docs = await db.discount_requests.find(query).to_list(2000)
    counts = {"pending": 0, "approved": 0, "rejected": 0, "countered": 0}
    for d in docs:
        s = d.get("status", "pending")
        if s in counts:
            counts[s] += 1
    products = await db.products.count_documents({})
    avg = None
    if user.role == "admin":
        prods = await db.products.find().to_list(2000)
        margins = [
            margin_pct(float(p.get("cost") or 0), float(v))
            for p in prods
            for v in (p.get("prices") or {}).values()
            if float(v) > 0
        ]
        avg = round(sum(margins) / len(margins), 2) if margins else None
    return Stats(products=products, avg_margin=avg, **counts)
