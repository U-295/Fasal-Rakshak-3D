from app.models.diagnostics import HealthResponse


def get_system_health(app_name: str, version: str) -> HealthResponse:
    """Return current backend health status."""
    return HealthResponse(
        status="ok",
        service=app_name,
        version=version,
        phase="phase-1-studio-foundation",
    )
