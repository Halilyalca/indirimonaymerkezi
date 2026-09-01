from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from pymongo.errors import DuplicateKeyError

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
from models.schemas import LoginInput, PasswordReset, RegisterInput, User, UserCreate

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


@router.post("/register", response_model=User)
async def register(payload: RegisterInput):
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Ad Soyad gerekli")
    if len(payload.password) < 6:
        raise HTTPException(status_code=400, detail="Şifre en az 6 karakter olmalı")
    existing = await db.users.find_one(
        {
            "name": {"$regex": f"^{name}$", "$options": "i"},
            "branch_no": payload.branch_no,
            "department": payload.department,
        }
    )
    if existing:
        raise HTTPException(
            status_code=409, detail="Bu bilgilerle zaten bir kayıt/başvuru mevcut"
        )
    user = User(
        name=name,
        role="staff",
        branch_no=payload.branch_no,
        department=payload.department,
        status="pending",
    )
    doc = user.model_dump()
    doc["password_hash"] = hash_password(payload.password)
    try:
        await db.users.insert_one(doc)
    except DuplicateKeyError as exc:
        raise HTTPException(
            status_code=409,
            detail=(
                "Kayıt oluşturulamadı: veritabanında beklenmeyen bir çakışma var "
                "(eski bir index kalmış olabilir). Yöneticinize bildirin."
            ),
        ) from exc
    return user


@router.post("/login", response_model=User)
async def login(payload: LoginInput, response: Response):
    name = payload.name.strip()
    query: dict = {"name": {"$regex": f"^{name}$", "$options": "i"}}
    if payload.branch_no is not None:
        query["branch_no"] = payload.branch_no
    if payload.department is not None:
        query["department"] = payload.department
    doc = await db.users.find_one(query)
    if not doc or not verify_password(payload.password, doc.get("password_hash", "")):
        raise HTTPException(status_code=401, detail="Bilgiler hatalı")
    if doc.get("status") == "pending":
        raise HTTPException(status_code=403, detail="Hesabınız yönetici onayı bekliyor")
    if doc.get("status") == "rejected":
        raise HTTPException(status_code=403, detail="Hesap başvurunuz reddedildi")
    token = await create_session(doc["id"])
    _set_cookie(response, token)
    doc.pop("_id", None)
    doc.pop("password_hash", None)
    return User(**doc)


@router.post("/logout")
async def logout(
    response: Response,
    sid: str | None = Cookie(default=None),
    user: User = Depends(current_user),
):
    # Sadece tarayıcıdaki çerezi silmek yetmez — sunucudaki oturum kaydı da
    # yok edilmezse, çerez herhangi bir sebeple tam temizlenmediğinde (bazı
    # tarayıcı/proxy kombinasyonlarında olabiliyor) eski oturum geçerli kalmaya
    # devam eder ve kullanıcı "çıkış yapamıyor" gibi görünen bir duruma düşer.
    if sid:
        await destroy_session(sid)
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
    docs = await db.users.find({"status": "active"}).to_list(500)
    out = []
    for d in docs:
        d.pop("_id", None)
        d.pop("password_hash", None)
        out.append(User(**d))
    return out


@router.get("/pending-users", response_model=list[User])
async def list_pending_users(_: User = Depends(admin_user)):
    docs = await db.users.find({"status": "pending"}).sort("created_at", 1).to_list(500)
    out = []
    for d in docs:
        d.pop("_id", None)
        d.pop("password_hash", None)
        out.append(User(**d))
    return out


@router.post("/users/{id}/approve", response_model=User)
async def approve_user(id: str, _: User = Depends(admin_user)):
    doc = await db.users.find_one({"id": id})
    if not doc:
        raise HTTPException(status_code=404, detail="Kullanıcı bulunamadı")
    await db.users.update_one({"id": id}, {"$set": {"status": "active"}})
    doc["status"] = "active"
    doc.pop("_id", None)
    doc.pop("password_hash", None)
    return User(**doc)


@router.post("/users/{id}/reject", response_model=User)
async def reject_user(id: str, _: User = Depends(admin_user)):
    doc = await db.users.find_one({"id": id})
    if not doc:
        raise HTTPException(status_code=404, detail="Kullanıcı bulunamadı")
    await db.users.update_one({"id": id}, {"$set": {"status": "rejected"}})
    await db.sessions.delete_many({"user_id": id})
    doc["status"] = "rejected"
    doc.pop("_id", None)
    doc.pop("password_hash", None)
    return User(**doc)


@router.post("/users", response_model=User)
async def create_user(payload: UserCreate, _: User = Depends(admin_user)):
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Ad Soyad gerekli")
    if len(payload.password) < 6:
        raise HTTPException(status_code=400, detail="Şifre en az 6 karakter olmalı")
    if payload.role == "staff" and (not payload.branch_no or not payload.department):
        raise HTTPException(
            status_code=400, detail="Personel için şube no ve departman gerekli"
        )
    user = User(
        name=name,
        role=payload.role,
        branch_no=payload.branch_no if payload.role == "staff" else None,
        department=payload.department if payload.role == "staff" else None,
        status="active",
    )
    doc = user.model_dump()
    doc["password_hash"] = hash_password(payload.password)
    try:
        await db.users.insert_one(doc)
    except DuplicateKeyError as exc:
        raise HTTPException(
            status_code=409,
            detail=(
                "Kullanıcı eklenemedi: veritabanında beklenmeyen bir çakışma var "
                "(eski bir index kalmış olabilir)."
            ),
        ) from exc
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
