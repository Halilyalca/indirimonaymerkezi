from fastapi import APIRouter, Depends, HTTPException, Response

from lib.auth import (
    COOKIE_NAME,
    SESSION_DAYS,
    admin_user,
    create_session,
    current_user,
    destroy_session,
    hash_password,
    verify_password,
)
from lib.db import db
from models.schemas import LoginInput, PasswordReset, User, UserCreate

router = APIRouter(prefix="/auth", tags=["auth"])


def _set_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        COOKIE_NAME,
        token,
        httponly=True,
        samesite="lax",
        secure=False,
        max_age=SESSION_DAYS * 24 * 3600,
        path="/",
    )


@router.post("/login", response_model=User)
async def login(payload: LoginInput, response: Response):
    doc = await db.users.find_one({"email": payload.email.lower()})
    if not doc or not verify_password(payload.password, doc.get("password_hash", "")):
        raise HTTPException(status_code=401, detail="E-posta veya şifre hatalı")
    token = await create_session(doc["id"])
    _set_cookie(response, token)
    doc.pop("_id", None)
    doc.pop("password_hash", None)
    return User(**doc)


@router.post("/logout")
async def logout(response: Response, user: User = Depends(current_user)):
    response.delete_cookie(COOKIE_NAME, path="/")
    return {"ok": True}


@router.post("/logout-token")
async def logout_token(sid: str = ""):
    await destroy_session(sid)
    return {"ok": True}


@router.get("/me", response_model=User)
async def me(user: User = Depends(current_user)):
    return user


@router.get("/users", response_model=list[User])
async def list_users(_: User = Depends(admin_user)):
    docs = await db.users.find().to_list(500)
    out = []
    for d in docs:
        d.pop("_id", None)
        d.pop("password_hash", None)
        out.append(User(**d))
    return out


@router.post("/users", response_model=User)
async def create_user(payload: UserCreate, _: User = Depends(admin_user)):
    email = payload.email.lower()
    if await db.users.find_one({"email": email}):
        raise HTTPException(status_code=409, detail="Bu e-posta zaten kayıtlı")
    if len(payload.password) < 6:
        raise HTTPException(status_code=400, detail="Şifre en az 6 karakter olmalı")
    user = User(email=email, name=payload.name, role=payload.role)
    doc = user.model_dump()
    doc["password_hash"] = hash_password(payload.password)
    await db.users.insert_one(doc)
    return user


@router.post("/users/{id}/password", response_model=User)
async def reset_password(id: str, payload: PasswordReset, _: User = Depends(admin_user)):
    if len(payload.password) < 6:
        raise HTTPException(status_code=400, detail="Şifre en az 6 karakter olmalı")
    doc = await db.users.find_one({"id": id})
    if not doc:
        raise HTTPException(status_code=404, detail="Kullanıcı bulunamadı")
    await db.users.update_one(
        {"id": id}, {"$set": {"password_hash": hash_password(payload.password)}}
    )
    await db.sessions.delete_many({"user_id": id})
    doc.pop("_id", None)
    doc.pop("password_hash", None)
    return User(**doc)


@router.delete("/users/{id}")
async def delete_user(id: str, admin: User = Depends(admin_user)):
    if id == admin.id:
        raise HTTPException(status_code=400, detail="Kendi hesabınızı silemezsiniz")
    res = await db.users.delete_one({"id": id})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Kullanıcı bulunamadı")
    await db.sessions.delete_many({"user_id": id})
    return {"ok": True}
