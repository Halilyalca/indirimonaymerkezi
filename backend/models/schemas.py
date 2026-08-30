import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, EmailStr, Field


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _uid() -> str:
    return str(uuid.uuid4())


Role = Literal["admin", "staff"]
RequestStatus = Literal["pending", "approved", "rejected", "countered"]


# ---------- Auth ----------
class User(BaseModel):
    id: str = Field(default_factory=_uid)
    email: str
    name: str
    role: Role = "staff"
    created_at: datetime = Field(default_factory=_now)


class LoginInput(BaseModel):
    email: EmailStr
    password: str


class UserCreate(BaseModel):
    email: EmailStr
    name: str
    password: str
    role: Role = "staff"


class PasswordReset(BaseModel):
    password: str


# ---------- Products ----------
class ProductBase(BaseModel):
    sku: str
    name: str
    category: str = "Genel"
    prices: dict[str, float] = Field(default_factory=dict)


class ProductCreate(ProductBase):
    cost: float = 0.0


class Product(ProductBase):
    """Personel için maliyet/marj alanları None döner."""

    id: str = Field(default_factory=_uid)
    cost: Optional[float] = None
    margins: Optional[dict[str, float]] = None
    updated_at: datetime = Field(default_factory=_now)


class UploadResult(BaseModel):
    inserted: int
    updated: int
    skipped: int
    errors: list[str] = Field(default_factory=list)


# ---------- Discount requests ----------
class DiscountRequestCreate(BaseModel):
    product_id: str
    price_code: str
    requested_price: float
    customer_name: str = ""
    reason: str = ""


class DiscountRequest(BaseModel):
    id: str = Field(default_factory=_uid)
    product_id: str
    product_sku: str
    product_name: str
    price_code: str
    price_code_label: str
    list_price: float
    requested_price: float
    customer_name: str = ""
    reason: str = ""
    status: RequestStatus = "pending"
    staff_id: str
    staff_name: str
    admin_note: str = ""
    approved_price: Optional[float] = None
    # sadece admin için doldurulur
    cost: Optional[float] = None
    list_margin: Optional[float] = None
    final_margin: Optional[float] = None
    created_at: datetime = Field(default_factory=_now)
    decided_at: Optional[datetime] = None
    seen_by_admin: bool = False


class DecisionInput(BaseModel):
    action: Literal["approve", "reject", "counter"]
    counter_price: Optional[float] = None
    admin_note: str = ""


class Stats(BaseModel):
    products: int
    pending: int
    approved: int
    rejected: int
    countered: int
    avg_margin: Optional[float] = None
