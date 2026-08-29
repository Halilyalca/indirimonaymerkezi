# İndirim Onay Merkezi — Spec

Personel indirim talep & yönetici onay platformu (Türkçe UI).

## Roller
- **admin** (şirket sahibi): maliyet + 12 fiyat kodundaki satış fiyatı + anlık kâr marjı, Excel/CSV yükleme, talep onay/red/karşı teklif, bekleyen talep sayacı.
- **staff** (personel): sadece satış fiyatları (cost/margins API'de `null`), indirim talebi oluşturma, kendi taleplerini izleme.

## Fiyat kodları (12)
pesin, kredi_karti, taksit, uc_arti_uc (3+3), bes_tp (5TP), on_tp (10TP), onbes_tp (15TP), yirmi_tp (20TP), on_tk (10TK), onbes_tk (15TK), yirmi_tk (20TK), alti_arti_on (6+10)

## Veri modeli (backend/models/schemas.py)
- `users`: id, email, name, role, password_hash (sha256+salt)
- `sessions`: token, user_id, expires_at → httpOnly `sid` cookie
- `products`: id, sku, name, category, cost, prices{code: float}
- `discount_requests`: product bilgisi, price_code, list_price, requested_price, customer_name, reason, status (pending/approved/rejected/countered), staff_id/name, admin_note, approved_price, cost, list_margin, final_margin

## API (hepsi /api altında)
`POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `GET|POST /auth/users`
`GET /price-codes`, `GET /products`, `GET /products/{id}`, `POST /products`, `DELETE /products/{id}`, `POST /products/upload` (multipart xlsx/csv), `GET /products/template/download`
`GET /requests`, `POST /requests`, `POST /requests/{id}/decision` (approve|reject|counter), `POST /requests/mark-seen`, `GET /stats`

## Sayfalar
`/login`, `/` (panel + KPI), `/urunler` (fiyat kodu sekmeleri + tablo + indirim talebi dialogu), `/talepler` (filtre sekmeleri + onay/red/karşı teklif), `/yukleme` (admin only Excel).

## Seed
`cd /app/backend && python seed.py` — 3 kullanıcı, 18 kurumsal ürün (her ürün 12 fiyat kodu dolu).
