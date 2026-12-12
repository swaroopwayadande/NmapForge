from __future__ import annotations

from fastapi import APIRouter

from ..config import APP_NAME, VERSION
from ..services.system_info import build_system_info

router = APIRouter(tags=["system"])


@router.get("/health")
async def health() -> dict:
    return {"ok": True, "app": APP_NAME, "version": VERSION}


@router.get("/system/info")
async def system_info() -> dict:
    return await build_system_info()
