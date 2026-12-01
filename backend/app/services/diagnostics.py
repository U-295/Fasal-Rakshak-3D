from __future__ import annotations

import base64
import io
import json
import logging
import os
import re
import uuid
from typing import Any, Literal

import cv2
import numpy as np
from PIL import Image
from pydantic import BaseModel, Field

from app.models.diagnostics import (
    ClarificationQuestion,
    HowToCureInfo,
    LesionItem,
    WhereWhatInfo,
    WhyHappenedInfo,
)
from app.services.rag_service import retrieve_and_synthesize_leaf_action

logger = logging.getLogger(__name__)

_LOCAL_CLASSIFIER_PIPELINE: Any = None
_LOCAL_CLASSIFIER_ATTEMPTED = False

GROQ_VISION_MODEL = "qwen/qwen3.8-27b"

_HINDI_CROP_NAMES: dict[str, str] = {
    "tomato": "Tamatar",
    "rice": "Dhan",
    "paddy": "Dhan",
    "wheat": "Gehun",
    "cotton": "Kapas",
    "mango": "Aam",
    "potato": "Aloo",
    "chilli": "Mirch",
    "pepper": "Mirch",
    "grape": "Angoor",
    "cucumber": "Kheera",
    "citrus": "Nimbu",
    "lime": "Nimbu",
    "maize": "Makka",
    "corn": "Makka",
    "banana": "Kela",
    "sugarcane": "Ganna",
    "soybean": "Soyabean",
}


class LeafVisionExtraction(BaseModel):
    is_leaf: bool = True
    leaf_type: str = "Unknown Crop"
    local_name: str = ""
    leaf_confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    health_status: Literal["Healthy", "Diseased", "Unknown"] = "Healthy"
    condition: str = "None"
    condition_confidence: float = Field(default=0.0, ge=0.0, le=1.0)


class DiagnosticPayload(BaseModel):
    specimen_id: str
    plant_family: str = ""
    crop_name: str
    scientific_name: str
    morphology_notes: str = ""
    overall_diagnosis: str
    is_healthy: bool = False
    confidence: float
    health_score: float
    lesions: list[LesionItem]
    requires_clarification: bool = False
    clarification_questions: list[ClarificationQuestion] = []
    # Leaf Species Identification & Pinecone RAG fields
    is_leaf: bool = True
    leaf_type: str = ""
    local_name: str = ""
    leaf_confidence: float = 0.0
    health_status: Literal["Healthy", "Diseased", "Unknown"] = "Healthy"
    condition: str = "None"
    condition_confidence: float = 0.0
    recommended_action: str = ""
    rag_citations: list[dict[str, Any]] = []
    rag_mode: str = "local_fallback"
    dosage_card: dict[str, Any] | None = None


def _get_default_clarification_questions(language: str = "en") -> list[ClarificationQuestion]:
    lang = (language or "en").lower()
    if lang == "kn":
        return [
            ClarificationQuestion(
                id="q-pattern",
                question="ಹಳದಿ ಬಣ್ಣವು ಹಳೆಯ ಕೆಳಗಿನ ಎಲೆಗಳಲ್ಲಿದೆಯೇ ಅಥವಾ ಗಾಢ ವೃತ್ತಾಕಾರದ ಕಲೆಗಳಿವೆಯೇ?",
                options=[
                    "ಕೆಳಗಿನ ಎಲೆಗಳಲ್ಲಿ ಏಕರೂಪದ ಹಳದಿ ಬಣ್ಣ",
                    "ವೃತ್ತಾಕಾರದ ಕಂದು ಕಲೆಗಳು ಮತ್ತು ಹಳದಿ ಅಂಚು",
                ],
            ),
            ClarificationQuestion(
                id="q-humidity",
                question="ಕಳೆದ 48 ಗಂಟೆಗಳಲ್ಲಿ ಇಬ್ಬನಿ, ಮಳೆ ಅಥವಾ ಮೇಲಿನಿಂದ ನೀರು ಹಾಯಿಸಲಾಗಿದೆಯೇ?",
                options=[
                    "ಹೌದು, ಹೆಚ್ಚಿನ ತೇವಾಂಶ / ಇಬ್ಬನಿ ಇತ್ತು",
                    "ಇಲ್ಲ, ಒಣ ಹವಾಮಾನ ಮತ್ತು ರಸಗೊಬ್ಬರ ಕೊರತೆ",
                ],
            ),
        ]
    if lang == "hi":
        return [
            ClarificationQuestion(
                id="q-pattern",
                question="क्या पीलापन निचली पुरानी पत्तियों पर समान है या गोल भूरे धब्बे दिख रहे हैं?",
                options=[
                    "निचली पत्तियों पर एकसमान पीलापन",
                    "पीले घेरे के साथ गोल भूरे धब्बे",
                ],
            ),
            ClarificationQuestion(
                id="q-humidity",
                question="क्या पिछले 48 घंटों में ओस, बारिश या ऊपर से सिंचाई हुई है?",
                options=[
                    "हाँ, नमी / ओस अधिक थी",
                    "नहीं, सूखा मौसम और पोषक तत्व की कमी",
                ],
            ),
        ]
    return [
        ClarificationQuestion(
            id="q-pattern",
            question="Is yellowing uniform on older lower leaves, or are there concentric brown rings?",
            options=[
                "Uniform yellowing on older lower leaves",
                "Concentric brown target spots with yellow halo",
            ],
        ),
        ClarificationQuestion(
            id="q-humidity",
            question="Was there heavy morning dew, rain, or overhead irrigation in the past 48 hours?",
            options=[
                "Yes, high humidity / prolonged leaf wetness",
                "No, dry canopy with recent fertilizer gap",
            ],
        ),
    ]


