"""Yönetici raporları: personel bazlı indirim etkisi + aylık seri."""

from collections import defaultdict
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from lib.auth import admin_user
from lib.db import db
from models.schemas import User

router = APIRouter(prefix="/reports", tags=["reports"])


class StaffRow(BaseModel):
    staff_id: str
    staff_name: str
    total: int
    approved: int
    countered: int
    rejected: int
    pending: int
    discount_total: float  # verilen toplam indirim (₺)
    avg_discount_pct: float
    avg_final_margin: float | None = None


class MonthPoint(BaseModel):
    month: str  # 2026-08
    label: str  # Ağu 2026
    requests: int
    granted: int  # onaylanan + karşı teklif
    discount_total: float
    avg_margin: float | None = None


class MarginReport(BaseModel):
    staff: list[StaffRow] = Field(default_factory=list)
    monthly: list[MonthPoint] = Field(default_factory=list)
    total_discount: float = 0.0
    total_granted: int = 0
    avg_discount_pct: float = 0.0


TR_MONTHS = [
    "Oca", "Şub", "Mar", "Nis", "May", "Haz",
    "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara",
]


def _aware(value: object) -> datetime:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc)


@router.get("/margin", response_model=MarginReport)
async def margin_report(_: User = Depends(admin_user)):
    docs = await db.discount_requests.find().to_list(5000)

    staff_acc: dict[str, dict] = defaultdict(
        lambda: {
            "name": "",
            "total": 0,
            "approved": 0,
            "countered": 0,
            "rejected": 0,
            "pending": 0,
            "discount_total": 0.0,
            "disc_pcts": [],
            "margins": [],
        }
    )
    month_acc: dict[str, dict] = defaultdict(
        lambda: {"requests": 0, "granted": 0, "discount_total": 0.0, "margins": []}
    )

    total_discount = 0.0
    total_granted = 0
    all_pcts: list[float] = []

    for d in docs:
        status = d.get("status", "pending")
        list_price = float(d.get("list_price") or 0)
        final = d.get("approved_price")
        granted = status in ("approved", "countered") and final is not None
        discount = max(list_price - float(final), 0.0) if granted else 0.0
        pct = (discount / list_price * 100) if granted and list_price else 0.0

        s = staff_acc[d.get("staff_id", "?")]
        s["name"] = d.get("staff_name") or "—"
        s["total"] += 1
        if status in ("approved", "countered", "rejected", "pending"):
            s[status] += 1
        if granted:
            s["discount_total"] += discount
            s["disc_pcts"].append(pct)
            if d.get("final_margin") is not None:
                s["margins"].append(float(d["final_margin"]))
            total_discount += discount
            total_granted += 1
            all_pcts.append(pct)

        created = _aware(d.get("created_at"))
        key = f"{created.year}-{created.month:02d}"
        m = month_acc[key]
        m["requests"] += 1
        if granted:
            m["granted"] += 1
            m["discount_total"] += discount
            if d.get("final_margin") is not None:
                m["margins"].append(float(d["final_margin"]))

    staff_rows = [
        StaffRow(
            staff_id=sid,
            staff_name=v["name"],
            total=v["total"],
            approved=v["approved"],
            countered=v["countered"],
            rejected=v["rejected"],
            pending=v["pending"],
            discount_total=round(v["discount_total"], 2),
            avg_discount_pct=round(sum(v["disc_pcts"]) / len(v["disc_pcts"]), 2)
            if v["disc_pcts"]
            else 0.0,
            avg_final_margin=round(sum(v["margins"]) / len(v["margins"]), 2)
            if v["margins"]
            else None,
        )
        for sid, v in staff_acc.items()
    ]
    staff_rows.sort(key=lambda r: r.discount_total, reverse=True)

    monthly = []
    for key in sorted(month_acc.keys()):
        year, month = key.split("-")
        v = month_acc[key]
        monthly.append(
            MonthPoint(
                month=key,
                label=f"{TR_MONTHS[int(month) - 1]} {year}",
                requests=v["requests"],
                granted=v["granted"],
                discount_total=round(v["discount_total"], 2),
                avg_margin=round(sum(v["margins"]) / len(v["margins"]), 2)
                if v["margins"]
                else None,
            )
        )

    return MarginReport(
        staff=staff_rows,
        monthly=monthly[-12:],
        total_discount=round(total_discount, 2),
        total_granted=total_granted,
        avg_discount_pct=round(sum(all_pcts) / len(all_pcts), 2) if all_pcts else 0.0,
    )
