#!/usr/bin/env python3
"""NmapForge native desktop launcher.

Runs the FastAPI backend in a daemon thread and presents the compiled React UI
inside a pywebview window. Used both from a source checkout and from the
PyInstaller onedir bundle produced by ``build_linux.sh`` (or the Windows
installer).
"""

from __future__ import annotations

import logging
import os
import socket
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

APP_TITLE = "NmapForge - Advanced Nmap Enumeration Studio"
DEFAULT_PORT = 8765
WINDOW_SIZE = (1440, 900)
BACKGROUND_COLOR = "#0f172a"
FROZEN = bool(getattr(sys, "frozen", False))


def _source_root() -> Path:
    return Path(__file__).resolve().parent


ROOT = Path(getattr(sys, "_MEIPASS", _source_root())) if FROZEN else _source_root()
if not FROZEN:
    sys.path.insert(0, str(ROOT / "backend"))

# Import the standalone path helper before the rest of the backend so packaged
# builds keep SQLite, custom scripts, and logs outside the bundle directory.
from app.runtime_paths import (  # noqa: E402
    get_user_data_dir,
    get_user_log_dir,
    resource_path,
)

# Packaged builds keep history outside the read-only application directory.
# Source checkouts fall through to backend/app/config.py's backend/data.
if FROZEN:
    os.environ.setdefault("NMAPFORGE_DATA_DIR", str(get_user_data_dir()))


def _log_dir() -> Path:
    override = os.environ.get("NMAPFORGE_LOG_DIR", "").strip()
    if override:
        return Path(override).expanduser()
    data_override = os.environ.get("NMAPFORGE_DATA_DIR", "").strip()
    if data_override:
        return Path(data_override).expanduser() / "logs"
    if FROZEN:
        return get_user_log_dir()
    return _source_root() / "backend" / "data" / "logs"


def _configure_logging() -> Path:
    log_dir = _log_dir()
    log_dir.mkdir(parents=True, exist_ok=True)
    log_path = log_dir / "desktop.log"
    handlers: list[logging.Handler] = [logging.FileHandler(log_path, encoding="utf-8")]
    if not FROZEN:
        handlers.append(logging.StreamHandler())
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
        handlers=handlers,
        force=True,
    )
    return log_path


LOG_PATH = _configure_logging()
LOGGER = logging.getLogger("nmapforge.desktop")

import uvicorn  # noqa: E402

from app.config import DATA_DIR  # noqa: E402
from app.main import app  # noqa: E402
from app.services.scanner import manager  # noqa: E402


def _set_windows_app_id() -> None:
    """Give the Windows taskbar a stable identity for the bundled icon."""
    if os.name != "nt":  # pragma: no cover - Windows only
        return
    try:
        import ctypes

        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("NmapForge.NmapForge")
    except Exception:
        LOGGER.debug("Could not set the Windows AppUserModelID", exc_info=True)


def _asset_path(name: str) -> str | None:
    candidates = [Path(resource_path(name)), ROOT / name]
    for candidate in candidates:
        if candidate.is_file():
            return str(candidate)
    return None


def _bind_socket() -> socket.socket:
    """Bind 8765 when free, otherwise let the OS choose an ephemeral port."""
    for port in (DEFAULT_PORT, 0):
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.bind(("127.0.0.1", port))
            return sock
        except OSError:
            sock.close()
    raise RuntimeError("Could not bind a local port for the NmapForge server.")


class ServerThread(threading.Thread):
    """Uvicorn in a daemon thread so pywebview owns the GUI main loop."""

    def __init__(self, sock: socket.socket, port: int) -> None:
        super().__init__(name="nmapforge-uvicorn", daemon=True)
        self.port = port
        config = uvicorn.Config(
            app,
            host="127.0.0.1",
            port=port,
            log_level="warning",
            access_log=False,
            lifespan="on",
        )
        self.server = uvicorn.Server(config)
        # Uvicorn skips signal capture outside the main thread, but older
        # releases still expose this hook. Disable it when present so the GUI
        # loop exclusively owns process signals.
        if hasattr(self.server, "install_signal_handlers"):
            self.server.install_signal_handlers = lambda: None  # type: ignore[method-assign]
        self.socket = sock

    def run(self) -> None:
        try:
            # Hand the pre-bound socket to Uvicorn to avoid a bind race.
            self.server.run(sockets=[self.socket])
        except BaseException:
            LOGGER.exception("Embedded Uvicorn server stopped unexpectedly")
        finally:
            try:
                self.socket.close()
            except OSError:
                pass


