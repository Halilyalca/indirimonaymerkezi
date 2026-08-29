import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import Cookie, HTTPException
from typing import Optional

from lib.db import db
from models.schemas import User

COOKIE_NAME = "sid"
SESSION_DAYS = 14


def hash_password(password: str) -> str:
    salt = secrets.token_hex(8)
    digest = hashlib.sha256((salt + password).encode()).hexdigest()
    return f"{salt}${digest}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt, digest = stored.split("$", 1)
    except ValueError:
        return False
    return hashlib.sha256((salt + password).encode()).hexdigest() == digest


async def create_session(user_id: str) -> str:
    token = secrets.token_urlsafe(32)
    await db.sessions.insert_one(
        {
            "token": token,
            "user_id": user_id,
            "expires_at": datetime.now(timezone.utc) + timedelta(days=SESSION_DAYS),
        }
    )
    return token


async def destroy_session(token: str) -> None:
    await db.sessions.delete_one({"token": token})


async def optional_user(sid: Optional[str] = Cookie(default=None)) -> Optional[User]:
    if not sid:
        return None
    session = await db.sessions.find_one({"token": sid})
    if not session:
        return None
    expires = session.get("expires_at")
    if isinstance(expires, datetime):
        if expires.tzinfo is None:
            expires = expires.replace(tzinfo=timezone.utc)
        if expires < datetime.now(timezone.utc):
            return None
    doc = await db.users.find_one({"id": session["user_id"]})
    if not doc:
        return None
    doc.pop("_id", None)
    doc.pop("password_hash", None)
    return User(**doc)


async def current_user(sid: Optional[str] = Cookie(default=None)) -> User:
    user = await optional_user(sid)
    if not user:
        raise HTTPException(status_code=401, detail="Oturum bulunamadı")
    return user


async def admin_user(sid: Optional[str] = Cookie(default=None)) -> User:
    user = await current_user(sid)
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Bu işlem için yönetici yetkisi gerekir")
    return user
