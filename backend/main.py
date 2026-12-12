"""Compatibility ASGI entrypoint for ``uvicorn main:app`` from ``backend/``.

The implementation lives in :mod:`app.main`; this thin module keeps the
traditional FastAPI layout working alongside the packaged desktop launcher.
"""

from __future__ import annotations

from app.main import app

__all__ = ["app"]
