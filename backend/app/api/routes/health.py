import os
from fastapi import APIRouter

from app.models.diagnostics import HealthResponse
from app.services.health_service import get_system_health

router = APIRouter(prefix="/api", tags=["Health"])


@router.get("/health", response_model=HealthResponse, summary="Backend health check")
async def health_check() -> HealthResponse:
    """Verify FastAPI service availability and configuration."""
    app_name = os.getenv("APP_NAME", "FasalRakshak-3D API")
    version = os.getenv("APP_VERSION", "0.1.0")
    return get_system_health(app_name=app_name, version=version)
