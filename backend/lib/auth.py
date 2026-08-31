import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import Depends, HTTPException, Request
from passlib.context import CryptContext

from lib.db import db
from models.schemas import User

COOKIE_NAME = "sid"
SESSION_DAYS = 7

_pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def _legacy_hash_password(password: str, salt: str) -> str:
    return hashlib.sha256(f"{salt}{password}".encode("utf-8")).hexdigest()


def hash_password(password: str) -> str:
    return _pwd_context.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    if not password_hash:
        return False

    if password_hash.count("$") == 1 and password_hash.split("$", 1)[0]:
        # Legacy format: salt$sha256(salt + password)
        salt, legacy_hash = password_hash.split("$", 1)
        return _legacy_hash_password(password, salt) == legacy_hash

    try:
        return _pwd_context.verify(password, password_hash)
    except Exception:
        return False


async def create_session(user_id: str, *, days: int = SESSION_DAYS) -> str:
    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(days=days)
    await db.sessions.delete_many({"user_id": user_id})
    await db.sessions.insert_one({
        "token": token,
        "user_id": user_id,
        "expires_at": expires_at,
    })
    return token


async def destroy_session(token: str) -> None:
    await db.sessions.delete_many({"token": token})


async def _read_user_from_cookie(request: Request) -> Optional[User]:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        return None

    session = await db.sessions.find_one({"token": token})
    if not session:
        return None

    expires_at = session.get("expires_at")
    if expires_at is not None:
        if isinstance(expires_at, datetime):
            expires_at_dt = expires_at
        else:
            expires_at_dt = datetime.fromisoformat(expires_at)
        if expires_at_dt.tzinfo is None:
            expires_at_dt = expires_at_dt.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) > expires_at_dt:
            await db.sessions.delete_one({"_id": session.get("_id")})
            return None

    user_doc = await db.users.find_one({"id": session.get("user_id")})
    if not user_doc:
        return None

    user_doc.pop("_id", None)
    user_doc.pop("password_hash", None)
    return User(**user_doc)


async def current_user(request: Request) -> User:
    user = await _read_user_from_cookie(request)
    if user is None:
        raise HTTPException(status_code=401, detail="Oturumunuz geçersiz veya süresi dolmuş")
    return user


async def admin_user(user: User = Depends(current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Yönetici yetkisi gerekli")
    return user