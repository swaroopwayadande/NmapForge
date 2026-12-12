"""NmapForge FastAPI application entrypoint."""

from __future__ import annotations

import asyncio
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import __version__
from .api import command, nse, scans, system, workspaces
from .config import APP_NAME, DATA_DIR, FRONTEND_DIST, ensure_dirs
from .db import init_db
from .services.nse_catalog import catalog
from .services.scanner import manager


@asynccontextmanager
async def lifespan(app: FastAPI):
    ensure_dirs()
    init_db()
    await asyncio.to_thread(catalog.load)
    yield
    await manager.shutdown()


app = FastAPI(
    title=APP_NAME,
    version=__version__,
    description="A Nmap-only enumeration studio with live XML analysis and NSE orchestration.",
    lifespan=lifespan,
)

allowed_origins = [
    origin.strip()
    for origin in os.environ.get(
        "NMAPFORGE_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000,http://127.0.0.1:8000",
    ).split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=1500)

api_prefix = "/api"
app.include_router(system.router, prefix=api_prefix)
app.include_router(command.router, prefix=api_prefix)
app.include_router(nse.router, prefix=api_prefix)
app.include_router(scans.router, prefix=api_prefix)
app.include_router(workspaces.router, prefix=api_prefix)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):  # pragma: no cover
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected server error occurred.", "error": str(exc)},
    )


if (FRONTEND_DIST / "assets").is_dir():
    app.mount(
        "/assets",
        StaticFiles(directory=FRONTEND_DIST / "assets"),
        name="frontend-assets",
    )


@app.get("/{full_path:path}", include_in_schema=False)
async def serve_frontend(full_path: str):
    if full_path.startswith("api") or full_path.startswith("ws"):
        raise HTTPException(status_code=404, detail="Not found")
    root = FRONTEND_DIST
    if (root / "index.html").is_file():
        requested = (root / full_path).resolve()
        try:
            requested.relative_to(root.resolve())
        except ValueError:
            raise HTTPException(status_code=404, detail="Not found")
        if full_path and requested.is_file():
            return FileResponse(requested)
        return FileResponse(root / "index.html")
    return JSONResponse(
        {
            "app": APP_NAME,
            "version": __version__,
            "message": "Frontend build not found. Run the Vite dev server or build frontend/dist.",
            "api_docs": "/docs",
        }
    )
