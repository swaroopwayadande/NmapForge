from __future__ import annotations

import asyncio
from pathlib import Path

from fastapi import APIRouter, HTTPException, Query

from ..config import CUSTOM_SCRIPTS_DIR, NSE_SEARCH_LIMIT
from ..schemas import (
    CustomScriptProbe,
    CustomScriptSave,
    CustomScriptValidate,
    NseSearchResponse,
)
from ..services.nse_catalog import catalog
from ..services.nse_runner import (
    CustomScriptError,
    NmapUnavailableError,
    probe_custom_script,
    safe_custom_filename,
    validate_nse_content,
)

router = APIRouter(prefix="/nse", tags=["nse"])


@router.get("/scripts", response_model=NseSearchResponse)
async def list_scripts(
    q: str = Query(default="", max_length=200),
    categories: str = Query(default="", max_length=500),
    expression: str = Query(default="", max_length=300),
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=200, ge=1, le=NSE_SEARCH_LIMIT),
) -> dict:
    selected = [part.strip() for part in categories.split(",") if part.strip()]
    scripts, total, expression_error = await asyncio.to_thread(
        catalog.search, q, selected, expression, offset, limit
    )
    return {
        "scripts": scripts,
        "total": total,
        "categories": catalog.categories(),
        "expression_error": expression_error,
    }


@router.post("/refresh")
async def refresh_catalog() -> dict:
    await asyncio.to_thread(catalog.refresh)
    return {
        "ok": True,
        "script_count": len(catalog.all_script_ids()),
        "directories": [str(path) for path in catalog.directories],
    }


@router.get("/custom")
async def list_custom_scripts() -> dict:
    return {"scripts": await asyncio.to_thread(catalog.custom_scripts)}


@router.post("/custom")
async def save_custom_script(payload: CustomScriptSave) -> dict:
    try:
        filename = safe_custom_filename(payload.filename)
    except CustomScriptError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    CUSTOM_SCRIPTS_DIR.mkdir(parents=True, exist_ok=True)
    path = CUSTOM_SCRIPTS_DIR / filename
    await asyncio.to_thread(path.write_text, payload.content, "utf-8")
    await asyncio.to_thread(catalog.reload_custom)
    detail = await asyncio.to_thread(catalog.get, f"custom:{Path(filename).stem}")
    return {"ok": True, "script": detail, "filename": filename}


@router.delete("/custom/{filename}")
async def delete_custom_script(filename: str) -> dict:
    try:
        filename = safe_custom_filename(filename)
    except CustomScriptError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    path = CUSTOM_SCRIPTS_DIR / filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Custom script not found.")
    await asyncio.to_thread(path.unlink)
    await asyncio.to_thread(catalog.reload_custom)
    return {"ok": True}


@router.post("/custom/validate")
async def validate_custom_script(payload: CustomScriptValidate) -> dict:
    try:
        result = await validate_nse_content(payload.filename, payload.content)
    except NmapUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except CustomScriptError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return result


@router.post("/custom/probe")
async def probe_script(payload: CustomScriptProbe) -> dict:
    try:
        result = await probe_custom_script(
            payload.filename,
            payload.target,
            payload.ports,
            payload.script_args,
        )
    except NmapUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except CustomScriptError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return result


@router.get("/scripts/{script_id:path}")
async def get_script(script_id: str) -> dict:
    detail = await asyncio.to_thread(catalog.get, script_id)
    if detail is None:
        raise HTTPException(status_code=404, detail="NSE script not found.")
    return detail
