from __future__ import annotations

import json
import logging
import os
import re
from typing import Any

from groq import Groq

from app.services.rag_service import query_icar_assistant

logger = logging.getLogger(__name__)


def transcribe_audio_groq(
    file_bytes: bytes,
    filename: str = "voice_query.webm",
    language: str = "en",
    content_type: str = "audio/webm",
) -> dict[str, str]:
    """Transcribe uploaded audio using Groq whisper-large-v3."""
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    if not groq_key:
        raise RuntimeError(
            "GROQ_API_KEY is not configured for Whisper transcription."
        )

    lang_code = language.lower() if language.lower() in {"en", "kn", "hi"} else "en"
    client = Groq(api_key=groq_key)
    transcription = client.audio.transcriptions.create(
        model="whisper-large-v3",
        file=(
            filename or "voice_query.webm",
            file_bytes,
            content_type or "audio/webm",
        ),
        language=lang_code,
    )
    text = getattr(transcription, "text", "") or ""
    return {"transcript": text.strip(), "language": lang_code}


def _needs_rag_grounding(transcript: str) -> bool:
    t = transcript.lower()
    keywords = [
        "treat",
        "cure",
        "spray",
        "dosage",
        "dose",
        "ml",
        "liter",
        "litre",
        "acre",
        "phi",
        "harvest",
        "organic",
        "chemical",
        "fungicide",
        "medicine",
        "rain",
        "weather",
        "ಔಷಧ",
        "ಚಿಕಿತ್ಸೆ",
        "ಸಿಂಪಡಿಸ",
        "ಪ್ರಮಾಣ",
        "ಮಳೆ",
        "ದವಾ",
        "दवा",
        "उपचार",
        "छिड़काव",
        "मात्रा",
        "बारिश",
        "जैविक",
    ]
    return any(kw in t for kw in keywords)