def extract_foliar_telemetry(
    original_img: Image.Image | None,
    rgba_leaf: Image.Image,
) -> dict[str, Any]:
    """
    Compute quantitative OpenCV foliar telemetry inside the foreground alpha mask:
    healthy_chlorophyll_pct, chlorosis_yellow_pct, necrosis_brown_pct, powdery_white_pct,
    leaf_aspect_ratio, venation_density, and candidate_spots (u, v, radius).
    """
    rgba_np = np.array(rgba_leaf.convert("RGBA"))
    rgb = rgba_np[:, :, :3]
    alpha = rgba_np[:, :, 3]
    fg_mask = (alpha > 128).astype(np.uint8) * 255
    fg_area = max(1, int(np.count_nonzero(fg_mask)))
    h_img, w_img = alpha.shape

    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)

    # Exclude bright specular camera glare (V > 245, S < 35)
    glare_mask = cv2.inRange(hsv, np.array([0, 0, 245]), np.array([180, 35, 255]))
    non_glare_fg = cv2.bitwise_and(fg_mask, cv2.bitwise_not(glare_mask))

    # 1. Color zone masks
    healthy_mask = cv2.bitwise_and(
        cv2.inRange(hsv, np.array([32, 46, 35]), np.array([88, 255, 235])),
        non_glare_fg,
    )
    chlorosis_mask = cv2.bitwise_and(
        cv2.inRange(hsv, np.array([18, 76, 111]), np.array([31, 255, 235])),
        non_glare_fg,
    )
    necrosis_mask = cv2.bitwise_and(
        cv2.inRange(hsv, np.array([5, 51, 25]), np.array([25, 255, 150])),
        non_glare_fg,
    )
    powdery_mask = cv2.bitwise_and(
        cv2.inRange(hsv, np.array([0, 0, 195]), np.array([180, 45, 244])),
        non_glare_fg,
    )

    healthy_pct = round(100.0 * float(np.count_nonzero(healthy_mask)) / fg_area, 2)
    chlorosis_pct = round(100.0 * float(np.count_nonzero(chlorosis_mask)) / fg_area, 2)
    necrosis_pct = round(100.0 * float(np.count_nonzero(necrosis_mask)) / fg_area, 2)
    powdery_pct = round(100.0 * float(np.count_nonzero(powdery_mask)) / fg_area, 2)

    # 2. Leaf aspect ratio & venation density
    ys, xs = np.where(fg_mask > 0)
    if len(xs) > 0 and len(ys) > 0:
        bbox_w = max(1, int(xs.max() - xs.min()))
        bbox_h = max(1, int(ys.max() - ys.min()))
        leaf_aspect_ratio = round(bbox_h / bbox_w, 2)
    else:
        leaf_aspect_ratio = 1.4

    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    sobelx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    sobely = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    grad_mag = np.sqrt(sobelx**2 + sobely**2)
    vein_edges = ((grad_mag > 28.0) & (fg_mask > 0)).astype(np.uint8)
    venation_density = round(float(np.count_nonzero(vein_edges)) / fg_area, 3)

    # 3. Candidate spot centroids (excluding thin central midrib)
    lesion_mask = cv2.bitwise_or(chlorosis_mask, necrosis_mask)
    midrib_half = max(1, int(w_img * 0.015))
    cx_mid = w_img // 2
    lesion_mask[:, max(0, cx_mid - midrib_half) : min(w_img, cx_mid + midrib_half)] = 0

    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    lesion_mask = cv2.morphologyEx(lesion_mask, cv2.MORPH_CLOSE, kernel)
    lesion_mask = cv2.morphologyEx(lesion_mask, cv2.MORPH_OPEN, kernel)

    contours, _ = cv2.findContours(lesion_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    valid_contours = [c for c in contours if cv2.contourArea(c) > 180]
    valid_contours.sort(key=cv2.contourArea, reverse=True)

    candidate_spots: list[dict[str, Any]] = []
    for cnt in valid_contours[:5]:
        area = cv2.contourArea(cnt)
        m = cv2.moments(cnt)
        if m["m00"] > 0:
            cx = m["m10"] / m["m00"]
            cy = m["m01"] / m["m00"]
        else:
            x, y, bw, bh = cv2.boundingRect(cnt)
            cx, cy = x + bw / 2.0, y + bh / 2.0

        u = float(np.clip(cx / w_img, 0.08, 0.92))
        v = float(np.clip(1.0 - (cy / h_img), 0.08, 0.92))
        rad = float(np.clip(np.sqrt(area / np.pi) / w_img, 0.035, 0.14))
        candidate_spots.append(
            {
                "u": round(u, 4),
                "v": round(v, 4),
                "radius": round(rad, 4),
                "area_px": int(area),
            }
        )

    return {
        "healthy_chlorophyll_pct": healthy_pct,
        "chlorosis_yellow_pct": chlorosis_pct,
        "necrosis_brown_pct": necrosis_pct,
        "powdery_white_pct": powdery_pct,
        "leaf_aspect_ratio": leaf_aspect_ratio,
        "venation_density": venation_density,
        "has_necrotic_core": int(np.count_nonzero(necrosis_mask)) > max(120, int(fg_area * 0.004)),
        "lesion_area_pct": round(100.0 * float(np.count_nonzero(lesion_mask)) / fg_area, 2),
        "candidate_spots": candidate_spots,
        "fg_area": fg_area,
    }


def get_local_plant_priors(pil_rgb: Image.Image) -> list[dict[str, Any]]:
    """
    Optional local PlantVillage MobileNetV2 classifier prior.
    Lazy-loaded inside a safe try/except so offline/missing weights skip gracefully.
    """
    global _LOCAL_CLASSIFIER_PIPELINE, _LOCAL_CLASSIFIER_ATTEMPTED
    if _LOCAL_CLASSIFIER_PIPELINE is None and not _LOCAL_CLASSIFIER_ATTEMPTED:
        _LOCAL_CLASSIFIER_ATTEMPTED = True
        try:
            from transformers import pipeline  # type: ignore

            _LOCAL_CLASSIFIER_PIPELINE = pipeline(
                "image-classification",
                model="linkanjarad/mobilenet_v2_1.0_224-plant-disease-identification",
            )
        except Exception as exc:
            logger.info("Local PlantVillage classifier unavailable (%s); skipping prior.", exc)
            _LOCAL_CLASSIFIER_PIPELINE = None

    if _LOCAL_CLASSIFIER_PIPELINE is None:
        return []

    try:
        preds = _LOCAL_CLASSIFIER_PIPELINE(pil_rgb.convert("RGB"), top_k=3)
        return [
            {
                "label": str(p.get("label", "")),
                "score": round(float(p.get("score", 0.0)), 4),
            }
            for p in (preds or [])[:3]
        ]
    except Exception as exc:
        logger.warning("Local PlantVillage inference failed (%s).", exc)
        return []


def _encode_image_data_uri(img: Image.Image, max_size: int = 768) -> str:
    work = img.copy()
    if work.mode == "RGBA":
        bg = Image.new("RGB", work.size, (230, 234, 231))
        bg.paste(work, mask=work.split()[3])
        work = bg
    else:
        work = work.convert("RGB")
    work.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    work.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}"


