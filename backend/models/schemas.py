import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _uid() -> str:
    return str(uuid.uuid4())


Role = Literal["admin", "staff"]
RequestStatus = Literal["pending", "approved", "rejected", "countered"]
UsageStatus = Literal["awaiting", "used", "not_used"]
UserStatus = Literal["pending", "active", "rejected"]
Department = Literal["beyaz_esya", "televizyon", "kucuk_ev_aletleri", "spor_outdoor"]

DEPARTMENT_LABELS: dict[str, str] = {
    "beyaz_esya": "Beyaz Eşya & Ankastre",
    "televizyon": "Ev Elektroniği",
    "kucuk_ev_aletleri": "Küçük Ev Aletleri",
    "spor_outdoor": "Spor & Outdoor",
}


# ---------- Auth ----------
class User(BaseModel):
    id: str = Field(default_factory=_uid)
    name: str
    role: Role = "staff"
    branch_no: Optional[str] = None
    department: Optional[Department] = None
    status: UserStatus = "active"
    created_at: datetime = Field(default_factory=_now)


class LoginInput(BaseModel):
    name: str
    password: str
    branch_no: Optional[str] = None
    department: Optional[Department] = None


class RegisterInput(BaseModel):
    name: str
    password: str
    branch_no: str
    department: Department


class UserCreate(BaseModel):
    name: str
    password: str
    role: Role = "staff"
    branch_no: Optional[str] = None
    department: Optional[Department] = None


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
    cost_ex_vat: float = 0.0


class Product(ProductBase):
    """Personel için maliyet/marj alanları None döner. 'prices' Excel'den gelen
    barkod fiyatıdır (değişmez); 'list_prices' standart iskonto uygulanmış,
    personele gösterilen ve talep oluşturmada baz alınan gerçek fiyattır."""

    id: str = Field(default_factory=_uid)
    cost: Optional[float] = None
    cost_ex_vat: Optional[float] = None
    margins: Optional[dict[str, float]] = None
    brand: Optional[str] = None
    stock: dict[str, float] = Field(default_factory=dict)  # şube no -> satılabilir stok
    list_prices: dict[str, float] = Field(default_factory=dict)
    updated_at: datetime = Field(default_factory=_now)


class PriceDiscounts(BaseModel):
    """Fiyat kodu -> standart iskonto yüzdesi (örn. 'pesin': 35 => barkod fiyatının
    %35 altı personele liste fiyatı olarak gösterilir). category_overrides, belirli
    bir kategori (örn. 'Spor Outdoor') için genel orandan farklı oranlar tanımlar —
    override'da olmayan kodlarda genel orana geri düşülür."""

    discounts: dict[str, float] = Field(default_factory=dict)
    category_overrides: dict[str, dict[str, float]] = Field(default_factory=dict)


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


class BasketLine(BaseModel):
    """Sepet talebindeki tek bir ürün satırı — bilgi amaçlıdır, kendi başına
    onaylanmaz; karar sepetin TOPLAMI üzerinden verilir."""

    product_id: str
    product_sku: str
    product_name: str
    price_code: str
    price_code_label: str
    list_price: float  # bu ürünün bu kod için (standart iskonto uygulanmış) liste fiyatı
    cost: Optional[float] = None  # personelde None döner


class BasketItemIn(BaseModel):
    product_id: str
    price_code: str


class BasketRequestCreate(BaseModel):
    items: list[BasketItemIn]
    requested_price: float  # sepetin TOPLAMI için istenen fiyat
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
    # Talep onaylanınca/karşı teklif verilince "awaiting" olur — personel müşterinin
    # gerçekten bu fiyatı kullanıp kullanmadığını bildirene kadar raporlara girmez.
    usage_status: Optional[UsageStatus] = None
    # Birden fazla ürün için tek bir toplam fiyat talep edildiyse (sepet talebi) her
    # ürün burada listelenir; tekli taleplerde None/boş kalır — geriye dönük uyumlu.
    items: Optional[list[BasketLine]] = None
    # sadece admin için doldurulur
    cost: Optional[float] = None
    list_margin: Optional[float] = None
    final_margin: Optional[float] = None
    created_at: datetime = Field(default_factory=_now)
    decided_at: Optional[datetime] = None
    seen_by_admin: bool = False


class UsageConfirmInput(BaseModel):
    used: bool


class PushSubscriptionIn(BaseModel):
    subscription: dict


class AuditLogEntry(BaseModel):
    id: str
    actor_id: str
    actor_name: str
    action: str
    summary: str
    detail: dict = Field(default_factory=dict)
    created_at: datetime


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
