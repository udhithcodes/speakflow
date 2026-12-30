from typing import Any, Dict, Optional
from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: str
    app_name: str
    environment: str
    database_configured: bool
    database_healthy: bool


class IntegrationStatusResponse(BaseModel):
    database_configured: bool
    google_oauth_configured: bool


class MessageResponse(BaseModel):
    message: str
    details: Optional[Dict[str, Any]] = None
