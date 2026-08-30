"""Web Push bildirimleri — kullanıcı tarayıcıyı/uygulamayı kapatsa bile anlık
bildirim ulaşır. VAPID anahtar çifti ilk çalıştırmada otomatik üretilip
veritabanında saklanır (price_discounts ile aynı ayar deseni)."""

import base64
import json
import logging

from py_vapid import Vapid01
from pywebpush import WebPushException, webpush

from lib.db import db

logger = logging.getLogger("push")

VAPID_SETTINGS_ID = "vapid_keys"
VAPID_CLAIMS_SUB = "mailto:destek@indirimonaymerkezi.local"


def _public_key_b64(vapid: Vapid01) -> str:
    nums = vapid.public_key.public_numbers()
    raw = b"\x04" + nums.x.to_bytes(32, "big") + nums.y.to_bytes(32, "big")
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _private_key_b64(vapid: Vapid01) -> str:
    raw = vapid.private_key.private_numbers().private_value.to_bytes(32, "big")
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


async def get_or_create_vapid() -> dict:
    doc = await db.settings.find_one({"id": VAPID_SETTINGS_ID})
    if doc and doc.get("public_key") and doc.get("private_key"):
        return {"public_key": doc["public_key"], "private_key": doc["private_key"]}

    vapid = Vapid01()
    vapid.generate_keys()
    keys = {"public_key": _public_key_b64(vapid), "private_key": _private_key_b64(vapid)}
    await db.settings.update_one(
        {"id": VAPID_SETTINGS_ID}, {"$set": {"id": VAPID_SETTINGS_ID, **keys}}, upsert=True
    )
    return keys


async def send_push(user_id: str, title: str, body: str, url: str = "/") -> None:
    """Bir kullanıcının kayıtlı tüm cihazlarına bildirim gönderir. Geçersiz hale
    gelmiş (tarayıcı silinmiş/izin kaldırılmış) abonelikler sessizce temizlenir.
    Gönderim başarısız olsa bile ana isteği asla bozmaz."""
    try:
        keys = await get_or_create_vapid()
        subs = await db.push_subscriptions.find({"user_id": user_id}).to_list(50)
        if not subs:
            return
        payload = json.dumps({"title": title, "body": body, "url": url})
        for sub in subs:
            try:
                webpush(
                    subscription_info=sub["subscription"],
                    data=payload,
                    vapid_private_key=keys["private_key"],
                    vapid_claims={"sub": VAPID_CLAIMS_SUB},
                )
            except WebPushException as exc:
                status = getattr(exc.response, "status_code", None)
                if status in (404, 410):
                    await db.push_subscriptions.delete_one({"_id": sub["_id"]})
                else:
                    logger.warning("push gönderilemedi (%s): %s", user_id, exc)
            except Exception as exc:  # pragma: no cover
                logger.warning("push gönderilirken beklenmeyen hata: %s", exc)
    except Exception as exc:  # pragma: no cover
        logger.warning("send_push genel hata: %s", exc)


async def send_push_to_admins(title: str, body: str, url: str = "/talepler") -> None:
    admins = await db.users.find({"role": "admin", "status": "active"}, {"id": 1}).to_list(50)
    for a in admins:
        await send_push(a["id"], title, body, url)
