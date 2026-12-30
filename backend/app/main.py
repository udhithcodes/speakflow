"""SpeakFlow FastAPI application entry point."""

import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from app.api.v1 import (
    admin,
    assessments,
    auth,
    courses,
    health,
    lessons,
    listening,
    proctor,
    progress,
    read_aloud,
    rooms,
    speaking,
    users,
    vocabulary,
    writing,
)
from app.core.config import get_settings
from app.core.database import get_session_factory, init_engine
from app.core.exceptions import SpeakFlowError

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("speakflow")


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()
    if settings.is_database_configured:
        init_engine(settings.sqlalchemy_database_url)
        logger.info("SpeakFlow database engine initialized.")
        if settings.APP_ENV != "test" and not os.environ.get("VERCEL"):
            try:
                from app.services.curriculum_cache import (
                    get_day_lookup_map,
                    get_read_aloud_template,
                    get_roadmap_template,
                )

                factory = get_session_factory()
                with factory() as db:
                    get_roadmap_template(db)
                    get_day_lookup_map(db)
                    get_read_aloud_template(db)
                logger.info("SpeakFlow DB connection pool & curriculum cache pre-warmed.")
            except Exception as exc:
                logger.warning("Curriculum warmup skipped: %s", exc)
    else:
        logger.warning("DATABASE_URL is not set; database endpoints will return 503 until configured.")
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="SpeakFlow API",
        description="SpeakFlow – 60 Days to Confident English — Backend REST & WebSocket API",
        version="1.0.0",
        docs_url="/docs",
        redoc_url="/redoc",
        lifespan=lifespan,
    )

    app.add_middleware(GZipMiddleware, minimum_size=500)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-CSRF-Token"],
    )

    from sqlalchemy.exc import OperationalError

    @app.exception_handler(SpeakFlowError)
    async def speakflow_error_handler(_: Request, exc: SpeakFlowError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": exc.code,
                    "message": exc.message,
                    "details": exc.details,
                }
            },
        )

    @app.exception_handler(OperationalError)
    async def database_operational_error_handler(_: Request, exc: OperationalError) -> JSONResponse:
        logger.warning("Database connection error: %s", exc)
        return JSONResponse(
            status_code=503,
            content={
                "error": {
                    "code": "DATABASE_UNAVAILABLE",
                    "message": "Unable to connect to the Neon PostgreSQL database right now (temporary DNS or network issue). Please try again in a few seconds.",
                }
            },
        )

    @app.exception_handler(Exception)
    async def unhandled_error_handler(_: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled server exception: %s", exc)
        return JSONResponse(
            status_code=500,
            content={
                "error": {
                    "code": "INTERNAL_SERVER_ERROR",
                    "message": "An unexpected error occurred on the server.",
                }
            },
        )

    @app.get("/", tags=["Health"])
    async def root():
        return {
            "service": "SpeakFlow API",
            "tagline": "SpeakFlow – 60 Days to Confident English",
            "status": "ok",
            "docs": "/docs",
            "health": "/api/v1/health",
        }

    api_prefix = "/api/v1"
    for router in (
        health.router,
        auth.router,
        users.router,
        courses.router,
        lessons.router,
        assessments.router,
        progress.router,
        vocabulary.router,
        read_aloud.router,
        proctor.router,
        speaking.router,
        listening.router,
        writing.router,
        rooms.router,
        admin.router,
    ):
        app.include_router(router, prefix=api_prefix)

    return app


app = create_app()
