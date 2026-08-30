from fastapi import APIRouter, Depends

from lib.auth import current_user
from lib.db import db
from lib.push import get_or_create_vapid
from models.schemas import PushSubscriptionIn, User

router = APIRouter(prefix="/push", tags=["push"])


@router.get("/vapid-public-key")
async def vapid_public_key():
    keys = await get_or_create_vapid()
    return {"public_key": keys["public_key"]}


@router.post("/subscribe")
async def subscribe(payload: PushSubscriptionIn, user: User = Depends(current_user)):
    endpoint = payload.subscription.get("endpoint")
    if not endpoint:
        return {"ok": False}
    await db.push_subscriptions.update_one(
        {"endpoint": endpoint},
        {"$set": {"user_id": user.id, "endpoint": endpoint, "subscription": payload.subscription}},
        upsert=True,
    )
    return {"ok": True}


@router.post("/unsubscribe")
async def unsubscribe(payload: PushSubscriptionIn, user: User = Depends(current_user)):
    endpoint = payload.subscription.get("endpoint")
    if endpoint:
        await db.push_subscriptions.delete_one({"endpoint": endpoint, "user_id": user.id})
    return {"ok": True}
