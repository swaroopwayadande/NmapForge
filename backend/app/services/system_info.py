"""Cached information about the host and Nmap installation."""

from __future__ import annotations

import asyncio
import os
import platform
import subprocess
import sys
from pathlib import Path

from ..config import APP_NAME, CUSTOM_SCRIPTS_DIR, DATA_DIR, LOG_DIR, PKEXEC_BIN, VERSION
from ..runtime_paths import (
    find_nmap,
    nmap_install_help,
    nmap_missing_message,
    platform_key,
)
from .command_builder import can_elevate, is_elevated
from .nse_catalog import catalog


def _subprocess_kwargs() -> dict:
    """Keep console windows hidden when packaged on Windows."""
    if os.name == "nt":  # pragma: no cover - Windows only
        return {"creationflags": getattr(subprocess, "CREATE_NO_WINDOW", 0)}
    return {}


def nmap_version() -> dict:
    """Return Nmap availability and version using a fresh executable lookup."""
    nmap_bin = find_nmap()
    if not nmap_bin:
        return {
            "available": False,
            "path": "",
            "version": None,
            "full": "",
            "install_help": nmap_install_help(),
            "message": nmap_missing_message(),
        }
    try:
        result = subprocess.run(
            [nmap_bin, "--version"],
            capture_output=True,
            text=True,
            timeout=6,
            check=False,
            **_subprocess_kwargs(),
        )
        full = (result.stdout or result.stderr or "").strip()
        first_line = full.splitlines()[0] if full else ""
        version = None
        for token in first_line.split():
            if token[:1].isdigit() and "." in token:
                version = token
                break
        return {
            "available": result.returncode == 0 or bool(full),
            "path": nmap_bin,
            "version": version,
            "full": full[:1200],
            "install_help": nmap_install_help(),
            "message": "",
        }
    except Exception as exc:
        return {
            "available": False,
            "path": nmap_bin,
            "version": None,
            "full": str(exc),
            "install_help": nmap_install_help(),
            "message": nmap_missing_message(),
        }


async def build_system_info() -> dict:
    catalog.load()
    nmap = await asyncio.to_thread(nmap_version)
    script_directories = [str(directory) for directory in catalog.directories]
    return {
        "app": APP_NAME,
        "version": VERSION,
        "platform": platform.system(),
        "platform_key": platform_key(),
        "platform_release": platform.release(),
        "python": sys.version.split()[0],
        "frozen": bool(getattr(sys, "frozen", False)),
        "elevated": is_elevated(),
        "can_elevate": can_elevate(),
        "pkexec": {
            "available": bool(PKEXEC_BIN and Path(PKEXEC_BIN).is_file()),
            "path": PKEXEC_BIN or None,
        },
        "euid": os.geteuid() if hasattr(os, "geteuid") else None,
        "nmap": nmap,
        "data_directory": str(DATA_DIR),
        "log_directory": str(LOG_DIR),
        "script_directories": script_directories,
        "custom_script_directory": str(CUSTOM_SCRIPTS_DIR),
        "script_count": len(catalog.all_script_ids()),
        "capabilities": {
            "pause_resume": True,
            "custom_nse": True,
            "two_stage": True,
        },
    }
