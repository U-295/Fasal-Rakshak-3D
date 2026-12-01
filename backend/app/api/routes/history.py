from __future__ import annotations

import base64
import json
import shutil
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.db_models import ScanRecord, User
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/api/history", tags=["Scan History"])

UPLOADS_DIR = Path(__file__).resolve().parent.parent.parent.parent / "uploads"


def _file_to_data_uri(path_str: str) -> str:
    p = Path(path_str)
    if not p.exists():
        return ""
    raw = p.read_bytes()
    b64 = base64.b64encode(raw).decode("ascii")
    return f"data:image/png;base64,{b64}"


@router.get("")
async def list_scan_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    records = (
        db.query(ScanRecord)
        .filter(ScanRecord.user_id == current_user.id)
        .order_by(ScanRecord.created_at.desc())
        .all()
    )
    items: list[dict[str, Any]] = []
    for rec in records:
        diag_meta = json.loads(rec.diagnostic_json or "{}")
        items.append(
            {
                "id": rec.id,
                "created_at": rec.created_at.isoformat(),
                "plant_family": diag_meta.get("plant_family", ""),
                "crop_name": rec.crop_name,
                "scientific_name": rec.scientific_name,
                "overall_diagnosis": rec.overall_diagnosis,
                "confidence": rec.confidence,
                "health_score": rec.health_score,
                "language": rec.language,
                "thumbnail_url": f"/uploads/{current_user.id}/{rec.id}/albedo.png",
            }
        )
    return items


@router.get("/{scan_id}")
async def get_scan_detail(
    scan_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    rec = (
        db.query(ScanRecord)
        .filter(ScanRecord.id == scan_id, ScanRecord.user_id == current_user.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Scan record not found.")

    diag_meta = json.loads(rec.diagnostic_json or "{}")
    is_healthy = diag_meta.get("is_healthy", len(diag_meta.get("lesions", [])) == 0)
    return {
        "scan_id": rec.id,
        "specimen_id": diag_meta.get("specimen_id", rec.id),
        "plant_family": diag_meta.get("plant_family", ""),
        "morphology_notes": diag_meta.get("morphology_notes", ""),
        "crop_name": rec.crop_name,
        "scientific_name": rec.scientific_name,
        "overall_diagnosis": rec.overall_diagnosis,
        "is_healthy": is_healthy,
        "confidence": rec.confidence,
        "health_score": rec.health_score,
        "lesions": diag_meta.get("lesions", []),
        "dosage_card": diag_meta.get("dosage_card"),
        "requires_clarification": False,
        "clarification_questions": [],
        "is_leaf": diag_meta.get("is_leaf", True),
        "leaf_type": diag_meta.get("leaf_type", rec.crop_name),
        "local_name": diag_meta.get("local_name", ""),
        "leaf_confidence": diag_meta.get("leaf_confidence", round(rec.confidence / 100.0, 4)),
        "health_status": diag_meta.get("health_status", "Healthy" if is_healthy else "Diseased"),
        "condition": diag_meta.get("condition", "None" if is_healthy else rec.overall_diagnosis),
        "condition_confidence": diag_meta.get("condition_confidence", round(rec.confidence / 100.0, 4)),
        "recommended_action": diag_meta.get("recommended_action", ""),
        "rag_citations": diag_meta.get("rag_citations", []),
        "rag_mode": diag_meta.get("rag_mode", "local_fallback"),
        "reconstruction": {
            "albedo_rgba": _file_to_data_uri(rec.albedo_path),
            "depth_map": _file_to_data_uri(rec.depth_path),
            "normal_map": _file_to_data_uri(rec.normal_path),
            "vein_mask": _file_to_data_uri(rec.vein_path),
        },
    }


@router.delete("/{scan_id}")
async def delete_scan(
    scan_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    rec = (
        db.query(ScanRecord)
        .filter(ScanRecord.id == scan_id, ScanRecord.user_id == current_user.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Scan record not found.")

    scan_dir = UPLOADS_DIR / str(current_user.id) / rec.id
    if scan_dir.exists():
        shutil.rmtree(scan_dir, ignore_errors=True)

    db.delete(rec)
    db.commit()
    return {"status": "deleted", "id": scan_id}
