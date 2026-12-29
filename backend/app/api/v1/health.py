from fastapi import APIRouter

from app.core.config import get_settings
from app.core.database import check_database_health
from app.schemas.common import HealthResponse, IntegrationStatusResponse
from app.services.ai import AIService

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    settings = get_settings()
    db_ok = check_database_health() if settings.is_database_configured else False
    return HealthResponse(
        status="ok" if db_ok else "degraded",
        app_name=settings.APP_NAME,
        environment=settings.APP_ENV,
        database_configured=settings.is_database_configured,
        database_healthy=db_ok,
    )


@router.get("/integrations/status", response_model=IntegrationStatusResponse)
def integration_status() -> IntegrationStatusResponse:
    settings = get_settings()
    ai_caps = AIService(settings).capability_status()
    return IntegrationStatusResponse(
        database_configured=settings.is_database_configured,
        google_oauth_configured=settings.is_google_oauth_configured,
        **ai_caps,
    )
