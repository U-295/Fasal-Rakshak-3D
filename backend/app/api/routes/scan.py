import io
import base64
import io
import json
import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.db_models import ScanRecord, User
from app.models.diagnostics import AnalyzeLeafResponse
from app.services.auth_service import get_optional_user
from app.services.diagnostics import (
    analyze_leaf_diagnostics,
    build_non_leaf_or_low_confidence_response,
    clarify_leaf_diagnosis,
    identify_leaf_with_qwen_vision,
)
from app.services.reconstruction import reconstruct_leaf_twin

router = APIRouter(prefix="/api", tags=["Leaf Analysis"])
UPLOADS_DIR = Path(__file__).resolve().parent.parent.parent.parent / "uploads"


def _save_data_uri_png(data_uri: str, dest: Path) -> None:
    b64 = data_uri.split(",", 1)[1] if "," in data_uri else data_uri
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(base64.b64decode(b64))


class ClarifyDiagnosticsRequest(BaseModel):
    scan_data: dict[str, Any]
    answers: list[dict[str, Any]]
    language: str = "en"


@router.post(
    "/analyze-leaf",
    response_model=AnalyzeLeafResponse,
    summary="Reconstruct 3D leaf twin maps and detect lesions",
)
async def analyze_leaf(
    file: UploadFile = File(...),
    language: str = Form("en"),
    current_user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
) -> AnalyzeLeafResponse:
    """
    Accept an uploaded leaf photo or webcam snapshot, run background removal,
    Depth Anything V2 monocular depth estimation, Sobel/CLAHE vein & normal extraction,
    and multimodal lesion diagnostics. Persists to SQLite + uploads/ when authenticated.
    """
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    try:
        pil_img = Image.open(io.BytesIO(raw_bytes))
        pil_img.load()
    except (UnidentifiedImageError, Exception) as exc:
        raise HTTPException(status_code=400, detail=f"Invalid image file: {exc}") from exc

    vision = identify_leaf_with_qwen_vision(pil_img)
    if not vision.is_leaf or vision.leaf_confidence < 0.65:
        rejected = build_non_leaf_or_low_confidence_response(vision, language=language)
        return AnalyzeLeafResponse(
            scan_id=None,
            specimen_id=rejected.specimen_id,
            plant_family=rejected.plant_family,
            crop_name=rejected.crop_name,
            scientific_name=rejected.scientific_name,
            morphology_notes=rejected.morphology_notes,
            overall_diagnosis=rejected.overall_diagnosis,
            is_healthy=rejected.is_healthy,
            confidence=rejected.confidence,
            health_score=rejected.health_score,
            lesions=rejected.lesions,
            reconstruction=None,
            requires_clarification=False,
            clarification_questions=[],
            is_leaf=rejected.is_leaf,
            leaf_type=rejected.leaf_type,
            local_name=rejected.local_name,
            leaf_confidence=rejected.leaf_confidence,
            health_status=rejected.health_status,
            condition=rejected.condition,
            condition_confidence=rejected.condition_confidence,
            recommended_action=rejected.recommended_action,
            rag_citations=rejected.rag_citations,
            rag_mode=rejected.rag_mode,
            dosage_card=rejected.dosage_card,
        )

    albedo_rgba, reconstruction = reconstruct_leaf_twin(pil_img)
    diag = analyze_leaf_diagnostics(
        albedo_rgba,
        language=language,
        original_img=pil_img,
        vision=vision,
    )

    saved_scan_id: str | None = None
    if current_user is not None:
        saved_scan_id = uuid.uuid4().hex
        scan_dir = UPLOADS_DIR / str(current_user.id) / saved_scan_id
        albedo_path = scan_dir / "albedo.png"
        depth_path = scan_dir / "depth.png"
        normal_path = scan_dir / "normal.png"
        vein_path = scan_dir / "vein.png"

        _save_data_uri_png(reconstruction.albedo_rgba, albedo_path)
        _save_data_uri_png(reconstruction.depth_map, depth_path)
        _save_data_uri_png(reconstruction.normal_map, normal_path)
        _save_data_uri_png(reconstruction.vein_mask, vein_path)

        diag_json = json.dumps(
            {
                "specimen_id": diag.specimen_id,
                "plant_family": diag.plant_family,
                "morphology_notes": diag.morphology_notes,
                "is_healthy": diag.is_healthy,
                "lesions": [l.model_dump() for l in diag.lesions],
                "is_leaf": diag.is_leaf,
                "leaf_type": diag.leaf_type,
                "local_name": diag.local_name,
                "leaf_confidence": diag.leaf_confidence,
                "health_status": diag.health_status,
                "condition": diag.condition,
                "condition_confidence": diag.condition_confidence,
                "recommended_action": diag.recommended_action,
                "rag_citations": diag.rag_citations,
                "rag_mode": diag.rag_mode,
                "dosage_card": diag.dosage_card,
            },
            ensure_ascii=False,
        )

        record = ScanRecord(
            id=saved_scan_id,
            user_id=current_user.id,
            crop_name=diag.crop_name,
            scientific_name=diag.scientific_name,
            overall_diagnosis=diag.overall_diagnosis,
            confidence=float(diag.confidence),
            health_score=int(round(diag.health_score)),
            language=language,
            albedo_path=str(albedo_path),
            depth_path=str(depth_path),
            normal_path=str(normal_path),
            vein_path=str(vein_path),
            diagnostic_json=diag_json,
        )
        db.add(record)
        db.commit()

    return AnalyzeLeafResponse(
        scan_id=saved_scan_id,
        specimen_id=diag.specimen_id,
        plant_family=diag.plant_family,
        crop_name=diag.crop_name,
        scientific_name=diag.scientific_name,
        morphology_notes=diag.morphology_notes,
        overall_diagnosis=diag.overall_diagnosis,
        is_healthy=diag.is_healthy,
        confidence=diag.confidence,
        health_score=diag.health_score,
        lesions=diag.lesions,
        reconstruction=reconstruction,
        requires_clarification=diag.requires_clarification,
        clarification_questions=diag.clarification_questions,
        is_leaf=diag.is_leaf,
        leaf_type=diag.leaf_type,
        local_name=diag.local_name,
        leaf_confidence=diag.leaf_confidence,
        health_status=diag.health_status,
        condition=diag.condition,
        condition_confidence=diag.condition_confidence,
        recommended_action=diag.recommended_action,
        rag_citations=diag.rag_citations,
        rag_mode=diag.rag_mode,
        dosage_card=diag.dosage_card,
    )


@router.post(
    "/diagnostics/clarify",
    summary="Refine low-confidence diagnosis using farmer field answers",
)
async def clarify_diagnostics(payload: ClarifyDiagnosticsRequest) -> dict[str, Any]:
    return clarify_leaf_diagnosis(
        scan_data=payload.scan_data,
        answers=payload.answers,
        language=payload.language,
    )