def _fallback_voice_router(
    transcript: str,
    language: str,
    specimen_context: dict[str, Any],
    rag_result: dict[str, Any] | None,
) -> dict[str, Any]:
    t = transcript.lower()
    lang = language.lower() if language.lower() in {"en", "kn", "hi"} else "en"
    commands: list[dict[str, Any]] = []
    reply_parts: list[str] = []

    # 1. X-Ray commands
    if any(k in t for k in ["x-ray", "xray", "vascular", "vein", "ಎಕ್ಸ್", "ರೇ", "ನಾಳ", "एक्स-रे", "नस"]):
        disable = any(k in t for k in ["off", "hide", "close", "normal", "ಬೇಡ", "बंद"])
        enabled = not disable
        commands.append({"action": "SET_XRAY", "enabled": enabled})
        if lang == "kn":
            reply_parts.append(
                "ಎಕ್ಸ್-ರೇ ನಾಳ ನೋಟವನ್ನು ಆನ್ ಮಾಡಲಾಗಿದೆ." if enabled else "ಸಾಮಾನ್ಯ 3D ನೋಟಕ್ಕೆ ಹಿಂತಿರುಗಲಾಗಿದೆ."
            )
        elif lang == "hi":
            reply_parts.append(
                "एक्स-रे वैस्कुलर व्यू चालू कर दिया गया है।" if enabled else "सामान्य 3D व्यू वापस चालू किया गया है।"
            )
        else:
            reply_parts.append(
                "Activating X-Ray vascular view to inspect xylem and phloem flow."
                if enabled
                else "Returning to standard 3D botanical view."
            )

    # 2. Timeline / Day commands
    day_match = re.search(r"(?:day|ದಿನ|दिन)\s*(\d+)", t)
    if day_match or any(k in t for k in ["untreated", "treated", "ಚಿಕಿತ್ಸೆ", "उपचार", "अनुपचारित"]):
        day = int(day_match.group(1)) if day_match else 14
        day = max(0, min(14, day))
        mode = (
            "treated"
            if ("treated" in t and "untreated" not in t)
            or any(k in t for k in ["ಚಿಕಿತ್ಸೆ ಸಹಿತ", "उपचारित"])
            else "untreated"
        )
        commands.append({"action": "SET_TIMELINE", "day": day, "mode": mode})
        if lang == "kn":
            reply_parts.append(f"ದಿನ {day} ({'ಚಿಕಿತ್ಸೆ ಸಹಿತ' if mode == 'treated' else 'ಚಿಕಿತ್ಸೆ ರಹಿತ'}) ಪ್ರಗತಿಯನ್ನು ತೋರಿಸಲಾಗುತ್ತಿದೆ.")
        elif lang == "hi":
            reply_parts.append(f"दिन {day} ({'उपचारित' if mode == 'treated' else 'अनुपचारित'}) स्थिति दिखाई जा रही है।")
        else:
            reply_parts.append(f"Simulating Day {day} in {mode} mode on the 3D leaf.")

    # 3. Fly to lesion / Where is disease
    if any(k in t for k in ["where", "disease", "spot", "lesion", "zoom", "macro", "ಎಲ್ಲಿ", "ರೋಗ", "ಕಲೆ", "कहाँ", "बीमारी", "धब्बा"]):
        commands.append({"action": "FLY_TO_LESION", "lesion_index": 0})
        commands.append({"action": "EXPAND_SECTION", "section": 1})
        if lang == "kn":
            reply_parts.append("ಪ್ರಮುಖ ರೋಗದ ಕಲೆಯ ಹತ್ತಿರ 3D ಕ್ಯಾಮೆರಾವನ್ನು ಕೇಂದ್ರೀಕರಿಸಲಾಗಿದೆ.")
        elif lang == "hi":
            reply_parts.append("मुख्य रोग धब्बे पर 3D कैमरा ज़ूम किया गया है।")
        else:
            reply_parts.append("Focusing the 3D camera on the primary lesion zone.")

    # 4. Reset / Top camera presets
    if any(k in t for k in ["reset", "top", "overview", "ಮೂಲ", "ಮೇಲಿನಿಂದ", "रीसेट", "ऊपर"]):
        preset = "top" if any(k in t for k in ["top", "ಮೇಲಿನಿಂದ", "ऊपर"]) else "reset"
        commands.append({"action": "SET_CAMERA_PRESET", "preset": preset})

    # 5. RAG Treatment / Dosage response
    if rag_result is not None:
        commands.append({"action": "EXPAND_SECTION", "section": 3})
        dosage = rag_result.get("dosage_card")
        if dosage:
            if lang == "kn":
                reply_parts.append(
                    f"ICAR ಶಿಫಾರಸು: {dosage['chemical']} ({dosage['dilution_ml_per_liter']}, "
                    f"{dosage['spray_volume_liters_per_acre']}). PHI ಸುರಕ್ಷತಾ ಅವಧಿ {dosage['phi_days']} ದಿನಗಳು."
                )
            elif lang == "hi":
                reply_parts.append(
                    f"ICAR अनुशंसा: {dosage['chemical']} ({dosage['dilution_ml_per_liter']}, "
                    f"{dosage['spray_volume_liters_per_acre']}). कटाई से पहले PHI सुरक्षा अवधि {dosage['phi_days']} दिन है।"
                )
            else:
                reply_parts.append(
                    f"ICAR recommends {dosage['chemical']} at {dosage['dilution_ml_per_liter']} "
                    f"in {dosage['spray_volume_liters_per_acre']} (PHI safety: {dosage['phi_days']} days)."
                )
        else:
            reply_parts.append(rag_result.get("answer", ""))

    if not reply_parts:
        crop = specimen_context.get("crop_name", "leaf specimen")
        if lang == "kn":
            reply_parts.append(f"{crop} ಮಾದರಿಯ 3D ವಿಶ್ಲೇಷಣೆ ಸಿದ್ಧವಾಗಿದೆ. ಎಕ್ಸ್-ರೇ ಅಥವಾ ಔಷಧ ಮಾಹಿತಿಯನ್ನು ಕೇಳಿ.")
        elif lang == "hi":
            reply_parts.append(f"{crop} का 3D विश्लेषण तैयार है। आप एक्स-रे या उपचार की मात्रा पूछ सकते हैं।")
        else:
            reply_parts.append(f"3D twin ready for {crop}. Ask to inspect lesions, open X-Ray view, or check ICAR dosage.")

    return {
        "spoken_reply": " ".join(reply_parts).strip(),
        "rag_grounded": rag_result is not None,
        "commands": commands,
    }


