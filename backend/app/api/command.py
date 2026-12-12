from __future__ import annotations

from fastapi import APIRouter, HTTPException

from ..constants import (
    DEFAULT_RULES,
    HOST_DISCOVERY,
    NSE_CATEGORIES,
    RAW_REQUIRED_TECHNIQUES,
    SCAN_TECHNIQUES,
    TIMING_LABELS,
)
from ..schemas import CommandParseRequest, CommandPreviewRequest, ScanConfig
from ..services.command_builder import build_preview, can_elevate, is_elevated, parse_command_text

router = APIRouter(tags=["command"])


@router.post("/command/preview")
async def preview_command(payload: CommandPreviewRequest) -> dict:
    return build_preview(payload.config)


@router.post("/command/parse")
async def parse_command(payload: CommandParseRequest) -> dict:
    try:
        config = parse_command_text(
            payload.command, payload.config, preserve_target=payload.preserve_target
        )
        preview = build_preview(config)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {
        "config": config.model_dump(),
        "preview": preview,
        "normalized_command": preview["command"],
    }


@router.get("/command/options")
async def command_options() -> dict:
    elevated = is_elevated()
    return {
        "scan_techniques": [
            {
                "flag": flag,
                "label": label,
                "requires_root": flag in RAW_REQUIRED_TECHNIQUES,
            }
            for flag, label in SCAN_TECHNIQUES.items()
        ],
        "host_discovery": [
            {"flag": flag, "label": label}
            for flag, label in HOST_DISCOVERY.items()
        ],
        "categories": NSE_CATEGORIES,
        "timing": [{"value": value, "label": label} for value, label in TIMING_LABELS.items()],
        "default_rules": DEFAULT_RULES,
        "elevated": elevated,
        "can_elevate": can_elevate(),
        "port_modes": [
            {"value": "default", "label": "Nmap top 1000"},
            {"value": "all", "label": "All 65535"},
            {"value": "top", "label": "Top N ports"},
            {"value": "custom", "label": "Custom range"},
        ],
    }
