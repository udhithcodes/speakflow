from typing import Any, Dict, Optional


class SpeakFlowError(Exception):
    """Base application error carrying HTTP status and machine-readable code."""

    def __init__(
        self,
        message: str,
        status_code: int = 400,
        code: str = "BAD_REQUEST",
        details: Optional[Dict[str, Any]] = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code
        self.details = details or {}


class AuthenticationError(SpeakFlowError):
    def __init__(self, message: str = "Authentication required", code: str = "UNAUTHORIZED") -> None:
        super().__init__(message=message, status_code=401, code=code)


class AuthorizationError(SpeakFlowError):
    def __init__(self, message: str = "You do not have permission to perform this action", code: str = "FORBIDDEN") -> None:
        super().__init__(message=message, status_code=403, code=code)


class NotFoundError(SpeakFlowError):
    def __init__(self, message: str = "Resource not found", code: str = "NOT_FOUND") -> None:
        super().__init__(message=message, status_code=404, code=code)


class ConflictError(SpeakFlowError):
    def __init__(self, message: str = "Resource conflict", code: str = "CONFLICT") -> None:
        super().__init__(message=message, status_code=409, code=code)


class RateLimitError(SpeakFlowError):
    def __init__(self, message: str = "Too many requests. Please slow down.", retry_after: int = 60) -> None:
        super().__init__(
            message=message,
            status_code=429,
            code="RATE_LIMITED",
            details={"retry_after": retry_after},
        )


class ServiceNotConfiguredError(SpeakFlowError):
    def __init__(self, service_name: str, env_hint: str, code: str = "SERVICE_NOT_CONFIGURED") -> None:
        super().__init__(
            message=f"{service_name} is not configured. Please set {env_hint} in the backend environment.",
            status_code=503,
            code=code,
            details={"service": service_name, "env_hint": env_hint},
        )


class ExternalServiceError(SpeakFlowError):
    def __init__(self, message: str, code: str = "EXTERNAL_SERVICE_ERROR") -> None:
        super().__init__(message=message, status_code=502, code=code)
