from __future__ import annotations

import asyncio

from fastapi import APIRouter, HTTPException

from ..schemas import WorkspaceCreate, WorkspaceUpdate
from ..services.scan_store import (
    create_workspace,
    delete_workspace,
    get_workspace,
    list_workspaces,
    list_scans,
    update_workspace,
)

router = APIRouter(prefix="/workspaces", tags=["workspaces"])


@router.get("")
async def workspaces_index() -> dict:
    return {"workspaces": await asyncio.to_thread(list_workspaces)}


@router.post("", status_code=201)
async def create_workspace_route(payload: WorkspaceCreate) -> dict:
    return await asyncio.to_thread(create_workspace, payload.name, payload.description)


@router.get("/{workspace_id}")
async def workspace_detail(workspace_id: str) -> dict:
    workspace = await asyncio.to_thread(get_workspace, workspace_id)
    if workspace is None:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    return workspace


@router.patch("/{workspace_id}")
async def update_workspace_route(workspace_id: str, payload: WorkspaceUpdate) -> dict:
    workspace = await asyncio.to_thread(
        update_workspace, workspace_id, payload.name, payload.description
    )
    if workspace is None:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    return workspace


@router.delete("/{workspace_id}")
async def delete_workspace_route(workspace_id: str) -> dict:
    ok, error = await asyncio.to_thread(delete_workspace, workspace_id)
    if not ok:
        raise HTTPException(status_code=409 if workspace_id == "default" else 404, detail=error)
    return {"ok": True}


@router.get("/{workspace_id}/scans")
async def workspace_scans(workspace_id: str, limit: int = 50, offset: int = 0) -> dict:
    workspace = await asyncio.to_thread(get_workspace, workspace_id)
    if workspace is None:
        raise HTTPException(status_code=404, detail="Workspace not found.")
    if limit < 1 or limit > 200 or offset < 0:
        raise HTTPException(status_code=422, detail="Invalid pagination.")
    return await asyncio.to_thread(list_scans, workspace_id, limit, offset)
