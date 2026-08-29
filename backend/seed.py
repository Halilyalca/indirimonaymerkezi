"""Idempotent seed: yönetici + personel hesapları ve 18 kurumsal ürün.

Çalıştırma: cd /app/backend && python seed.py
"""

import asyncio
from datetime import datetime, timezone

from lib.auth import hash_password
from lib.db import db
from lib.pricing import CODE_KEYS
from models.schemas import Product, User

USERS = [
    ("patron@firma.com", "Ahmet Yılmaz", "admin", "Admin123!"),
    ("ayse@firma.com", "Ayşe Demir", "staff", "Staff123!"),
    ("mehmet@firma.com", "Mehmet Kaya", "staff", "Staff123!"),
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

# fiyat kodu -> peşin fiyat üzerine çarpan
MULTIPLIERS = {
    "pesin": 1.0,
    "kredi_karti": 1.03,
    "taksit": 1.07,
    "uc_arti_uc": 1.09,
    "bes_tp": 1.11,
    "on_tp": 1.15,
    "onbes_tp": 1.19,
    "yirmi_tp": 1.24,
    "on_tk": 1.13,
    "onbes_tk": 1.17,
    "yirmi_tk": 1.22,
    "alti_arti_on": 1.2,
}


async def main() -> None:
    await db.users.create_index("email", unique=True)
    await db.products.create_index("sku", unique=True)

    for email, name, role, password in USERS:
        if await db.users.find_one({"email": email}):
            continue
        user = User(email=email, name=name, role=role)  # type: ignore[arg-type]
        await db.users.insert_one({**user.model_dump(), "password_hash": hash_password(password)})
        print(f"kullanıcı eklendi: {email} / {password}")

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
