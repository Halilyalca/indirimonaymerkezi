"""Idempotent seed: yönetici + personel hesapları ve 18 kurumsal ürün.

Çalıştırma: cd /app/backend && python seed.py
"""

import asyncio
from datetime import datetime, timezone

from lib.auth import hash_password
from lib.db import db
from lib.pricing import CODE_KEYS
from models.schemas import Product, User

# (ad soyad, rol, şube no, departman, şifre)
USERS = [
    ("halil.yalca", "admin", None, None, "Elam2023+"),
    ("Ayşe Demir", "staff", "1", "beyaz_esya", "Staff123!"),
    ("Mehmet Kaya", "staff", "1", "televizyon", "Staff123!"),
]

# (sku, ad, kategori, maliyet, peşin fiyat)
PRODUCTS = [
    ("MKN-1001", "Endüstriyel Darbeli Matkap 1500W", "El Aletleri", 4200, 5900),
    ("MKN-1002", "Profesyonel Avuç Taşlama 2400W", "El Aletleri", 3100, 4350),
    ("JEN-2001", "Dizel Jeneratör 15 kVA", "Enerji", 128000, 168000),
    ("JEN-2002", "Dizel Jeneratör 30 kVA", "Enerji", 214000, 279000),
    ("KMP-3001", "Vidalı Hava Kompresörü 7.5 kW", "Kompresör", 86000, 112000),
    ("KMP-3002", "Pistonlu Kompresör 200 lt", "Kompresör", 21500, 28900),
    ("LZR-4001", "Fiber Lazer Kesim Makinesi 1kW", "Metal İşleme", 795000, 985000),
    ("LZR-4002", "CNC Plazma Kesim Masası", "Metal İşleme", 412000, 529000),
    ("FRK-5001", "Akülü Transpalet 1.5 Ton", "İstifleme", 96000, 124500),
    ("FRK-5002", "Dizel Forklift 3 Ton", "İstifleme", 640000, 815000),
    ("KYN-6001", "İnverter Kaynak Makinesi 250A", "Kaynak", 7400, 9950),
    ("KYN-6002", "MIG/MAG Gazaltı Kaynak 350A", "Kaynak", 28900, 37500),
    ("HDR-7001", "Hidrolik Abkant Pres 100 Ton", "Metal İşleme", 528000, 679000),
    ("HDR-7002", "Hidrolik Giyotin Makas 3m", "Metal İşleme", 468000, 596000),
    ("TRN-8001", "Universal Torna Tezgahı 1500mm", "Talaşlı İmalat", 172000, 224000),
    ("TRN-8002", "CNC Dik İşleme Merkezi", "Talaşlı İmalat", 1240000, 1585000),
    ("PMP-9001", "Santrifüj Su Pompası 7.5 kW", "Pompa", 18400, 24600),
    ("PMP-9002", "Yüksek Basınçlı Yıkama Makinesi", "Temizlik", 12200, 16400),
]

# fiyat kodu -> peşin fiyat üzerine çarpan (yalnızca demo ürünler için; gerçek fiyatlar
# Excel yüklemesiyle gelecek)
MULTIPLIERS = {
    "ps": 1.0,
    "kk_taksit": 1.03,
    "uc_arti_uc": 1.09,
    "bes_tp1": 1.11,
    "on_tp1": 1.15,
    "on_taksit": 1.13,
    "onbes_tp1": 1.19,
    "onbes_taksit": 1.17,
    "yirmi_tp2": 1.24,
    "yirmi_tk": 1.22,
    "alti_arti_on": 1.2,
    "pesin": 1.0,
}


async def main() -> None:
    await db.products.create_index("sku", unique=True)

    for name, role, branch_no, department, password in USERS:
        if await db.users.find_one({"name": name}):
            continue
        user = User(
            name=name,
            role=role,  # type: ignore[arg-type]
            branch_no=branch_no,
            department=department,  # type: ignore[arg-type]
            status="active",
        )
        await db.users.insert_one({**user.model_dump(), "password_hash": hash_password(password)})
        print(f"kullanıcı eklendi: {name} / {password}")

    for sku, name, category, cost, base in PRODUCTS:
        prices = {k: round(base * MULTIPLIERS[k], 2) for k in CODE_KEYS}
        doc = {
            "sku": sku,
            "name": name,
            "category": category,
            "cost": float(cost),
            "prices": prices,
            "updated_at": datetime.now(timezone.utc),
        }
        existing = await db.products.find_one({"sku": sku})
        if existing:
            await db.products.update_one({"sku": sku}, {"$set": doc})
        else:
            prod = Product(**{**doc, "margins": None})
            await db.products.insert_one({**prod.model_dump(), "cost": float(cost)})

    print(f"ürün sayısı: {await db.products.count_documents({})}")


if __name__ == "__main__":
    asyncio.run(main())