def route_voice_command(
    transcript: str,
    language: str = "en",
    specimen_context: dict[str, Any] | None = None,
    weather_context: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """
    Interpret trilingual (EN/KN/HI & code-switched) voice commands via Groq llama-3.3-70b-versatile,
    grounding treatment questions in Pinecone ICAR/CIBRC RAG and emitting 3D viewport commands.
    """
    lang = language.lower() if language.lower() in {"en", "kn", "hi"} else "en"
    spec = specimen_context or {}
    needs_rag = _needs_rag_grounding(transcript)

    rag_result: dict[str, Any] | None = None
    if needs_rag:
        rag_result = query_icar_assistant(
            question=transcript,
            crop=spec.get("crop_name"),
            pathogen=spec.get("scientific_name") or spec.get("overall_diagnosis"),
            language=lang,
            weather_context=weather_context,
        )

    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    if not groq_key:
        return _fallback_voice_router(transcript, lang, spec, rag_result)

    try:
        lang_name = {"en": "English", "kn": "Kannada", "hi": "Hindi"}.get(lang, "English")
        rag_context_str = (
            json.dumps(
                {
                    "answer": rag_result.get("answer"),
                    "dosage_card": rag_result.get("dosage_card"),
                },
                ensure_ascii=False,
            )
            if rag_result
            else "None"
        )
        system_prompt = (
            "You are FasalRakshak-3D's Trilingual Voice-to-3D Agronomist Router. "
            "Interpret English, Kannada, Hindi, or code-switched farmer commands (e.g. 'X-Ray ತೋರಿಸಿ', 'बीमारी कहाँ है?', 'Show Day 14 untreated'). "
            f"Respond with a valid JSON object ONLY containing:\n"
            f"- spoken_reply (string): Natural, concise farmer-friendly reply strictly in {lang_name}. "
            "If ICAR RAG dosage context is provided, ground spoken_reply strictly in those verified ml/L, L/acre, and PHI numbers.\n"
            "- rag_grounded (boolean): true if ICAR RAG context was used, else false.\n"
            "- commands (array of 0 or more objects) from these exact schemas:\n"
            '  1) {"action": "FLY_TO_LESION", "lesion_index": 0}\n'
            '  2) {"action": "SET_XRAY", "enabled": true}\n'
            '  3) {"action": "SET_TIMELINE", "day": 14, "mode": "untreated"}\n'
            '  4) {"action": "SET_CAMERA_PRESET", "preset": "reset"}\n'
            '  5) {"action": "EXPAND_SECTION", "section": 3}'
        )
        user_prompt = (
            f"Farmer Transcript: {transcript}\n"
            f"Target Language: {lang_name} ({lang})\n"
            f"Specimen Context: {json.dumps(spec, ensure_ascii=False)}\n"
            f"24h Weather Context: {json.dumps(weather_context, ensure_ascii=False) if weather_context else 'None'}\n"
            f"ICAR RAG Grounding: {rag_context_str}"
        )

        client = Groq(api_key=groq_key)
        resp = client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            temperature=0.1,
            response_format={"type": "json_object"},
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        )
        parsed = json.loads((resp.choices[0].message.content or "").strip())
        return {
            "spoken_reply": str(parsed.get("spoken_reply", "")).strip()
            or _fallback_voice_router(transcript, lang, spec, rag_result)["spoken_reply"],
            "rag_grounded": bool(parsed.get("rag_grounded", rag_result is not None)),
            "commands": list(parsed.get("commands") or []),
        }
    except Exception as exc:
        logger.warning("Groq voice router failed (%s); using fallback router.", exc)
        return _fallback_voice_router(transcript, lang, spec, rag_result)
