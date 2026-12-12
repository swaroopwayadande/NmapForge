"""Runtime configuration and filesystem locations for NmapForge."""

from __future__ import annotations

import os
import shutil
import sys
from pathlib import Path

from .runtime_paths import (
    find_nmap,
    get_user_data_dir,
    get_user_log_dir,
    platform_key,
    resource_path,
)

APP_NAME = "NmapForge"
VERSION = "1.0.0"

# PyInstaller sets sys.frozen and extracts bundled data under sys._MEIPASS.
FROZEN = bool(getattr(sys, "frozen", False))
BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_DIR = BACKEND_DIR.parent
BUNDLE_DIR = Path(getattr(sys, "_MEIPASS", PROJECT_DIR))


def _default_data_dir() -> Path:
    """Return a writable data directory.

    Packaged builds always use the platform-standard per-user location. A
    source checkout keeps using ``backend/data`` so local history is preserved.
    """
    override = os.environ.get("NMAPFORGE_DATA_DIR", "").strip()
    if override:
        return Path(override).expanduser()
    if FROZEN:
        return get_user_data_dir()
    return BACKEND_DIR / "data"


DATA_DIR = _default_data_dir().resolve()
CUSTOM_SCRIPTS_DIR = DATA_DIR / "custom-scripts"
DB_PATH = Path(os.environ.get("NMAPFORGE_DB", DATA_DIR / "nmapforge.db")).expanduser().resolve()
LOG_DIR = Path(os.environ.get("NMAPFORGE_LOG_DIR", DATA_DIR / "logs")).expanduser().resolve()


def _resource_dir(relative: str, fallback: Path) -> Path:
    """Prefer the bundled copy, but keep source checkouts working."""
    candidate = Path(resource_path(relative))
    if FROZEN or candidate.exists():
        return candidate
    return fallback


FRONTEND_DIST = _resource_dir("frontend/dist", PROJECT_DIR / "frontend" / "dist")
ASSETS_DIR = _resource_dir("assets", PROJECT_DIR / "assets")

# Resolve once for command previews; subprocess launches re-resolve so a newly
# installed Nmap is picked up without restarting the server.
_NMAP_PATH = find_nmap()
NMAP_BIN = _NMAP_PATH or "nmap"
NMAP_AVAILABLE = _NMAP_PATH is not None


def find_pkexec() -> str:
    """Locate the polkit graphical elevation helper, when available."""
    candidates = [
        os.environ.get("PKEXEC_BIN", ""),
        shutil.which("pkexec") or "",
        "/usr/bin/pkexec",
        "/usr/local/bin/pkexec",
    ]
    for candidate in candidates:
        if candidate and Path(candidate).is_file() and os.access(candidate, os.X_OK):
            return str(candidate)
    return ""


PKEXEC_BIN = find_pkexec()

DEFAULT_SCRIPT_DIR = Path("/usr/share/nmap/scripts")
MAX_TARGETS = 65_536
MAX_OUTPUT_BYTES = 512 * 1024 * 1024
MAX_TERMINAL_LINES = 5_000
SCAN_EVENT_HISTORY = 2_000
CUSTOM_SCRIPT_LIMIT = 512 * 1024
NSE_SEARCH_LIMIT = 1_000


def ensure_dirs() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    CUSTOM_SCRIPTS_DIR.mkdir(parents=True, exist_ok=True)
    LOG_DIR.mkdir(parents=True, exist_ok=True)


__all__ = [
    "APP_NAME",
    "ASSETS_DIR",
    "BUNDLE_DIR",
    "CUSTOM_SCRIPTS_DIR",
    "DATA_DIR",
    "DB_PATH",
    "FROZEN",
    "FRONTEND_DIST",
    "LOG_DIR",
    "NMAP_AVAILABLE",
    "NMAP_BIN",
    "PKEXEC_BIN",
    "VERSION",
    "ensure_dirs",
    "find_nmap",
    "get_user_data_dir",
    "get_user_log_dir",
    "platform_key",
    "resource_path",
]