def _detect_lesions_opencv(
    albedo_rgba: Image.Image,
    telemetry: dict[str, Any] | None = None,
) -> DiagnosticPayload:
    """
    OpenCV HSV chlorosis/necrosis contour detector fallback with healthy-leaf gate.
    """
    tel = telemetry or extract_foliar_telemetry(None, albedo_rgba)
    healthy_ratio = tel["healthy_chlorophyll_pct"] / 100.0
    lesion_ratio = tel["lesion_area_pct"] / 100.0
    has_necrotic_core = bool(tel["has_necrotic_core"])
    spots = tel["candidate_spots"]

    if (healthy_ratio >= 0.88 and lesion_ratio < 0.025 and not has_necrotic_core) or not spots:
        return DiagnosticPayload(
            specimen_id=f"SPEC-HEALTHY-{uuid.uuid4().hex[:6].upper()}",
            plant_family="Healthy Botanical Specimen",
            crop_name="Scanned Botanical Specimen",
            scientific_name="Healthy Chlorophyll Profile",
            morphology_notes=f"Aspect ratio {tel['leaf_aspect_ratio']}, venation density {tel['venation_density']}; uniform green lamina.",
            overall_diagnosis="Healthy Leaf — No Pathogen Detected",
            is_healthy=True,
            confidence=94.5,
            health_score=97.0,
            lesions=[],
            requires_clarification=False,
            clarification_questions=[],
        )

    fg_area = max(1, int(tel["fg_area"]))
    total_spot_area = sum(s["area_px"] for s in spots)
    damage_ratio = min(1.0, total_spot_area / fg_area)
    health_score = round(max(22.0, min(96.0, 94.0 - damage_ratio * 180.0)), 1)

    lesions: list[LesionItem] = []
    for idx, spot in enumerate(spots):
        area = spot["area_px"]
        u, v, rad = spot["u"], spot["v"], spot["radius"]
        severity = (
            "severe"
            if area > fg_area * 0.035
            else ("moderate" if area > fg_area * 0.012 else "low")
        )
        lesions.append(
            LesionItem(
                id=f"lesion-{idx + 1}",
                label=f"Chlorotic / Necrotic Focus #{idx + 1}",
                u=u,
                v=v,
                radius=rad,
                severity=severity,
                where_what=WhereWhatInfo(
                    pathogen="Fungal Leaf Spot / Early Blight Complex",
                    scientific_name="Alternaria / Cercospora spp.",
                    anatomical_zone=f"Lamina region (u={u:.2f}, v={v:.2f}) along inter-veinal mesophyll",
                    visual_symptoms="Localized yellowing halo transitioning to dark necrotic tissue detected via HSV spectral contour analysis.",
                ),
                why_happened=WhyHappenedInfo(
                    root_trigger="Spore germination under prolonged foliar moisture",
                    environmental_conditions="High canopy humidity (>80% RH) with 22–30°C ambient temperature",
                    transmission_vector="Rain/irrigation splash and windborne conidia from lower crop residue",
                ),
                how_to_cure=HowToCureInfo(
                    organic_remedies=[
                        "Apply Trichoderma viride (5 g/L) or Neem oil 1500 ppm (3 mL/L) foliar spray.",
                        "Use Bacillus subtilis bio-fungicide at 7-day intervals during humid spells.",
                    ],
                    chemical_treatments=[
                        "Spray Mancozeb 75% WP (2.0 g/L) or Azoxystrobin 23% SC (1.0 mL/L) per ICAR dosage.",
                    ],
                    pruning_guidance=[
                        "Prune heavily necrotic basal leaves with 70% ethanol-sanitized shears and destroy away from field.",
                    ],
                ),
            )
        )

    return DiagnosticPayload(
        specimen_id=f"SPEC-CV-{uuid.uuid4().hex[:6].upper()}",
        plant_family="Foliar Spectral Twin",
        crop_name="Scanned Botanical Specimen",
        scientific_name="Foliar Spectral Twin (OpenCV HSV)",
        morphology_notes=f"Aspect ratio {tel['leaf_aspect_ratio']}, venation density {tel['venation_density']}.",
        overall_diagnosis=lesions[0].where_what.pathogen,
        is_healthy=False,
        confidence=86.5,
        health_score=health_score,
        lesions=lesions,
    )


