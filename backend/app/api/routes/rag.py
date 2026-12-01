from __future__ import annotations

from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from pydantic import BaseModel

from app.services.rag_service import (
    get_rag_status,
    ingest_custom_document,
    query_icar_assistant,
    seed_icar_protocols,
)
from app.services.weather_service import get_spray_guardrail

router = APIRouter(tags=["ICAR RAG & Weather Guardrail"])


class RagChatRequest(BaseModel):
    question: str
    crop: str | None = None
    pathogen: str | None = None
    language: str = "en"
    lat: float | None = None
    lon: float | None = None
    weather_context: dict | None = None


@router.get("/api/rag/status")
async def rag_status():
    return get_rag_status()


@router.post("/api/rag/seed")
async def rag_seed():
    return seed_icar_protocols()


@router.post("/api/rag/ingest")
async def rag_ingest(file: UploadFile = File(...)):
    filename = file.filename or "icar-manual.txt"
    if not filename.lower().endswith((".pdf", ".txt", ".md")):
        raise HTTPException(
            status_code=400,
            detail="Only .pdf, .txt, and .md ICAR/KVK manual files are supported.",
        )
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded document is empty.")
    return ingest_custom_document(filename, content)


@router.post("/api/rag/chat")
async def rag_chat(payload: RagChatRequest):
    weather_ctx = payload.weather_context
    if weather_ctx is None:
        weather_ctx = await get_spray_guardrail(lat=payload.lat, lon=payload.lon)
    result = query_icar_assistant(
        question=payload.question,
        crop=payload.crop,
        pathogen=payload.pathogen,
        language=payload.language,
        weather_context=weather_ctx,
    )
    return {
        **result,
        "weather_context": weather_ctx,
    }


@router.get("/api/weather/spray-guardrail")
async def weather_spray_guardrail(
    lat: float | None = Query(default=None),
    lon: float | None = Query(default=None),
):
    return await get_spray_guardrail(lat=lat, lon=lon)
