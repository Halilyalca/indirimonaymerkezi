"""Yönetici raporları: personel bazlı indirim etkisi + aylık seri + Excel dışa aktarma."""

import io
from collections import defaultdict
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query, Response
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
    discount_total: float  # verilen toplam indirim (₺) — kâr üzerindeki ₺ kaybına eşittir
    avg_discount_pct: float
    avg_final_margin: float | None = None
    avg_margin_loss_pct: float | None = None  # liste marjı - onaylanan marj (puan)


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
    range_start: str | None = None
    range_end: str | None = None


TR_MONTHS = [
    "Oca", "Şub", "Mar", "Nis", "May", "Haz",
    "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara",
]


def _aware(value: object) -> datetime:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc)


def _build_query(start: str | None, end: str | None, staff_id: str | None) -> dict:
    query: dict = {}
    range_filter: dict = {}
    if start:
        range_filter["$gte"] = datetime.fromisoformat(start).replace(tzinfo=timezone.utc)
    if end:
        # gün sonuna kadar dahil olsun diye bir sonraki günün başına kadar al
        end_dt = datetime.fromisoformat(end).replace(
            hour=23, minute=59, second=59, microsecond=999999, tzinfo=timezone.utc
        )
        range_filter["$lte"] = end_dt
    if range_filter:
        query["created_at"] = range_filter
    if staff_id:
        query["staff_id"] = staff_id
    return query


async def _compute_margin_report(
    start: str | None, end: str | None, staff_id: str | None
) -> MarginReport:
    """/reports/margin (JSON) ve /reports/margin/export (Excel) tarafından ortak
    kullanılan hesaplama — iki yerde aynı mantığın kopyalanmasını önler."""
    query = _build_query(start, end, staff_id)
    docs = await db.discount_requests.find(query).to_list(5000)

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
            "margin_losses": [],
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
        # Sadece personelin "müşteri kullandı" olarak onayladığı talepler gerçek bir
        # indirim/marj kaybı sayılır — onaylanıp da müşteri vazgeçtiyse rapora girmez.
        granted = (
            status in ("approved", "countered")
            and final is not None
            and d.get("usage_status") == "used"
        )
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
            if d.get("list_margin") is not None and d.get("final_margin") is not None:
                s["margin_losses"].append(float(d["list_margin"]) - float(d["final_margin"]))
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
            avg_margin_loss_pct=round(sum(v["margin_losses"]) / len(v["margin_losses"]), 2)
            if v["margin_losses"]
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
        range_start=start,
        range_end=end,
    )


@router.get("/margin", response_model=MarginReport)
async def margin_report(
    _: User = Depends(admin_user),
    start: str | None = Query(None, description="YYYY-MM-DD, dahil"),
    end: str | None = Query(None, description="YYYY-MM-DD, dahil"),
    staff_id: str | None = Query(None, description="Sadece bu personelin talepleri"),
):
    return await _compute_margin_report(start, end, staff_id)


@router.get("/margin/export")
async def export_margin_report(
    _: User = Depends(admin_user),
    start: str | None = Query(None),
    end: str | None = Query(None),
    staff_id: str | None = Query(None),
):
    from openpyxl import Workbook
    from openpyxl.styles import Font

    report = await _compute_margin_report(start, end, staff_id)

    wb = Workbook()
    ws = wb.active
    ws.title = "Personel Özeti"

    range_label = (
        f"{report.range_start or 'başlangıç'} — {report.range_end or 'bugün'}"
        if (report.range_start or report.range_end)
        else "Tüm Zamanlar"
    )
    ws.append([f"Marj Raporu — {range_label}"])
    ws["A1"].font = Font(bold=True, size=13)
    ws.append([])

    headers = [
        "Personel", "Toplam Talep", "Onaylanan", "Karşı Teklif", "Reddedilen", "Bekleyen",
        "Verilen İndirim (₺)", "Ort. İndirim (%)", "Ort. Marj (%)", "Ort. Marj Kaybı (puan)",
    ]
    ws.append(headers)
    for cell in ws[3]:
        cell.font = Font(bold=True)

    for s in report.staff:
        ws.append(
            [
                s.staff_name, s.total, s.approved, s.countered, s.rejected, s.pending,
                round(s.discount_total, 2), round(s.avg_discount_pct, 2),
                round(s.avg_final_margin, 2) if s.avg_final_margin is not None else None,
                round(s.avg_margin_loss_pct, 2) if s.avg_margin_loss_pct is not None else None,
            ]
        )

    ws.append([])
    ws.append(["TOPLAM", None, None, None, None, None, round(report.total_discount, 2),
               round(report.avg_discount_pct, 2), None, None])
    ws[f"A{ws.max_row}"].font = Font(bold=True)

    for col, width in zip("ABCDEFGHIJ", [22, 12, 11, 12, 11, 10, 18, 14, 12, 18]):
        ws.column_dimensions[col].width = width

    ws2 = wb.create_sheet("Aylık Özet")
    ws2.append(["Ay", "Talep", "Onaylanan", "Verilen İndirim (₺)", "Ort. Marj (%)"])
    for cell in ws2[1]:
        cell.font = Font(bold=True)
    for m in report.monthly:
        ws2.append(
            [m.label, m.requests, m.granted, round(m.discount_total, 2),
             round(m.avg_margin, 2) if m.avg_margin is not None else None]
        )
    for col, width in zip("ABCDE", [14, 10, 12, 18, 12]):
        ws2.column_dimensions[col].width = width

    buf = io.BytesIO()
    wb.save(buf)
    return Response(
        content=buf.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="marj-raporu.xlsx"'},
    )
