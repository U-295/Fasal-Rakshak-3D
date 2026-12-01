from __future__ import annotations

import base64
import io
import json
import logging
import os
import tempfile
from pathlib import Path
from typing import Any

from fpdf import FPDF
from groq import Groq

logger = logging.getLogger(__name__)


def _load_unicode_font(pdf: FPDF) -> str:
    """Load Nirmala UI (Windows Kannada/Hindi/English) or fallback to Helvetica."""
    candidates = [
        Path(r"C:\Windows\Fonts\Nirmala.ttf"),
        Path(r"C:\Windows\Fonts\Nirmala.ttc"),
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    ]
    for font_path in candidates:
        if font_path.exists():
            try:
                pdf.add_font("Nirmala", "", str(font_path))
                pdf.add_font("Nirmala", "B", str(font_path))
                return "Nirmala"
            except Exception as exc:
                logger.warning("Could not load font %s (%s)", font_path, exc)
    return "Helvetica"


def _safe_text(text: str, font_family: str) -> str:
    if font_family != "Helvetica":
        return text
    return text.encode("latin-1", errors="replace").decode("latin-1")


def _fallback_farmer_sections(
    scan_data: dict[str, Any],
    dosage_card: dict[str, Any] | None,
    weather_guardrail: dict[str, Any] | None,
    language: str,
) -> dict[str, str]:
    crop = scan_data.get("crop_name", "Crop Leaf")
    diag = scan_data.get("overall_diagnosis", "Leaf Spot")
    lesions = scan_data.get("lesions") or []
    is_healthy = bool(scan_data.get("is_healthy")) or len(lesions) == 0
    lang = (language or "en").lower()

    if is_healthy:
        if lang == "kn":
            return {
                "what_is_wrong": f"ಆರೋಗ್ಯಕರ ಬೆಳೆ — ಯಾವುದೇ ರೋಗಾಣು ಪತ್ತೆಯಾಗಿಲ್ಲ. ನಿಮ್ಮ {crop} ಎಲೆಯು ಸಂಪೂರ್ಣವಾಗಿ ಹಸಿರಾಗಿದೆ ಮತ್ತು ಆರೋಗ್ಯಕರವಾಗಿದೆ.",
                "why_it_happened": "ಸಮತೋಲಿತ ನೀರಾವರಿ ಮತ್ತು ಪೋಷಕಾಂಶ ನಿರ್ವಹಣೆಯಿಂದ ಎಲೆಯ ಆರೋಗ್ಯ ಉತ್ತಮವಾಗಿದೆ.",
                "how_to_fix": "ರಾಸಾಯನಿಕ ಸಿಂಪಡಣೆ ಅಗತ್ಯವಿಲ್ಲ. ಬೆಳಗಿನ ವೇಳೆ ನಿಯಮಿತವಾಗಿ ತೋಟ ಪರಿಶೀಲಿಸಿ ಮತ್ತು ಸಮತೋಲಿತ NPK ಪೋಷಣೆ ಮುಂದುವರಿಸಿ.",
                "harvest_rain_safety": "ರಾಸಾಯನಿಕ ಕಾಯುವ ಅವಧಿ (PHI) ಅನ್ವಯಿಸುವುದಿಲ್ಲ — ಬೆಳೆ ಕೊಯ್ಲಿಗೆ ಸಂಪೂರ್ಣ ಸುರಕ್ಷಿತವಾಗಿದೆ.",
            }
        if lang == "hi":
            return {
                "what_is_wrong": f"स्वस्थ फसल — किसी रासायनिक छिड़काव की आवश्यकता नहीं। आपकी {crop} पत्ती पूरी तरह हरी और स्वस्थ है।",
                "why_it_happened": "संतुलित सिंचाई और पोषण प्रबंधन के कारण फसल में कोई रोग दबाव नहीं है।",
                "how_to_fix": "किसी रासायनिक दवा की आवश्यकता नहीं है। सुबह नियमित निरीक्षण करें और शाम को ऊपर से सिंचाई से बचें।",
                "harvest_rain_safety": "कोई प्रतीक्षा अवधि (PHI) लागू नहीं — आपकी फसल कटाई के लिए पूरी तरह सुरक्षित है।",
            }
        return {
            "what_is_wrong": f"Healthy Crop — No Chemical Spray Needed. Your {crop} shows uniform chlorophyll and zero necrotic or chlorotic lesions.",
            "why_it_happened": "Current foliar health indicates balanced irrigation, good airflow, and low fungal spore pressure.",
            "how_to_fix": "- No chemical fungicide or pesticide required.\n- Continue routine morning scouting.\n- Avoid late-evening overhead watering and maintain balanced NPK nutrition.",
            "harvest_rain_safety": "No PHI harvest wait required — crop is completely safe for normal harvest.",
        }

    first = lesions[0] if lesions else {}

    chem = (dosage_card or {}).get("chemical", "Mancozeb 75% WP or Azoxystrobin 23% SC")
    dil = (dosage_card or {}).get("dilution_ml_per_liter", "2.0 g/L or 1.0 ml/L")
    vol = (dosage_card or {}).get("spray_volume_liters_per_acre", "200 L/acre")
    phi = (dosage_card or {}).get("phi_days", 5)
    org = (dosage_card or {}).get(
        "organic_alternative",
        "Trichoderma viride (5 g/L) + Neem oil 1500 ppm (3 ml/L).",
    )
    rain_msg = (weather_guardrail or {}).get(
        "advisory_message",
        "Check local 24-hour forecast and spray only during a dry 4-hour window.",
    )
    trigger = (first.get("why_happened") or {}).get(
        "root_trigger", "High leaf wetness and warm humid air."
    )
    pruning = ((first.get("how_to_cure") or {}).get("pruning_guidance") or [
        "Remove heavily spotted lower leaves with clean shears."
    ])[0]

    lang = (language or "en").lower()
    if lang == "kn":
        return {
            "what_is_wrong": f"ನಿಮ್ಮ {crop} ಬೆಳೆಯಲ್ಲಿ '{diag}' ರೋಗ ಕಾಣಿಸಿಕೊಂಡಿದೆ. ಎಲೆಗಳ ಮೇಲೆ ಕಲೆಗಳು ಮತ್ತು ಹಳದಿ ಅಂಚುಗಳಿವೆ.",
            "why_it_happened": f"ಕಾರಣ: {trigger}",
            "how_to_fix": f"1) ರಾಸಾಯನಿಕ ಸಿಂಪಡಣೆ: {chem} ಅನ್ನು {dil} ಪ್ರಮಾಣದಲ್ಲಿ ({vol}) ಮಿಶ್ರಣ ಮಾಡಿ ಸಿಂಪಡಿಸಿ.\n2) ಸಾವಯವ ಪರ್ಯಾಯ: {org}\n3) ಕತ್ತರಿಸುವಿಕೆ: {pruning}",
            "harvest_rain_safety": f"ಕೊಯ್ಲು ಸುರಕ್ಷತೆ (PHI): ಸಿಂಪಡಿಸಿದ ನಂತರ ಕನಿಷ್ಠ {phi} ದಿನಗಳವರೆಗೆ ಕಾಯಿ/ಬೆಳೆ ಕೊಯ್ಲು ಮಾಡಬೇಡಿ.\nಮಳೆ ಎಚ್ಚರಿಕೆ: {rain_msg}",
        }
    if lang == "hi":
        return {
            "what_is_wrong": f"आपकी {crop} फसल में '{diag}' रोग के लक्षण हैं। पत्तियों पर धब्बे और पीला घेरा दिख रहा है।",
            "why_it_happened": f"कारण: {trigger}",
            "how_to_fix": f"1) ICAR दवा छिड़काव: {chem} को {dil} की मात्रा में ({vol}) मिलाकर छिड़काव करें।\n2) जैविक उपाय: {org}\n3) छंटाई: {pruning}",
            "harvest_rain_safety": f"कटाई सुरक्षा (PHI): छिड़काव के बाद कम से कम {phi} दिन तक कटाई न करें।\nबारिश चेतावनी: {rain_msg}",
        }

    return {
        "what_is_wrong": f"Your {crop} shows signs of {diag}. Early spots can spread to nearby leaves if untreated.",
        "why_it_happened": f"Main trigger: {trigger}",
        "how_to_fix": f"- ICAR Spray: Mix {chem} at {dil} using {vol}.\n- Organic Option: {org}\n- Pruning: {pruning}",
        "harvest_rain_safety": f"- Harvest Wait (PHI): Wait at least {phi} days after spraying before harvesting.\n- 24h Rain Check: {rain_msg}",
    }


