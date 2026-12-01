from __future__ import annotations

from typing import Any

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from app.services.voice_agent import route_voice_command, transcribe_audio_groq

router = APIRouter(prefix="/api/voice", tags=["Trilingual Voice Assistant"])


class VoiceCommandRequest(BaseModel):
    transcript: str
    language: str = "en"
    specimen_context: dict[str, Any] = {}
    weather_context: dict[str, Any] | None = None


@router.post("/transcribe")
async def voice_transcribe(
    file: UploadFile = File(...),
    language: str = Form("en"),
):
    audio_bytes = await file.read()
    if not audio_bytes or len(audio_bytes) < 500:
        raise HTTPException(
            status_code=400,
            detail="No audio captured — check your active input microphone",
        )
    try:
        return transcribe_audio_groq(
            file_bytes=audio_bytes,
            filename=file.filename or "voice_query.webm",
            language=language,
            content_type=file.content_type or "audio/webm",
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Transcription failed: {exc}") from exc


@router.post("/command")
async def voice_command(payload: VoiceCommandRequest) -> dict[str, Any]:
    if not payload.transcript.strip():
        raise HTTPException(status_code=400, detail="Transcript cannot be empty.")
    return route_voice_command(
        transcript=payload.transcript,
        language=payload.language,
        specimen_context=payload.specimen_context,
        weather_context=payload.weather_context,
    )