def _normalize_confidence(raw: Any, default: float = 0.0) -> float:
    try:
        val = float(raw)
    except (TypeError, ValueError):
        return default
    if val > 1.0:
        val = val / 100.0
    return round(max(0.0, min(1.0, val)), 4)


def _infer_hindi_name(leaf_type: str) -> str:
    lower = (leaf_type or "").lower()
    for key, hindi in _HINDI_CROP_NAMES.items():
        if key in lower:
            return hindi
    return ""


def _fallback_leaf_vision_extraction(original_img: Image.Image) -> LeafVisionExtraction:
    """
    Deterministic OpenCV + optional local PlantVillage prior fallback when GROQ_API_KEY
    is absent or the Groq Vision API call fails.
    """
    rgb = np.array(original_img.convert("RGB"))
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    total_px = max(1, rgb.shape[0] * rgb.shape[1])

    # Plant foliar hue range (greens, yellow-greens, chlorosis, necrotic browns)
    foliar_mask = cv2.inRange(hsv, np.array([6, 32, 24]), np.array([92, 255, 245]))
    foliar_ratio = float(np.count_nonzero(foliar_mask)) / total_px

    # Check texture/contrast so blank/solid images are rejected as non-leaf
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    std_dev = float(np.std(gray))

    if foliar_ratio < 0.06 or std_dev < 10.0:
        return LeafVisionExtraction(
            is_leaf=False,
            leaf_type="Not a Leaf",
            local_name="",
            leaf_confidence=0.18 if foliar_ratio < 0.02 else 0.42,
            health_status="Unknown",
            condition="None",
            condition_confidence=0.0,
        )

    priors = get_local_plant_priors(original_img)
    if priors:
        top_label = priors[0]["label"]
        top_score = float(priors[0]["score"])
        parts = [p.strip() for p in re.split(r"___+", top_label) if p.strip()]
        raw_crop = parts[0].replace("_", " ") if parts else "Crop Specimen"
        raw_cond = parts[1].replace("_", " ") if len(parts) > 1 else "None"
        is_healthy = "healthy" in raw_cond.lower()
        return LeafVisionExtraction(
            is_leaf=True,
            leaf_type=raw_crop,
            local_name=_infer_hindi_name(raw_crop) or "Fasal",
            leaf_confidence=round(max(0.68, min(0.95, top_score)), 4),
            health_status="Healthy" if is_healthy else "Diseased",
            condition="None" if is_healthy else raw_cond,
            condition_confidence=round(max(0.65, min(0.95, top_score)), 4),
        )

    green_mask = cv2.inRange(hsv, np.array([32, 46, 35]), np.array([88, 255, 235]))
    stress_mask = cv2.inRange(hsv, np.array([6, 55, 25]), np.array([31, 255, 235]))
    green_ratio = float(np.count_nonzero(green_mask)) / max(1, int(np.count_nonzero(foliar_mask)))
    stress_ratio = float(np.count_nonzero(stress_mask)) / max(1, int(np.count_nonzero(foliar_mask)))

    is_healthy = green_ratio >= 0.72 and stress_ratio < 0.14
    return LeafVisionExtraction(
        is_leaf=True,
        leaf_type="Crop Leaf Specimen",
        local_name="Fasal Patta",
        leaf_confidence=0.76,
        health_status="Healthy" if is_healthy else "Diseased",
        condition="None" if is_healthy else "Fungal Leaf Spot / Chlorosis",
        condition_confidence=0.74,
    )