def _generate_farmer_sections(
    scan_data: dict[str, Any],
    dosage_card: dict[str, Any] | None,
    weather_guardrail: dict[str, Any] | None,
    language: str,
) -> dict[str, str]:
    lesions = scan_data.get("lesions") or []
    if bool(scan_data.get("is_healthy")) or len(lesions) == 0:
        return _fallback_farmer_sections(scan_data, dosage_card, weather_guardrail, language)

    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    if not groq_key:
        return _fallback_farmer_sections(scan_data, dosage_card, weather_guardrail, language)

    lang_name = {"en": "English", "kn": "Kannada", "hi": "Hindi"}.get(
        (language or "en").lower(), "English"
    )
    try:
        client = Groq(api_key=groq_key)
        prompt = (
            f"Rewrite this crop diagnosis into simple, jargon-free, actionable farmer bullet points strictly in {lang_name}.\n"
            f"Return a valid JSON object with exactly 4 string keys:\n"
            f"1) what_is_wrong: plain-language crop problem summary\n"
            f"2) why_it_happened: simple weather/field trigger\n"
            f"3) how_to_fix: exact ml/L dilution, L/acre spray volume, organic remedy, and pruning step\n"
            f"4) harvest_rain_safety: PHI harvest wait days + 24-hour rain spray warning\n\n"
            f"Scan Data: {json.dumps({k: scan_data.get(k) for k in ('crop_name', 'scientific_name', 'overall_diagnosis', 'health_score', 'confidence', 'lesions')}, ensure_ascii=False)}\n"
            f"Dosage Card: {json.dumps(dosage_card, ensure_ascii=False)}\n"
            f"24h Weather Guardrail: {json.dumps(weather_guardrail, ensure_ascii=False)}"
        )
        resp = client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            temperature=0.15,
            response_format={"type": "json_object"},
            messages=[{"role": "user", "content": prompt}],
        )
        parsed = json.loads((resp.choices[0].message.content or "").strip())
        if all(
            k in parsed and isinstance(parsed[k], str) and parsed[k].strip()
            for k in ("what_is_wrong", "why_it_happened", "how_to_fix", "harvest_rain_safety")
        ):
            return {
                "what_is_wrong": parsed["what_is_wrong"].strip(),
                "why_it_happened": parsed["why_it_happened"].strip(),
                "how_to_fix": parsed["how_to_fix"].strip(),
                "harvest_rain_safety": parsed["harvest_rain_safety"].strip(),
            }
    except Exception as exc:
        logger.warning("Groq PDF simplification failed (%s); using template fallback.", exc)

    return _fallback_farmer_sections(scan_data, dosage_card, weather_guardrail, language)


