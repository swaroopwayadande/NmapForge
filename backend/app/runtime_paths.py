"""Cross-platform paths for bundled resources, user data, and Nmap.

This module deliberately has no imports from :mod:`app` so the desktop entry
point can load it before the backend package is fully configured.
"""

from __future__ import annotations

import os
import shutil
import sys
from pathlib import Path

WINDOWS_APP_DIR = "NmapForge"
LINUX_APP_DIR = "nmapforge"

# Guidance shown by the UI and returned by the API when Nmap is unavailable.
NMAP_INSTALL_COMMANDS: dict[str, str] = {
    "windows": "winget install Insecure.Nmap",
    "linux": "sudo apt install nmap",
    "macos": "brew install nmap",
}


def resource_path(relative_path: str) -> str:
    """Return an absolute path to a resource shipped with the application.

    PyInstaller sets ``sys._MEIPASS`` to the bundle directory. When running
    from source, resolve relative to the current working directory.
    """
    base = getattr(sys, "_MEIPASS", None) or os.path.abspath(".")
    return str(Path(base) / relative_path)


def platform_key() -> str:
    """Return the install-guidance key for the current operating system."""
    if os.name == "nt":
        return "windows"
    if sys.platform == "darwin":
        return "macos"
    return "linux"


def get_user_data_dir() -> Path:
    """Return the platform-standard per-user writable data directory."""
    if os.name == "nt":
        base = os.environ.get("APPDATA")
        root = Path(base) if base else Path.home() / "AppData" / "Roaming"
        return root / WINDOWS_APP_DIR
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / WINDOWS_APP_DIR
    root = Path(os.environ.get("XDG_DATA_HOME", Path.home() / ".local" / "share"))
    return root / LINUX_APP_DIR


def get_user_log_dir() -> Path:
    """Return the per-user log directory (kept inside the data directory)."""
    return get_user_data_dir() / "logs"


def _is_executable(path: Path) -> bool:
    if not path.is_file():
        return False
    if os.name == "nt":
        return True
    return os.access(path, os.X_OK)


def find_nmap() -> str | None:
    """Locate Nmap, preferring a binary bundled next to the application.

    Search order:
    1. ``bin/nmap`` or ``bin/nmap.exe`` inside the PyInstaller bundle
    2. ``nmap`` on ``PATH``
    3. an explicit ``NMAP_BIN`` override
    4. common Windows, Linux, and macOS install locations
    """
    names = ("nmap.exe", "nmap") if os.name == "nt" else ("nmap", "nmap.exe")
    for name in names:
        bundled = Path(resource_path(f"bin/{name}"))
        if _is_executable(bundled):
            return str(bundled)

    discovered = shutil.which("nmap")
    if discovered:
        return discovered

    override = os.environ.get("NMAP_BIN", "").strip()
    if override:
        candidate = Path(override).expanduser()
        if _is_executable(candidate):
            return str(candidate)
        resolved = shutil.which(override)
        if resolved:
            return resolved

    candidates = [
        Path("/usr/bin/nmap"),
        Path("/usr/local/bin/nmap"),
        Path("/snap/bin/nmap"),
        Path("/opt/homebrew/bin/nmap"),
        Path("/opt/local/bin/nmap"),
        Path(r"C:\Program Files (x86)\Nmap\nmap.exe"),
        Path(r"C:\Program Files\Nmap\nmap.exe"),
    ]
    for candidate in candidates:
        if _is_executable(candidate):
            return str(candidate)
    return None


def nmap_missing_message() -> str:
    """Return actionable install guidance for a missing Nmap binary."""
    return (
        "Nmap is not installed or could not be located. Install it with "
        "`winget install Insecure.Nmap` on Windows, `sudo apt install nmap` "
        "on Debian/Ubuntu, or `brew install nmap` on macOS, then restart "
        "NmapForge and click Recheck."
    )


def nmap_install_help() -> list[dict[str, str]]:
    """Return install commands for every supported platform, current first."""
    labels = {
        "windows": "Windows (winget)",
        "linux": "Debian / Ubuntu",
        "macos": "macOS (Homebrew)",
    }
    current = platform_key()
    order = [current, *[key for key in NMAP_INSTALL_COMMANDS if key != current]]
    return [
        {
            "platform": key,
            "label": labels[key],
            "command": NMAP_INSTALL_COMMANDS[key],
        }
        for key in order
    ]


def ensure_user_dirs() -> tuple[Path, Path]:
    """Create and return the user data and log directories."""
    data_dir = get_user_data_dir()
    log_dir = get_user_log_dir()
    data_dir.mkdir(parents=True, exist_ok=True)
    log_dir.mkdir(parents=True, exist_ok=True)
    return data_dir, log_dir
