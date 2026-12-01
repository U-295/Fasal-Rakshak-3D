from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel

from app.services.outbreak_service import (
    add_outbreak_report,
    get_outbreak_radar,
    simulate_outbreak_cluster,
)

router = APIRouter(prefix="/api/outbreak", tags=["KVK Outbreak Radar"])


class OutbreakReportRequest(BaseModel):
    lat: float
    lon: float
    crop: str
    pathogen: str
    scientific_name: str = ""
    severity: str = "moderate"
    confidence: float = 90.0


class SimulateClusterRequest(BaseModel):
    lat: float | None = None
    lon: float | None = None
    crop: str | None = None
    pathogen: str | None = None


@router.get("/radar")
async def outbreak_radar() -> dict[str, Any]:
    return get_outbreak_radar(use_llm=False)


@router.post("/report")
async def outbreak_report(payload: OutbreakReportRequest) -> dict[str, Any]:
    return add_outbreak_report(
        lat=payload.lat,
        lon=payload.lon,
        crop=payload.crop,
        pathogen=payload.pathogen,
        scientific_name=payload.scientific_name or payload.pathogen,
        severity=payload.severity,
        confidence=payload.confidence,
    )


@router.post("/simulate-cluster")
async def outbreak_simulate_cluster(
    payload: SimulateClusterRequest | None = None,
) -> dict[str, Any]:
    p = payload or SimulateClusterRequest()
    return simulate_outbreak_cluster(
        lat=p.lat,
        lon=p.lon,
        crop=p.crop,
        pathogen=p.pathogen,
    )