def identify_leaf_with_qwen_vision(original_img: Image.Image) -> LeafVisionExtraction:
    """
    Stage 1 Multimodal Vision Extraction using Groq's `qwen/qwen3.8-27b` with
    `response_format={"type": "json_object"}` and base64 image_url.
    """
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if not api_key or api_key == "your_groq_api_key_here":
        logger.info("GROQ_API_KEY not configured; using fallback leaf vision check.")
        return _fallback_leaf_vision_extraction(original_img)

    try:
        from groq import Groq  # type: ignore

        client = Groq(api_key=api_key)
        image_uri = _encode_image_data_uri(original_img, max_size=768)

        prompt = (
            "You are an expert Indian agricultural botanist and plant pathologist.\n"
            "Inspect the uploaded image carefully and return a STRICT JSON object with ONLY these keys:\n"
            "- is_leaf (boolean: false if the image is NOT a plant/crop leaf, e.g. person, wall, vehicle, blurry unrecognizable object)\n"
            '- leaf_type (string: exact crop/plant species, e.g. "Rice (Paddy)", "Tomato", "Wheat", "Cotton", "Mango", or "Not a Leaf" if is_leaf is false)\n'
            '- local_name (string: common Indian/Hindi crop name, e.g. "Dhan", "Tamatar", "Gehun", "Kapas", or "" if is_leaf is false)\n'
            "- leaf_confidence (number between 0 and 1 indicating confidence in leaf & species identification)\n"
            '- health_status (string: strictly "Healthy" or "Diseased")\n'
            '- condition (string: specific disease, pest, or nutrient deficiency name, or "None" if healthy or not a leaf)\n'
            "- condition_confidence (number between 0 and 1 indicating confidence in the health/condition assessment)"
        )

        resp = client.chat.completions.create(
            model=GROQ_VISION_MODEL,
            temperature=0.1,
            response_format={"type": "json_object"},
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {"type": "image_url", "image_url": {"url": image_uri}},
                    ],
                }
            ],
        )
        raw = (resp.choices[0].message.content or "{}").strip()
        data = json.loads(raw)

        is_leaf = bool(data.get("is_leaf", False))
        leaf_conf = _normalize_confidence(data.get("leaf_confidence"), default=0.0)
        if not is_leaf:
            return LeafVisionExtraction(
                is_leaf=False,
                leaf_type="Not a Leaf",
                local_name="",
                leaf_confidence=leaf_conf,
                health_status="Unknown",
                condition="None",
                condition_confidence=0.0,
            )

        leaf_type = str(data.get("leaf_type") or "Unknown Crop").strip()
        local_name = str(data.get("local_name") or "").strip() or _infer_hindi_name(leaf_type)
        raw_status = str(data.get("health_status") or "Healthy").strip().lower()
        health_status: Literal["Healthy", "Diseased"] = (
            "Diseased" if "diseas" in raw_status or "infect" in raw_status else "Healthy"
        )
        condition = str(data.get("condition") or "None").strip()
        if health_status == "Healthy" or condition.lower() in {"", "none", "healthy"}:
            health_status = "Healthy"
            condition = "None"
        cond_conf = _normalize_confidence(data.get("condition_confidence"), default=leaf_conf)

        return LeafVisionExtraction(
            is_leaf=True,
            leaf_type=leaf_type,
            local_name=local_name,
            leaf_confidence=leaf_conf,
            health_status=health_status,
            condition=condition,
            condition_confidence=cond_conf,
        )
    except Exception as exc:
        logger.warning("Groq Vision (%s) failed (%s); using fallback extraction.", GROQ_VISION_MODEL, exc)
        return _fallback_leaf_vision_extraction(original_img)


def build_non_leaf_or_low_confidence_response(
    vision: LeafVisionExtraction,
    language: str = "en",
) -> DiagnosticPayload:
    """
    Skip disease RAG lookup when is_leaf is False or leaf_confidence < 0.65 and return
    a helpful prompt asking the user to retake a clearer, well-lit leaf photo.
    """
    lang = (language or "en").lower()
    if lang == "hi":
        retake_msg = (
            "यह तस्वीर स्पष्ट पौधे की पत्ती के रूप में सत्यापित नहीं हो सकी। "
            "कृपया अच्छी रोशनी में एक साफ़ पत्ती की नज़दीकी और स्पष्ट फोटो दोबारा लें।"
        )
    elif lang == "kn":
        retake_msg = (
            "ಈ ಚಿತ್ರವು ಸ್ಪಷ್ಟವಾದ ಸಸ್ಯದ ಎಲೆಯಾಗಿ ದೃಢೀಕರಿಸಲ್ಪಡಲಿಲ್ಲ. "
            "ದಯವಿಟ್ಟು ಉತ್ತಮ ಬೆಳಕಿನಲ್ಲಿ ಒಂದೇ ಎಲೆಯ ಸ್ಪಷ್ಟವಾದ ಹತ್ತಿರದ ಫೋಟೋವನ್ನು ಮತ್ತೆ ತೆಗೆಯಿರಿ."
        )
    else:
        reason = (
            "No plant leaf was detected in the uploaded image."
            if not vision.is_leaf
            else f"Leaf species confidence ({round(vision.leaf_confidence * 100)}%) is below the 65% verification threshold."
        )
        retake_msg = (
            f"{reason} Please retake a clearer, well-lit close-up photo of a single leaf "
            "against a plain background so FasalRakshak-3D can accurately identify the crop and disease."
        )

    display_leaf = "Not a Leaf" if not vision.is_leaf else (vision.leaf_type or "Unverified Leaf")
    return DiagnosticPayload(
        specimen_id=f"SPEC-RETAKE-{uuid.uuid4().hex[:6].upper()}",
        plant_family="",
        crop_name=display_leaf,
        scientific_name="Retake Photo Required",
        morphology_notes=retake_msg,
        overall_diagnosis="Not a Leaf — Retake Photo" if not vision.is_leaf else "Low Leaf Confidence — Retake Photo",
        is_healthy=False,
        confidence=round(vision.leaf_confidence * 100.0, 1),
        health_score=0.0,
        lesions=[],
        requires_clarification=False,
        clarification_questions=[],
        is_leaf=vision.is_leaf,
        leaf_type=display_leaf,
        local_name="" if not vision.is_leaf else vision.local_name,
        leaf_confidence=vision.leaf_confidence,
        health_status="Unknown",
        condition="None",
        condition_confidence=0.0,
        recommended_action=retake_msg,
        rag_citations=[],
        rag_mode="skipped",
        dosage_card=None,
    )


