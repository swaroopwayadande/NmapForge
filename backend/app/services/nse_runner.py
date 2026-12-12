"""Custom NSE validation and sandbox-friendly local probe runner."""

from __future__ import annotations

import asyncio
import os
import re
import subprocess
import tempfile
from pathlib import Path

from ..config import CUSTOM_SCRIPTS_DIR
from ..runtime_paths import find_nmap, nmap_missing_message
from .command_builder import compile_script_args
from .nse_parser import parse_nse_file

_ROOT_ERROR = re.compile(
    r"requires root privileges|You requested a scan type which requires root privileges",
    re.IGNORECASE,
)


class CustomScriptError(ValueError):
    pass


class NmapUnavailableError(CustomScriptError):
    """Raised when an NSE operation needs Nmap but it cannot be located."""


def safe_custom_filename(filename: str) -> str:
    if Path(filename).name != filename:
        raise CustomScriptError("Filename may not contain a path.")
    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,100}\.nse", filename):
        raise CustomScriptError("Use a .nse filename with letters, numbers, dots, dashes, or underscores.")
    return filename


def _add_creation_flags(kwargs: dict) -> None:
    """Hide console windows for child processes on Windows."""
    if os.name == "nt":  # pragma: no cover - Windows only
        kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0)


async def _run_command(command: list[str], timeout: float) -> tuple[int, str]:
    nmap_bin = find_nmap()
    if not nmap_bin:
        raise NmapUnavailableError(nmap_missing_message())
    command = [
        nmap_bin if Path(part).name.lower() in {"nmap", "nmap.exe"} else part
        for part in command
    ]
    kwargs: dict = {}
    if os.name != "nt":
        kwargs["start_new_session"] = True
    else:  # pragma: no cover - Windows only
        _add_creation_flags(kwargs)
    try:
        process = await asyncio.create_subprocess_exec(
            *command,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
            **kwargs,
        )
    except (FileNotFoundError, PermissionError, OSError) as exc:
        raise NmapUnavailableError(
            f"{nmap_missing_message()} ({exc})"
        ) from exc
    try:
        stdout, _ = await asyncio.wait_for(process.communicate(), timeout=timeout)
    except asyncio.TimeoutError as exc:
        try:
            if os.name == "nt":
                process.kill()
            else:
                os.killpg(os.getpgid(process.pid), 9)
        except (ProcessLookupError, OSError):
            pass
        await process.wait()
        raise CustomScriptError(f"The probe timed out after {int(timeout)} seconds.") from exc
    output = stdout.decode("utf-8", errors="replace")
    if _ROOT_ERROR.search(output):
        raise CustomScriptError(
            "Nmap reported that this operation requires administrator/root "
            "privileges. Run NmapForge as Administrator/root, or use a TCP "
            "connect scan (-sT)."
        )
    return process.returncode or 0, output


async def validate_nse_content(filename: str, content: str) -> dict:
    safe_custom_filename(filename)
    if not content.strip():
        raise CustomScriptError("Script content is empty.")
    CUSTOM_SCRIPTS_DIR.mkdir(parents=True, exist_ok=True)
    fd, temp_name = tempfile.mkstemp(
        prefix="validate-", suffix=".nse", dir=CUSTOM_SCRIPTS_DIR
    )
    path = Path(temp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(content)
        return_code, output = await _run_command(
            ["nmap", "--script-help", str(path)], timeout=20
        )
        lowered = output.lower()
        ok = return_code == 0 and not any(
            marker in lowered
            for marker in ("failed to initialize", "quitting!", "syntax error", "error:")
        )
        metadata = None
        warnings: list[str] = []
        try:
            parsed = parse_nse_file(path, custom=True)
            metadata = {
                "id": f"custom:{Path(filename).stem}",
                "categories": parsed["categories"],
                "description": parsed["description"],
                "args_count": parsed["args_count"],
            }
            if not parsed["description"] or parsed["description"] == "No description provided.":
                warnings.append("Add a description block so the script is discoverable in the explorer.")
            if parsed["categories"] == ["uncategorized"]:
                warnings.append("Add a categories table (for example categories = {\"safe\", \"discovery\"}).")
        except Exception as exc:
            warnings.append(f"Could not parse NSE metadata: {exc}")
        return {
            "ok": ok,
            "exit_code": return_code,
            "output": output[-12_000:],
            "metadata": metadata,
            "warnings": warnings,
        }
    finally:
        try:
            path.unlink(missing_ok=True)
        except OSError:
            pass


async def probe_custom_script(
    filename: str,
    target: str,
    ports: str,
    script_args: dict[str, str] | None = None,
    timeout: float = 120,
) -> dict:
    safe_custom_filename(filename)
    path = (CUSTOM_SCRIPTS_DIR / filename).resolve()
    if path.parent != CUSTOM_SCRIPTS_DIR.resolve() or not path.is_file():
        raise CustomScriptError("Save the custom script before running a probe.")
    command = [
        "nmap",
        "-sT",
        "-Pn",
        "-sV",
        "-p",
        ports or "80",
        "--script",
        str(path),
    ]
    compiled = compile_script_args(script_args or {})
    if compiled:
        command += ["--script-args", compiled]
    command.append(target)
    return_code, output = await _run_command(command, timeout=timeout)
    return {
        "ok": return_code == 0,
        "exit_code": return_code,
        "command": " ".join(command[:7]) + " …",
        "output": output[-30_000:],
    }
