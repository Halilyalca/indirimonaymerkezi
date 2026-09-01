"""Denetim kaydı — fiyat/iskonto/ürün verisiyle ilgili değişiklikleri kim ne zaman
yaptı diye kaydeder. Sadece admin'in fiyat/stok/iskonto ile ilgili işlemleri
günlüğe geçer (personel talep akışı zaten Talepler/Rapor ekranlarında görünür)."""

import uuid
from datetime import datetime, timezone

from lib.db import db


async def log_action(
    actor_id: str,
    actor_name: str,
    action: str,
    summary: str,
    detail: dict | None = None,
) -> None:
    await db.audit_log.insert_one(
        {
            "id": str(uuid.uuid4()),
            "actor_id": actor_id,
            "actor_name": actor_name,
            "action": action,
            "summary": summary,
            "detail": detail or {},
            "created_at": datetime.now(timezone.utc),
        }
    )