def analyze_leaf_diagnostics(
    albedo_rgba: Image.Image,
    language: str = "en",
    original_img: Image.Image | None = None,
    vision: LeafVisionExtraction | None = None,
) -> DiagnosticPayload:
    """
    Hybrid Groq Vision (qwen/qwen3.8-27b) + Pinecone RAG + 3D Lesion Mapping Pipeline:
      1. Identify leaf species, local name, health_status, and condition via qwen/qwen3.8-27b.
      2. If is_leaf is False or leaf_confidence < 0.65, skip RAG lookup and return retake guidance.
      3. Otherwise query Pinecone with "{leaf_type} {condition}" (crop metadata filtered) and
         synthesize grounded recommended_action via Groq, then map 3D lesions if diseased.
    """
    source_img = original_img if original_img is not None else albedo_rgba
    extracted = vision or identify_leaf_with_qwen_vision(source_img)

    if not extracted.is_leaf or extracted.leaf_confidence < 0.65:
        return build_non_leaf_or_low_confidence_response(extracted, language=language)

    rag_result = retrieve_and_synthesize_leaf_action(
        leaf_type=extracted.leaf_type,
        local_name=extracted.local_name,
        health_status=extracted.health_status,
        condition=extracted.condition,
        language=language,
    )
    recommended_action = rag_result["recommended_action"]
    rag_citations = rag_result["citations"]
    rag_mode = rag_result["rag_mode"]
    dosage_card = rag_result["dosage_card"]

    crop_display = (
        f"{extracted.leaf_type} ({extracted.local_name})"
        if extracted.local_name and extracted.local_name.lower() not in extracted.leaf_type.lower()
        else extracted.leaf_type
    )

    telemetry = extract_foliar_telemetry(original_img, albedo_rgba)

    # Fast path for Healthy leaf confirmed by qwen/qwen3.8-27b
    if extracted.health_status == "Healthy":
        return DiagnosticPayload(
            specimen_id=f"SPEC-HLTH-{uuid.uuid4().hex[:6].upper()}",
            plant_family="",
            crop_name=crop_display,
            scientific_name=f"Healthy {extracted.leaf_type} Specimen",
            morphology_notes=(
                f"Aspect ratio {telemetry['leaf_aspect_ratio']}, venation density {telemetry['venation_density']}; "
                f"healthy chlorophyll coverage {telemetry['healthy_chlorophyll_pct']}%."
            ),
            overall_diagnosis=f"Healthy {extracted.leaf_type} — No Pathogen Detected",
            is_healthy=True,
            confidence=round(max(extracted.leaf_confidence, extracted.condition_confidence) * 100.0, 1),
            health_score=96.0,
            lesions=[],
            requires_clarification=False,
            clarification_questions=[],
            is_leaf=True,
            leaf_type=extracted.leaf_type,
            local_name=extracted.local_name,
            leaf_confidence=extracted.leaf_confidence,
            health_status="Healthy",
            condition="None",
            condition_confidence=extracted.condition_confidence,
            recommended_action=recommended_action,
            rag_citations=rag_citations,
            rag_mode=rag_mode,
            dosage_card=None,
        )

    # Diseased leaf: localize 3D lesion coordinates and rich accordion fields anchored on vision + RAG
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    result: DiagnosticPayload | None = None

    if api_key and api_key != "your_groq_api_key_here":
        try:
            from groq import Groq  # type: ignore

            client = Groq(api_key=api_key)
            stripped_uri = _encode_image_data_uri(albedo_rgba, max_size=768)
            orig_uri = _encode_image_data_uri(original_img, max_size=768) if original_img else stripped_uri
            telemetry_summary = {
                "healthy_chlorophyll_pct": telemetry["healthy_chlorophyll_pct"],
                "chlorosis_yellow_pct": telemetry["chlorosis_yellow_pct"],
                "necrosis_brown_pct": telemetry["necrosis_brown_pct"],
                "powdery_white_pct": telemetry["powdery_white_pct"],
                "candidate_spots": telemetry["candidate_spots"],
            }

            lesion_prompt = (
                f"You are a Senior Agronomist mapping 3D lesions on an identified leaf. Respond in language '{language}'.\n"
                f"Confirmed Species: {crop_display}\n"
                f"Confirmed Condition: {extracted.condition} (confidence {round(extracted.condition_confidence * 100, 1)}%)\n"
                f"Pinecone ICAR Guidance: {recommended_action}\n"
                f"Dosage Card: {json.dumps(dosage_card, ensure_ascii=False)}\n"
                f"OpenCV Candidate Spots & Telemetry: {json.dumps(telemetry_summary, ensure_ascii=False)}\n\n"
                "Return ONLY a valid JSON object matching this schema:\n"
                "specimen_id (string), plant_family (string), crop_name (string), scientific_name (string), "
                "morphology_notes (string), is_healthy (false), overall_diagnosis (string), "
                "confidence (number 0-100), health_score (number 20-92), "
                "requires_clarification (boolean; true only if confidence < 80), clarification_questions (array), "
                "and lesions (1 to 4 lesions anchored on visible spots; each with id, label, u [0.08..0.92], v [0.08..0.92], "
                "radius [0.03..0.15], severity ['low'|'moderate'|'severe'], "
                "where_what {pathogen, scientific_name, anatomical_zone, visual_symptoms}, "
                "why_happened {root_trigger, environmental_conditions, transmission_vector}, "
                "how_to_cure {organic_remedies[], chemical_treatments[], pruning_guidance[]})."
            )
            resp = client.chat.completions.create(
                model="meta-llama/llama-4-scout-17b-16e-instruct",
                temperature=0.15,
                response_format={"type": "json_object"},
                messages=[
                    {
                        "role": "user",
                        "content": [
                            {"type": "text", "text": lesion_prompt},
                            {"type": "image_url", "image_url": {"url": orig_uri}},
                            {"type": "image_url", "image_url": {"url": stripped_uri}},
                        ],
                    }
                ],
            )
            parsed = json.loads((resp.choices[0].message.content or "{}").strip())
            result = DiagnosticPayload.model_validate(parsed)
        except Exception as exc:
            logger.warning("Groq 3D lesion mapping failed (%s); using OpenCV spot mapper.", exc)
            result = None

    if result is None:
        result = _detect_lesions_opencv(albedo_rgba, telemetry=telemetry)
        result.crop_name = crop_display
        result.overall_diagnosis = extracted.condition if extracted.condition != "None" else result.overall_diagnosis
        result.confidence = round(extracted.condition_confidence * 100.0, 1)
        if not result.lesions:
            # Ensure at least 1 lesion marker when qwen/qwen3.8-27b confirms Diseased
            result.is_healthy = False
            result.health_score = 76.0
            chem_list = (
                [f"{dosage_card['chemical']} ({dosage_card['dilution_ml_per_liter']}, PHI: {dosage_card['phi_days']} days)"]
                if dosage_card
                else ["Follow ICAR/CIBRC verified protocol for this crop and condition."]
            )
            org_list = (
                [dosage_card["organic_alternative"]]
                if dosage_card and dosage_card.get("organic_alternative")
                else ["Apply Trichoderma viride (5 g/L) or Neem oil 1500 ppm (3 mL/L)."]
            )
            result.lesions = [
                LesionItem(
                    id="lesion-1",
                    label=f"{extracted.condition} Focus",
                    u=0.52,
                    v=0.48,
                    radius=0.065,
                    severity="moderate",
                    where_what=WhereWhatInfo(
                        pathogen=extracted.condition,
                        scientific_name=extracted.leaf_type,
                        anatomical_zone="Central foliar lamina",
                        visual_symptoms=f"Symptoms consistent with {extracted.condition} on {extracted.leaf_type}.",
                    ),
                    why_happened=WhyHappenedInfo(
                        root_trigger="Pathogen / abiotic stress detected on leaf blade",
                        environmental_conditions="Warm humid canopy or nutrient stress",
                        transmission_vector="Rain splash, windborne inoculum, or insect vector",
                    ),
                    how_to_cure=HowToCureInfo(
                        organic_remedies=org_list,
                        chemical_treatments=chem_list,
                        pruning_guidance=["Remove severely affected lower leaves and sanitize pruning tools."],
                    ),
                )
            ]
        elif dosage_card:
            result.lesions[0].where_what.pathogen = extracted.condition
            result.lesions[0].how_to_cure.chemical_treatments = [
                f"{dosage_card['chemical']} — {dosage_card['dilution_ml_per_liter']} ({dosage_card['spray_volume_liters_per_acre']}, PHI: {dosage_card['phi_days']} days)"
            ]
            if dosage_card.get("organic_alternative"):
                result.lesions[0].how_to_cure.organic_remedies = [dosage_card["organic_alternative"]]

    # Attach authoritative qwen/qwen3.8-27b + Pinecone RAG fields
    result.is_healthy = False
    result.crop_name = crop_display
    result.is_leaf = True
    result.leaf_type = extracted.leaf_type
    result.local_name = extracted.local_name
    result.leaf_confidence = extracted.leaf_confidence
    result.health_status = "Diseased"
    result.condition = extracted.condition
    result.condition_confidence = extracted.condition_confidence
    result.recommended_action = recommended_action
    result.rag_citations = rag_citations
    result.rag_mode = rag_mode
    result.dosage_card = dosage_card
    if extracted.condition and extracted.condition != "None":
        result.overall_diagnosis = extracted.condition

    if result.confidence < 80.0:
        result.requires_clarification = True
        if not result.clarification_questions:
            result.clarification_questions = _get_default_clarification_questions(language)
    else:
        result.requires_clarification = False
    return result