def build_farmer_pdf_bytes(
    scan_data: dict[str, Any],
    dosage_card: dict[str, Any] | None = None,
    weather_guardrail: dict[str, Any] | None = None,
    language: str = "en",
    albedo_image_path: str | None = None,
) -> bytes:
    """Render a clean 1-page A4 Farmer Care Report PDF using fpdf2."""
    sections = _generate_farmer_sections(scan_data, dosage_card, weather_guardrail, language)

    pdf = FPDF(orientation="P", unit="mm", format="A4")
    pdf.set_auto_page_break(auto=True, margin=12)
    pdf.add_page()
    font_family = _load_unicode_font(pdf)

    # Header Banner (#112A18 Deep Forest Green)
    pdf.set_fill_color(17, 42, 24)
    pdf.rect(0, 0, 210, 30, style="F")
    pdf.set_text_color(210, 243, 60)
    pdf.set_font(font_family, "B", 15)
    pdf.set_xy(14, 8)
    pdf.cell(0, 7, _safe_text("FASALRAKSHAK-3D  |  FARMER CARE REPORT", font_family))

    pdf.set_text_color(244, 246, 244)
    pdf.set_font(font_family, "", 9.5)
    pdf.set_xy(14, 17)
    crop_line = f"{scan_data.get('crop_name', 'Crop Specimen')}  -  {scan_data.get('overall_diagnosis', '')}"
    pdf.cell(0, 6, _safe_text(crop_line, font_family))

    # Optional Leaf Thumbnail (from disk path or base64 data URI)
    temp_img_file: str | None = None
    try:
        img_source: str | None = None
        if albedo_image_path and Path(albedo_image_path).exists():
            img_source = albedo_image_path
        else:
            recon = scan_data.get("reconstruction") or {}
            albedo_uri = recon.get("albedo_rgba", "")
            if isinstance(albedo_uri, str) and albedo_uri.startswith("data:image"):
                b64 = albedo_uri.split(",", 1)[1]
                tmp = tempfile.NamedTemporaryFile(delete=False, suffix=".png")
                tmp.write(base64.b64decode(b64))
                tmp.close()
                temp_img_file = tmp.name
                img_source = temp_img_file

        # Summary Strip + Thumbnail Row
        pdf.set_fill_color(244, 246, 244)
        pdf.rect(14, 36, 182, 34, style="F")

        if img_source:
            pdf.image(img_source, x=17, y=38, w=30, h=30)
            text_x = 52
        else:
            text_x = 18

        pdf.set_text_color(17, 42, 24)
        pdf.set_font(font_family, "B", 11)
        pdf.set_xy(text_x, 40)
        pdf.cell(0, 6, _safe_text(f"Diagnosis: {scan_data.get('overall_diagnosis', 'Leaf Analysis')}", font_family))

        pdf.set_font(font_family, "", 10)
        pdf.set_xy(text_x, 48)
        score = scan_data.get("health_score", 84)
        conf = scan_data.get("confidence", 90.0)
        pdf.cell(0, 6, _safe_text(f"Leaf Health Score: {score} / 100    |    AI Confidence: {conf}%", font_family))

        pdf.set_xy(text_x, 56)
        pdf.set_text_color(60, 80, 65)
        pdf.set_font(font_family, "", 9)
        family_str = f"Plant Family: {scan_data.get('plant_family')}  |  " if scan_data.get("plant_family") else ""
        pdf.cell(0, 5, _safe_text(f"{family_str}Scientific Name: {scan_data.get('scientific_name', '')}", font_family))

        # 4 Plain-Language Sections
        titles = {
            "en": [
                ("1. What Is Wrong", "what_is_wrong"),
                ("2. Why It Happened", "why_it_happened"),
                ("3. How to Fix & Spray (ICAR Safe Dosage)", "how_to_fix"),
                ("4. Harvest & Rain Safety", "harvest_rain_safety"),
            ],
            "kn": [
                ("1. ಬೆಳೆಗೆ ಏನಾಗಿದೆ? (What Is Wrong)", "what_is_wrong"),
                ("2. ಇದು ಏಕೆ ಬಂತು? (Why It Happened)", "why_it_happened"),
                ("3. ಚಿಕಿತ್ಸೆ ಮತ್ತು ಸಿಂಪಡಣೆ (How to Fix & Spray)", "how_to_fix"),
                ("4. ಕೊಯ್ಲು ಮತ್ತು ಮಳೆ ಸುರಕ್ಷತೆ (Harvest & Rain Safety)", "harvest_rain_safety"),
            ],
            "hi": [
                ("1. फसल में क्या समस्या है? (What Is Wrong)", "what_is_wrong"),
                ("2. यह क्यों हुआ? (Why It Happened)", "why_it_happened"),
                ("3. उपचार और छिड़काव (How to Fix & Spray)", "how_to_fix"),
                ("4. कटाई और बारिश सुरक्षा (Harvest & Rain Safety)", "harvest_rain_safety"),
            ],
        }.get((language or "en").lower(), [
            ("1. What Is Wrong", "what_is_wrong"),
            ("2. Why It Happened", "why_it_happened"),
            ("3. How to Fix & Spray (ICAR Safe Dosage)", "how_to_fix"),
            ("4. Harvest & Rain Safety", "harvest_rain_safety"),
        ])

        y_cursor = 76.0
        for heading, key in titles:
            pdf.set_xy(14, y_cursor)
            pdf.set_fill_color(24, 56, 33)
            pdf.set_text_color(210, 243, 60)
            pdf.set_font(font_family, "B", 10.5)
            pdf.cell(182, 7.5, _safe_text(f"  {heading}", font_family), fill=True, ln=1)

            pdf.set_x(14)
            pdf.set_text_color(20, 35, 24)
            pdf.set_font(font_family, "", 9.5)
            pdf.multi_cell(182, 5.5, _safe_text(sections[key], font_family), border=0)
            y_cursor = pdf.get_y() + 4.5

        # Footer
        pdf.set_y(-18)
        pdf.set_draw_color(200, 210, 202)
        pdf.line(14, pdf.get_y(), 196, pdf.get_y())
        pdf.ln(2)
        pdf.set_text_color(90, 105, 95)
        pdf.set_font(font_family, "", 8)
        pdf.cell(
            0,
            5,
            _safe_text(
                "FasalRakshak-3D • Grounded in ICAR / CIBRC Package of Practices. Always wear protective gloves & mask while spraying.",
                font_family,
            ),
            align="C",
        )

        raw_out = pdf.output(dest="S")
        return bytes(raw_out) if isinstance(raw_out, (bytes, bytearray)) else raw_out.encode("latin-1")
    finally:
        if temp_img_file and Path(temp_img_file).exists():
            try:
                Path(temp_img_file).unlink()
            except Exception:
                pass
