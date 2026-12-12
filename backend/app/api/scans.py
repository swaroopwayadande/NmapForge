from __future__ import annotations

import asyncio
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Query, Response, WebSocket, WebSocketDisconnect

from ..runtime_paths import find_nmap, nmap_missing_message
from ..schemas import ScanCreate
from ..services.export import build_json, build_markdown, safe_export_name
from ..services.scan_store import (
    compare_scans,
    create_scan,
    delete_scan,
    get_scan,
    get_scan_detail,
    get_scan_logs,
    get_scan_xml,
    get_workspace,
    list_scans,
)
from ..services.scanner import manager
from ..services.system_info import nmap_version

router = APIRouter(tags=["scans"])


def _scan_logs(scan_id: str) -> str:
    """Prefer the in-memory trace while a run is active; fall back to SQLite."""
    memory = "\n".join(manager.logs.get(scan_id, []))
    stored = get_scan_logs(scan_id)
    if memory and len(memory) >= len(stored):
        return memory
    return stored


def _require_scan(scan_id: str, detail: bool = False) -> dict:
    record = get_scan_detail(scan_id) if detail else get_scan(scan_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Scan not found.")
    return record


@router.get("/scans/compare")
async def compare_scan_runs(
    base_id: str = Query(min_length=1),
    compare_id: str = Query(min_length=1),
) -> dict:
    result = await asyncio.to_thread(compare_scans, base_id, compare_id)
    if result is None:
        raise HTTPException(status_code=404, detail="One or both scans were not found.")
    return result


@router.post("/scans", status_code=201)
async def start_scan(payload: ScanCreate) -> dict:
    if not payload.config.target.strip():
        raise HTTPException(status_code=422, detail="A target is required.")
    if find_nmap() is None:
        raise HTTPException(status_code=503, detail=nmap_missing_message())
    if get_workspace(payload.workspace_id) is None:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    record = await asyncio.to_thread(
        create_scan, payload.config, payload.workspace_id, payload.label
    )
    try:
        manager.start(record["id"], payload.config)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not start scan: {exc}") from exc
    current = get_scan(record["id"])
    return current or record


@router.get("/scans")
async def scans_index(
    workspace_id: str | None = Query(default=None, max_length=80),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> dict:
    return await asyncio.to_thread(list_scans, workspace_id, limit, offset)


@router.get("/scans/{scan_id}")
async def scan_detail(scan_id: str) -> dict:
    return _require_scan(scan_id, detail=True)


@router.post("/scans/{scan_id}/pause")
async def pause_scan(scan_id: str) -> dict:
    _require_scan(scan_id)
    try:
        await manager.pause(scan_id)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return _require_scan(scan_id)


@router.post("/scans/{scan_id}/resume")
async def resume_scan(scan_id: str) -> dict:
    _require_scan(scan_id)
    try:
        await manager.resume(scan_id)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return _require_scan(scan_id)


@router.post("/scans/{scan_id}/stop")
async def stop_scan(scan_id: str) -> dict:
    _require_scan(scan_id)
    try:
        await manager.stop(scan_id)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    return _require_scan(scan_id)


@router.delete("/scans/{scan_id}")
async def remove_scan(scan_id: str) -> dict:
    _require_scan(scan_id)
    if manager.is_active(scan_id):
        raise HTTPException(status_code=409, detail="Stop the scan before deleting it.")
    deleted = await asyncio.to_thread(delete_scan, scan_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Scan not found.")
    return {"ok": True}


@router.get("/scans/{scan_id}/logs")
async def scan_logs(scan_id: str) -> dict:
    _require_scan(scan_id)
    return {"logs": await asyncio.to_thread(_scan_logs, scan_id)}


@router.get("/scans/{scan_id}/xml")
async def scan_xml(
    scan_id: str,
    stage: int | None = Query(default=None, ge=1, le=2),
    download: bool = Query(default=False),
) -> Response:
    _require_scan(scan_id)
    xml, used_stage = await asyncio.to_thread(get_scan_xml, scan_id, stage)
    if not xml:
        raise HTTPException(status_code=404, detail="No XML is available for this scan yet.")
    headers = {}
    if download:
        record = _require_scan(scan_id)
        headers["Content-Disposition"] = (
            f'attachment; filename="{safe_export_name(record["label"], scan_id)}-stage{used_stage}.xml"'
        )
    return Response(content=xml, media_type="application/xml", headers=headers)


@router.get("/scans/{scan_id}/raw")
async def raw_scan(
    scan_id: str,
    stage: int | None = Query(default=None, ge=1, le=2),
) -> dict:
    _require_scan(scan_id)
    xml, used_stage = await asyncio.to_thread(get_scan_xml, scan_id, stage)
    logs = await asyncio.to_thread(_scan_logs, scan_id)
    return {"xml": xml, "logs": logs, "stage": used_stage}


@router.get("/scans/{scan_id}/export")
async def export_scan(
    scan_id: str,
    format: Literal["json", "markdown", "xml"] = Query(default="json"),
    stage: int | None = Query(default=None, ge=1, le=2),
) -> Response:
    detail = _require_scan(scan_id, detail=True)
    filename = safe_export_name(detail["label"], scan_id)
    if format == "xml":
        xml, used_stage = await asyncio.to_thread(get_scan_xml, scan_id, stage)
        if not xml:
            raise HTTPException(status_code=404, detail="No raw XML is available yet.")
        return Response(
            content=xml,
            media_type="application/xml",
            headers={
                "Content-Disposition": f'attachment; filename="{filename}-stage{used_stage}.xml"'
            },
        )
    if format == "markdown":
        content = build_markdown(detail)
        return Response(
            content=content,
            media_type="text/markdown; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="{filename}.md"'
            },
        )
    content = build_json(detail)
    return Response(
        content=content,
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}.json"'
        },
    )


@router.websocket("/ws/scans/{scan_id}")
async def scan_events(websocket: WebSocket, scan_id: str) -> None:
    record = get_scan(scan_id)
    if record is None:
        await websocket.accept()
        await websocket.close(code=4404, reason="Scan not found")
        return
    await manager.hub.connect(scan_id, websocket)
    try:
        await websocket.send_json(
            {
                "type": "snapshot",
                "ts": record.get("created_at"),
                "data": {
                    "id": record["id"],
                    "status": record["status"],
                    "stage": record.get("stage"),
                    "progress": record.get("progress"),
                    "hosts_up": record.get("hosts_up"),
                    "open_ports": record.get("open_ports"),
                    "error": record.get("error"),
                },
            }
        )
        while True:
            message = await websocket.receive_text()
            if message == "ping":
                await websocket.send_json({"type": "pong", "data": {}, "ts": None})
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        manager.hub.disconnect(scan_id, websocket)