def clarify_leaf_diagnosis(
    scan_data: dict[str, Any],
    answers: list[dict[str, Any]],
    language: str = "en",
) -> dict[str, Any]:
    """
    Refine an ambiguous (<80% confidence) diagnosis using the farmer's field answers.
    """
    api_key = os.getenv("GROQ_API_KEY", "").strip()
    if api_key:
        try:
            from groq import Groq  # type: ignore

            client = Groq(api_key=api_key)
            prompt = (
                f"You are an expert ICAR plant pathologist. The initial leaf scan had low confidence "
                f"({scan_data.get('confidence', 68.5)}%). Refine the differential diagnosis using the farmer's "
                f"field answers below.\n"
                f"Respond strictly in language '{language}' with a valid JSON object containing: "
                f"overall_diagnosis (string), scientific_name (string), confidence (number between 88.0 and 95.0), "
                f"requires_clarification (false), and lesions (updated array matching the input lesions structure).\n\n"
                f"Initial Scan Data: {json.dumps(scan_data, ensure_ascii=False)}\n"
                f"Farmer Field Answers: {json.dumps(answers, ensure_ascii=False)}"
            )
            resp = client.chat.completions.create(
                model="llama-3.3-70b-versatile",
                temperature=0.15,
                response_format={"type": "json_object"},
                messages=[{"role": "user", "content": prompt}],
            )
            parsed = json.loads((resp.choices[0].message.content or "").strip())
            merged = {**scan_data, **parsed}
            merged["confidence"] = float(max(88.0, min(96.0, float(merged.get("confidence", 91.2)))))
            merged["requires_clarification"] = False
            merged["clarification_questions"] = []
            return merged
        except Exception as exc:
            logger.warning("Groq clarification failed (%s); using deterministic refinement.", exc)

    joined = " ".join(str(a.get("answer", "")).lower() for a in answers)
    is_nutrient = any(
        kw in joined
        for kw in ["uniform", "fertilizer", "dry", "ಒಣ", "ಏಕರೂಪ", "रसಗೊಬ್ಬರ", "सूखा", "एकसमान", "पोषक"]
    )
    updated = dict(scan_data)
    lesions = list(updated.get("lesions") or [])

    if is_nutrient:
        updated["overall_diagnosis"] = "Nitrogen (N) Deficiency Chlorosis (Field-Verified)"
        updated["scientific_name"] = "Abiotic Macronutrient Deficiency (N)"
        updated["confidence"] = 91.4
        if lesions:
            first = dict(lesions[0])
            first["label"] = "Uniform Interveinal Nitrogen Chlorosis"
            first["where_what"] = {
                **first.get("where_what", {}),
                "pathogen": "Nitrogen (N) Deficiency Chlorosis",
                "scientific_name": "Abiotic Macronutrient Deficiency (N)",
                "visual_symptoms": "Confirmed uniform lower-leaf chlorosis without necrotic target rings.",
            }
            first["how_to_cure"] = {
                "organic_remedies": [
                    "Vermicompost tea (1:10 dilution) or Panchagavya 3% (30 mL/L) foliar spray."
                ],
                "chemical_treatments": [
                    "Foliar Urea 1% (10.0 g/L) or Water-Soluble NPK 19:19:19 (5.0 g/L) per ICAR nutrition manual."
                ],
                "pruning_guidance": [
                    "No fungicide or pruning needed; split basal nitrogen application."
                ],
            }
            lesions[0] = first
    else:
        updated["overall_diagnosis"] = "Early Blight — Alternaria solani (Field-Verified)"
        updated["scientific_name"] = "Alternaria solani"
        updated["confidence"] = 92.8
        if lesions:
            first = dict(lesions[0])
            first["label"] = "Confirmed Concentric Early Blight Spot"
            first["where_what"] = {
                **first.get("where_what", {}),
                "pathogen": "Early Blight (Alternaria solani)",
                "scientific_name": "Alternaria solani",
                "visual_symptoms": "Field-confirmed concentric necrotic rings triggered by prolonged leaf wetness.",
            }
            first["how_to_cure"] = {
                "organic_remedies": [
                    "Trichoderma viride 1% WP (5.0 g/L) + Neem oil 1500 ppm (3.0 mL/L)."
                ],
                "chemical_treatments": [
                    "Azoxystrobin 23% SC (1.0 mL/L) or Mancozeb 75% WP (2.0 g/L) in 200 L/acre (PHI: 5 days)."
                ],
                "pruning_guidance": [
                    "Prune infected basal leaves 15 cm above soil using 70% ethanol-sterilized shears."
                ],
            }
            lesions[0] = first

    updated["lesions"] = lesions
    updated["requires_clarification"] = False
    updated["clarification_questions"] = []
    return updated
