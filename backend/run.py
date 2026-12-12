#!/usr/bin/env python3
"""Run the NmapForge API. Use --reload only for development."""

from __future__ import annotations

import os

import uvicorn


if __name__ == "__main__":
    uvicorn.run(
        "app.main:app",
        host=os.environ.get("NMAPFORGE_HOST", "127.0.0.1"),
        port=int(os.environ.get("NMAPFORGE_PORT", "8000")),
        reload=os.environ.get("NMAPFORGE_RELOAD", "").lower() in {"1", "true", "yes"},
        log_level=os.environ.get("NMAPFORGE_LOG_LEVEL", "info"),
    )