def _health_url(port: int) -> str:
    return f"http://127.0.0.1:{port}/api/health"


def _wait_for_health(port: int, thread: ServerThread, timeout: float = 25.0) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if not thread.is_alive():
            return False
        try:
            with urllib.request.urlopen(_health_url(port), timeout=0.75) as response:
                if response.status == 200:
                    return True
        except (urllib.error.URLError, ConnectionError, TimeoutError, OSError):
            pass
        time.sleep(0.1)
    return False


_SHUTDOWN_LOCK = threading.Lock()
_SHUTTING_DOWN = False


def _shutdown(thread: ServerThread | None, exit_code: int = 0) -> None:
    """Stop Uvicorn, terminate Nmap process groups, then leave no orphans."""
    global _SHUTTING_DOWN
    with _SHUTDOWN_LOCK:
        if _SHUTTING_DOWN:
            return
        _SHUTTING_DOWN = True

    LOGGER.info("Shutting down NmapForge desktop session")
    try:
        manager.terminate_all_sync()
    except Exception:
        LOGGER.exception("Could not terminate active Nmap processes")

    if thread is not None:
        thread.server.should_exit = True
        thread.join(timeout=10.0)
        if thread.is_alive():
            LOGGER.warning("Uvicorn did not stop within 10 seconds; forcing exit")
        try:
            manager.terminate_all_sync()
        except Exception:
            LOGGER.exception("Final Nmap cleanup failed")

    LOGGER.info("NmapForge desktop session ended")
    logging.shutdown()
    os._exit(exit_code)


def main() -> None:
    _set_windows_app_id()
    sock = _bind_socket()
    port = int(sock.getsockname()[1])
    LOGGER.info(
        "Starting NmapForge on http://127.0.0.1:%d (data: %s, log: %s)",
        port,
        DATA_DIR,
        LOG_PATH,
    )

    server_thread = ServerThread(sock, port)
    server_thread.start()
    if not _wait_for_health(port, server_thread):
        LOGGER.error("Backend health check failed; see %s", LOG_PATH)
        _shutdown(server_thread, 1)
        return

    if "--server-only" in sys.argv:
        LOGGER.info("Server-only mode; press Ctrl+C to stop")
        try:
            while True:
                time.sleep(1.0)
        except KeyboardInterrupt:
            _shutdown(server_thread, 0)
        return

    try:
        import webview
    except Exception:
        LOGGER.exception(
            "pywebview could not be imported; install the GTK system packages "
            "or run with --server-only"
        )
        _shutdown(server_thread, 1)
        return

    window = webview.create_window(
        APP_TITLE,
        _health_url(port).replace("/api/health", "/"),
        width=WINDOW_SIZE[0],
        height=WINDOW_SIZE[1],
        min_size=(1024, 700),
        background_color=BACKGROUND_COLOR,
        text_select=True,
        confirm_close=False,
    )
    window.events.closed += lambda: _shutdown(server_thread, 0)

    icon = _asset_path("assets/nmapforge.png")
    gui = "gtk" if sys.platform.startswith("linux") else None
    try:
        webview.start(
            gui=gui,
            debug=False,
            private_mode=False,
            icon=icon,
        )
    except Exception:
        LOGGER.exception("The desktop window could not be started")
        _shutdown(server_thread, 1)

    # webview.start normally returns after the closed handler exits the process.
    _shutdown(server_thread, 0)


if __name__ == "__main__":
    main()
