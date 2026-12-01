import logging
import os
from pathlib import Path
from dotenv import load_dotenv

# Load .env before importing routes/services so API keys are available at import time
load_dotenv()

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.routes.auth import router as auth_router
from app.api.routes.health import router as health_router
from app.api.routes.history import router as history_router
from app.api.routes.outbreak import router as outbreak_router
from app.api.routes.rag import router as rag_router
from app.api.routes.report import router as report_router
from app.api.routes.scan import router as scan_router
from app.api.routes.voice import router as voice_router
from app.database import Base, SessionLocal, engine
from app.models import db_models  # noqa: F401
from app.services.auth_service import seed_demo_user

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("fasalrakshak")

UPLOADS_DIR = Path(__file__).resolve().parent.parent / "uploads"


def _log_startup_env_diagnostics() -> None:
    groq_status = "configured" if os.getenv("GROQ_API_KEY", "").strip() else "missing"
    pinecone_status = "configured" if os.getenv("PINECONE_API_KEY", "").strip() else "missing"
    logger.info(
        "Startup env check -> GROQ_API_KEY: %s | PINECONE_API_KEY: %s",
        groq_status,
        pinecone_status,
    )


def _init_database_and_uploads() -> None:
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_demo_user(db)
    finally:
        db.close()


def _parse_cors_origins() -> list[str]:
    raw_origins = os.getenv("CORS_ORIGINS", "http://localhost:3000")
    origins = [origin.strip() for origin in raw_origins.split(",") if origin.strip()]
    return origins or ["http://localhost:3000"]


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    _log_startup_env_diagnostics()
    _init_database_and_uploads()

    app = FastAPI(
        title=os.getenv("APP_NAME", "FasalRakshak-3D API"),
        version=os.getenv("APP_VERSION", "0.2.0"),
        description="FasalRakshak-3D (Crop Doctor 3D) Agritech Diagnostics API",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=_parse_cors_origins(),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")

    app.include_router(health_router)
    app.include_router(auth_router)
    app.include_router(scan_router)
    app.include_router(history_router)
    app.include_router(report_router)
    app.include_router(rag_router)
    app.include_router(voice_router)
    app.include_router(outbreak_router)
    return app


app = create_app()
