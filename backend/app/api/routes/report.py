from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.db_models import ScanRecord, User
from app.services.auth_service import get_current_user
from app.services.pdf_service import build_farmer_pdf_bytes

router = APIRouter(tags=["Farmer PDF Reports"])


class PdfReportRequest(BaseModel):
    scan_data: dict[str, Any]
    dosage_card: dict[str, Any] | None = None
    weather_guardrail: dict[str, Any] | None = None
    language: str = "en"


@router.post("/api/report/pdf")
async def generate_active_pdf(payload: PdfReportRequest):
    pdf_bytes = build_farmer_pdf_bytes(
        scan_data=payload.scan_data,
        dosage_card=payload.dosage_card,
        weather_guardrail=payload.weather_guardrail,
        language=payload.language,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="FasalRakshak-Farmer-Report.pdf"'
        },
    )


@router.get("/api/history/{scan_id}/pdf")
async def generate_history_pdf(
    scan_id: str,
    lang: str = Query(default="en"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rec = (
        db.query(ScanRecord)
        .filter(ScanRecord.id == scan_id, ScanRecord.user_id == current_user.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Scan record not found.")

    diag_meta = json.loads(rec.diagnostic_json or "{}")
    scan_data = {
        "specimen_id": diag_meta.get("specimen_id", rec.id),
        "plant_family": diag_meta.get("plant_family", ""),
        "crop_name": rec.crop_name,
        "scientific_name": rec.scientific_name,
        "overall_diagnosis": rec.overall_diagnosis,
        "confidence": rec.confidence,
        "health_score": rec.health_score,
        "lesions": diag_meta.get("lesions", []),
    }
    pdf_bytes = build_farmer_pdf_bytes(
        scan_data=scan_data,
        dosage_card=diag_meta.get("dosage_card"),
        weather_guardrail=None,
        language=lang,
        albedo_image_path=rec.albedo_path,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="FasalRakshak-{rec.id[:8]}.pdf"'
        },
    )
