"""Async Nmap process orchestration with live WebSocket events."""

from __future__ import annotations

import asyncio
import os
import re
import signal
import subprocess
import tempfile
import time
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import WebSocket

from ..config import DATA_DIR, MAX_OUTPUT_BYTES, MAX_TERMINAL_LINES, SCAN_EVENT_HISTORY
from ..runtime_paths import find_nmap, nmap_missing_message
from ..schemas import ScanConfig
from . import scan_store
from .command_builder import (
    build_elevated_command,
    build_single_command,
    build_stage1_command,
    build_stage2_command,
    effective_scripts_for_host,
    is_elevated,
    quote_command,
)
from .nmap_xml import NmapXmlError, parse_nmap_xml


class ScanStopped(Exception):
    pass


class ScanFailed(Exception):
    pass


_ROOT_PRIVILEGE_RE = re.compile(
    r"requires root privileges|You requested a scan type which requires root privileges",
    re.IGNORECASE,
)
_ROOT_PRIVILEGE_MESSAGE = (
    "Nmap reported that this scan requires administrator/root privileges. "
    "Run NmapForge as Administrator or root, or switch to a TCP connect scan (-sT)."
)


# Root-side supervisor used for pkexec scans. It runs Nmap as a child, watches a
# user-writable control file for pause/resume/stop commands, and terminates the
# child if the NmapForge process disappears. This keeps pause/stop and window
# cleanup working even though the UI itself is unprivileged.
_PKEXEC_WRAPPER = r"""
control="$1"
parent="$2"
shift 2
"$@" &
child=$!
(
  while kill -0 "$parent" 2>/dev/null; do sleep 0.25; done
  kill -TERM "$child" 2>/dev/null
) &
watcher=$!
while kill -0 "$child" 2>/dev/null; do
  if [ -f "$control" ] && [ ! -L "$control" ]; then
    pending="$control.$$"
    if mv -f -- "$control" "$pending" 2>/dev/null; then
      action=$(cat -- "$pending" 2>/dev/null)
      rm -f -- "$pending"
      case "$action" in
        pause) kill -STOP "$child" 2>/dev/null ;;
        resume) kill -CONT "$child" 2>/dev/null ;;
        stop) kill -TERM "$child" 2>/dev/null ;;
        kill) kill -KILL "$child" 2>/dev/null ;;
      esac
    fi
  elif [ -e "$control" ] || [ -L "$control" ]; then
    rm -f -- "$control"
  fi
  sleep 0.1
done
wait "$child"
status=$?
kill "$watcher" 2>/dev/null
wait "$watcher" 2>/dev/null
exit "$status"
"""


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class EventHub:
    """Fan out live scan events and retain a replay buffer per scan."""

    def __init__(self) -> None:
        self._clients: dict[str, set[WebSocket]] = {}
        self._history: dict[str, deque[dict]] = {}
        self._locks: dict[str, asyncio.Lock] = {}

    def _lock(self, scan_id: str) -> asyncio.Lock:
        if scan_id not in self._locks:
            self._locks[scan_id] = asyncio.Lock()
        return self._locks[scan_id]

    async def connect(self, scan_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._clients.setdefault(scan_id, set()).add(websocket)
        history = list(self._history.get(scan_id, []))
        for event in history:
            try:
                await websocket.send_json(event)
            except Exception:
                break

    def disconnect(self, scan_id: str, websocket: WebSocket) -> None:
        clients = self._clients.get(scan_id)
        if clients:
            clients.discard(websocket)
            if not clients:
                self._clients.pop(scan_id, None)

    async def publish(self, scan_id: str, event_type: str, data: dict[str, Any]) -> None:
        event = {"type": event_type, "data": data, "ts": _now()}
        history = self._history.setdefault(scan_id, deque(maxlen=SCAN_EVENT_HISTORY))
        history.append(event)
        clients = list(self._clients.get(scan_id, set()))
        if not clients:
            return
        async with self._lock(scan_id):
            dead: list[WebSocket] = []
            for client in clients:
                try:
                    await asyncio.wait_for(client.send_json(event), timeout=2.0)
                except Exception:
                    dead.append(client)
            for client in dead:
                self.disconnect(scan_id, client)

    def replay(self, scan_id: str) -> list[dict]:
        return list(self._history.get(scan_id, []))


class ScanManager:
    def __init__(self) -> None:
        self.hub = EventHub()
        self.tasks: dict[str, asyncio.Task] = {}
        self.processes: dict[str, asyncio.subprocess.Process] = {}
        self.paused: dict[str, bool] = {}
        self.stopping: set[str] = set()
        self.elevated_scans: set[str] = set()
        self.root_required: set[str] = set()
        self.controls: dict[str, Path] = {}
        self.logs: dict[str, list[str]] = {}
        self.progress_values: dict[str, float] = {}
        self._lock = asyncio.Lock()

    def is_active(self, scan_id: str) -> bool:
        task = self.tasks.get(scan_id)
        return bool(task and not task.done())

    def start(self, scan_id: str, config: ScanConfig) -> None:
        if self.is_active(scan_id):
            raise RuntimeError("Scan is already running")
        self.logs[scan_id] = []
        task = asyncio.create_task(self._run(scan_id, config), name=f"nmapforge-{scan_id}")
        self.tasks[scan_id] = task
        task.add_done_callback(lambda _task, sid=scan_id: self._cleanup(sid))

    def _cleanup(self, scan_id: str) -> None:
        task = self.tasks.get(scan_id)
        if task and task.done():
            self.tasks.pop(scan_id, None)
        self.processes.pop(scan_id, None)
        self.paused.pop(scan_id, None)
        self.stopping.discard(scan_id)
        self.elevated_scans.discard(scan_id)
        self.root_required.discard(scan_id)
        control = self.controls.pop(scan_id, None)
        if control is not None:
            try:
                control.unlink(missing_ok=True)
            except OSError:
                pass

    async def pause(self, scan_id: str) -> None:
        if not self.is_active(scan_id) or self.paused.get(scan_id):
            raise ValueError("Scan is not running or is already paused.")
        self.paused[scan_id] = True
        scan_store.update_scan(scan_id, status="paused")
        await self._signal_current(scan_id, "pause")
        await self.hub.publish(scan_id, "status", {"status": "paused", "message": "Scan paused"})

    async def resume(self, scan_id: str) -> None:
        if not self.is_active(scan_id) or not self.paused.get(scan_id):
            raise ValueError("Scan is not paused.")
        self.paused.pop(scan_id, None)
        scan_store.update_scan(scan_id, status="running")
        await self._signal_current(scan_id, "resume")
        await self.hub.publish(scan_id, "status", {"status": "running", "message": "Scan resumed"})

    async def stop(self, scan_id: str) -> None:
        if not self.is_active(scan_id):
            raise ValueError("Scan is not running.")
        self.stopping.add(scan_id)
        self.paused.pop(scan_id, None)
        scan_store.update_scan(scan_id, status="stopping")
        await self.hub.publish(scan_id, "status", {"status": "stopping", "message": "Stopping scan"})
        await self._signal_current(scan_id, "terminate")
        asyncio.create_task(self._force_kill_later(scan_id))

    async def _force_kill_later(self, scan_id: str) -> None:
        await asyncio.sleep(4)
        if scan_id in self.processes:
            await self._signal_current(scan_id, "kill")

    async def _signal_current(self, scan_id: str, action: str) -> None:
        control = self.controls.get(scan_id)
        if control is not None:
            command = {
                "pause": "pause",
                "resume": "resume",
                "terminate": "stop",
                "kill": "kill",
            }.get(action)
            if command:
                try:
                    control.write_text(command, encoding="utf-8")
                    return
                except OSError:
                    pass
        process = self.processes.get(scan_id)
        if not process or process.returncode is not None:
            return
        try:
            if os.name == "nt":  # pragma: no cover - Windows specific
                if action == "pause" or action == "resume":
                    _windows_suspend_resume(process.pid, resume=action == "resume")
                elif action == "terminate":
                    process.terminate()
                else:
                    process.kill()
            else:
                if action == "pause":
                    os.killpg(os.getpgid(process.pid), signal.SIGSTOP)
                elif action == "resume":
                    os.killpg(os.getpgid(process.pid), signal.SIGCONT)
                elif action == "terminate":
                    pgid = os.getpgid(process.pid)
                    os.killpg(pgid, signal.SIGCONT)
                    os.killpg(pgid, signal.SIGTERM)
                else:
                    os.killpg(os.getpgid(process.pid), signal.SIGKILL)
        except (ProcessLookupError, PermissionError, OSError):
            pass

    async def shutdown(self) -> None:
        for scan_id in list(self.tasks):
            self.stopping.add(scan_id)
            await self._signal_current(scan_id, "kill")
            task = self.tasks.get(scan_id)
            if task:
                task.cancel()
        for task in list(self.tasks.values()):
            try:
                await task
            except (Exception, asyncio.CancelledError):
                pass

    def terminate_all_sync(self) -> None:
        """Last-resort cleanup for desktop shutdown (safe outside the event loop)."""
        for control in list(self.controls.values()):
            try:
                control.write_text("kill", encoding="utf-8")
            except OSError:
                pass
        processes = [p for p in self.processes.values() if p.returncode is None]
        for process in processes:
            try:
                if os.name == "nt":  # pragma: no cover - Windows specific
                    process.terminate()
                else:
                    os.killpg(os.getpgid(process.pid), signal.SIGTERM)
            except (ProcessLookupError, PermissionError, OSError):
                try:
                    process.terminate()
                except (ProcessLookupError, PermissionError, OSError):
                    pass
        if processes and os.name != "nt":
            time.sleep(0.6)
            for process in processes:
                if process.returncode is not None:
                    continue
                try:
                    os.killpg(os.getpgid(process.pid), signal.SIGKILL)
                except (ProcessLookupError, PermissionError, OSError):
                    pass
        self.processes.clear()

    async def _check_stop(self, scan_id: str) -> None:
        if scan_id in self.stopping:
            raise ScanStopped()
        while self.paused.get(scan_id):
            await asyncio.sleep(0.2)
            if scan_id in self.stopping:
                raise ScanStopped()

    def _append_log(self, scan_id: str, line: str) -> None:
        buffer = self.logs.setdefault(scan_id, [])
        buffer.append(line)
        if len(buffer) > MAX_TERMINAL_LINES:
            del buffer[: len(buffer) - MAX_TERMINAL_LINES]

    async def _terminal(self, scan_id: str, line: str, stage: int | None = None) -> None:
        self._append_log(scan_id, line)
        await self.hub.publish(scan_id, "log", {"line": line, "stage": stage})

    async def _flush_logs(self, scan_id: str) -> None:
        text = "\n".join(self.logs.get(scan_id, []))
        await asyncio.to_thread(scan_store.update_scan, scan_id, raw_output=text)

    async def _run(self, scan_id: str, config: ScanConfig) -> None:
        scan_store.update_scan(scan_id, status="running", stage=1, progress=1)
        await self.hub.publish(
            scan_id,
            "status",
            {"status": "running", "message": "Scan started", "mode": config.mode},
        )
        try:
            if config.mode == "two-stage":
                await self._run_pipeline(scan_id, config)
            else:
                await self._run_single(scan_id, config)
        except asyncio.CancelledError:
            await self._terminal(scan_id, "\n[NmapForge] Scan task cancelled.")
            await self._finish_stopped(scan_id)
            raise
        except ScanStopped:
            await self._terminal(scan_id, "\n[NmapForge] Scan stopped by user.")
            await self._finish_stopped(scan_id)
        except ScanFailed as exc:
            await self._fail(scan_id, str(exc))
        except NmapXmlError as exc:
            await self._fail(scan_id, f"Could not parse Nmap results: {exc}")
        except FileNotFoundError:
            await self._fail(scan_id, nmap_missing_message())
        except Exception as exc:  # pragma: no cover - defensive final boundary
            await self._fail(scan_id, f"Unexpected scanner error: {exc}")
        finally:
            await self._flush_logs(scan_id)

    async def _fail(self, scan_id: str, message: str) -> None:
        await self._terminal(scan_id, f"\n[NmapForge] ERROR: {message}")
        scan_store.mark_finished(scan_id, "failed", error=message)
        await self.hub.publish(scan_id, "status", {"status": "failed", "message": message})

    async def _finish_stopped(self, scan_id: str) -> None:
        scan_store.mark_finished(scan_id, "stopped")
        await self.hub.publish(scan_id, "status", {"status": "stopped", "message": "Scan stopped"})

    async def _prepare_command(
        self, scan_id: str, command: list[str], config: ScanConfig, stage: int
    ) -> tuple[list[str], list[str]]:
        """Return ``(display_command, executable_command)`` for a scan stage."""
        effective, reasons, via_pkexec = build_elevated_command(command, config)
        if reasons and not via_pkexec:
            raise ScanFailed(
                "This scan needs elevated privileges ("
                + ", ".join(reasons)
                + "), but graphical elevation is not available. Run NmapForge as "
                "Administrator/root, or switch to a TCP connect scan (-sT)."
            )
        if via_pkexec:
            self.elevated_scans.add(scan_id)
            DATA_DIR.mkdir(parents=True, exist_ok=True)
            fd, control_name = tempfile.mkstemp(
                prefix=f"{scan_id}-s{stage}-", suffix=".control", dir=DATA_DIR
            )
            os.close(fd)
            control = Path(control_name)
            self.controls[scan_id] = control
            executable = [
                effective[0],
                "/bin/sh",
                "-c",
                _PKEXEC_WRAPPER,
                "nmapforge-elevated",
                str(control),
                str(os.getpid()),
                *effective[1:],
            ]
            await self._terminal(
                scan_id,
                "[NmapForge] Requesting administrator approval via pkexec for "
                + ", ".join(reasons)
                + ".",
                stage,
            )
            return effective, executable
        return effective, effective

    async def _run_single(self, scan_id: str, config: ScanConfig) -> None:
        display_command, command = await self._prepare_command(
            scan_id, build_single_command(config), config, 1
        )
        command_text = quote_command(display_command)
        scan_store.mark_running(scan_id, command_text, stage=1)
        await self.hub.publish(scan_id, "command", {"command": command_text, "stage": 1})
        await self._terminal(scan_id, f"$ {command_text}", 1)
        xml_text, return_code = await self._execute(
            scan_id, command, stage=1, progress_base=2, progress_span=95
        )
        await self._check_stop(scan_id)
        if return_code != 0:
            if scan_id in self.root_required:
                raise ScanFailed(_ROOT_PRIVILEGE_MESSAGE)
            raise ScanFailed(f"Nmap exited with code {return_code}. See the trace for details.")
        if not xml_text.strip():
            raise ScanFailed("Nmap produced no XML output.")
        parsed = parse_nmap_xml(xml_text)
        summary = await asyncio.to_thread(scan_store.save_results, scan_id, parsed, 1, xml_text)
        await self._terminal(
            scan_id,
            f"[NmapForge] Discovered {summary['counts']['hosts']} live host(s), "
            f"{summary['counts']['ports']} open port(s), {summary['counts']['scripts']} NSE result(s).",
            1,
        )
        scan_store.mark_finished(scan_id, "completed", exit_code=return_code, progress=100)
        record = await asyncio.to_thread(scan_store.get_scan, scan_id)
        await self.hub.publish(
            scan_id,
            "result",
            {
                "summary": record.get("summary") if record else summary,
                "counts": summary.get("counts", {}),
                "stage": 1,
            },
        )
        await self.hub.publish(
            scan_id, "status", {"status": "completed", "message": "Scan completed"}
        )

    async def _run_pipeline(self, scan_id: str, config: ScanConfig) -> None:
        display_command, stage1_command = await self._prepare_command(
            scan_id, build_stage1_command(config), config, 1
        )
        stage1_text = quote_command(display_command)
        scan_store.mark_running(scan_id, stage1_text, stage=1)
        await self.hub.publish(
            scan_id,
            "stage",
            {
                "stage": 1,
                "label": "Fast discovery",
                "command": stage1_text,
                "status": "running",
            },
        )
        await self.hub.publish(scan_id, "command", {"command": stage1_text, "stage": 1})
        await self._terminal(scan_id, f"\n$ {stage1_text}", 1)
        stage1_xml, return_code = await self._execute(
            scan_id, stage1_command, stage=1, progress_base=1, progress_span=34
        )
        await self._check_stop(scan_id)
        if return_code != 0:
            if scan_id in self.root_required:
                raise ScanFailed(_ROOT_PRIVILEGE_MESSAGE)
            raise ScanFailed(f"Stage 1 discovery failed (Nmap exit code {return_code}).")
        if not stage1_xml.strip():
            raise ScanFailed("Stage 1 produced no XML output.")
        parsed_stage1 = parse_nmap_xml(stage1_xml)
        await asyncio.to_thread(scan_store.save_results, scan_id, parsed_stage1, 1, stage1_xml)
        hosts = [host for host in parsed_stage1["hosts"] if host.get("ports")]
        await self.hub.publish(
            scan_id,
            "stage",
            {
                "stage": 1,
                "label": "Fast discovery",
                "command": stage1_text,
                "status": "completed",
                "hosts_with_ports": len(hosts),
            },
        )
        await self._terminal(
            scan_id,
            f"[NmapForge] Stage 1 complete: {len(hosts)} host(s) with open ports.",
            1,
        )
        if not hosts:
            scan_store.mark_finished(scan_id, "completed", exit_code=0, progress=100)
            record = await asyncio.to_thread(scan_store.get_scan, scan_id)
            await self.hub.publish(
                scan_id,
                "result",
                {"summary": record.get("summary") if record else {}, "stage": 1},
            )
            await self.hub.publish(
                scan_id,
                "status",
                {
                    "status": "completed",
                    "message": "Discovery completed; no open ports were found for Stage 2.",
                },
            )
            return
        await self._check_stop(scan_id)
        plans: list[dict] = []
        failures = 0
        for index, host in enumerate(hosts):
            await self._check_stop(scan_id)
            tcp_ports = sorted(
                {
                    port["port"]
                    for port in host["ports"]
                    if port["protocol"] == "tcp" and port["state"] == "open"
                }
            )
            udp_ports = sorted(
                {
                    port["port"]
                    for port in host["ports"]
                    if port["protocol"] == "udp" and port["state"] == "open"
                }
            )
            if not tcp_ports and not udp_ports:
                continue
            port_parts: list[str] = []
            if tcp_ports:
                port_parts.append(
                    ",".join(str(port) for port in tcp_ports)
                    if not udp_ports
                    else "T:" + ",".join(str(port) for port in tcp_ports)
                )
            if udp_ports:
                port_parts.append("U:" + ",".join(str(port) for port in udp_ports))
            port_spec = ",".join(port_parts)
            scripts = effective_scripts_for_host(
                config, {"tcp": tcp_ports, "udp": udp_ports}
            )
            auto_scripts = [script for script in scripts if script not in config.scripts]
            plan = {
                "host": host["host_key"],
                "ports": port_spec,
                "tcp_ports": tcp_ports,
                "udp_ports": udp_ports,
                "scripts": scripts,
                "auto_scripts": auto_scripts,
            }
            plans.append(plan)
            display_command, command = await self._prepare_command(
                scan_id,
                build_stage2_command(config, host["host_key"], [port_spec], scripts),
                config,
                2,
            )
            command_text = quote_command(display_command)
            scan_store.update_scan(scan_id, stage=2, command=command_text)
            await self.hub.publish(
                scan_id,
                "stage",
                {
                    "stage": 2,
                    "host": host["host_key"],
                    "index": index,
                    "total": len(hosts),
                    "label": "Targeted deep enumeration",
                    "command": command_text,
                    "status": "running",
                    "plan": plan,
                },
            )
            await self.hub.publish(scan_id, "plan", plan)
            await self._terminal(
                scan_id,
                f"\n[NmapForge] Stage 2 · {host['host_key']} · ports {port_spec} · "
                f"{len(scripts)} script(s)"
                + (f" · auto-queued {', '.join(auto_scripts)}" if auto_scripts else ""),
                2,
            )
            await self._terminal(scan_id, f"$ {command_text}", 2)
            base = 38 + (index / len(hosts)) * 58
            span = (1 / len(hosts)) * 58
            try:
                stage2_xml, stage2_rc = await self._execute(
                    scan_id,
                    command,
                    stage=2,
                    progress_base=base,
                    progress_span=span,
                )
                await self._check_stop(scan_id)
                if stage2_rc != 0:
                    failures += 1
                    await self._terminal(
                        scan_id,
                        _ROOT_PRIVILEGE_MESSAGE
                        if scan_id in self.root_required
                        else f"[NmapForge] Stage 2 for {host['host_key']} exited with code {stage2_rc}.",
                        2,
                    )
                    continue
                if stage2_xml.strip():
                    parsed_stage2 = parse_nmap_xml(stage2_xml)
                    await asyncio.to_thread(
                        scan_store.save_results,
                        scan_id,
                        parsed_stage2,
                        2,
                        stage2_xml,
                        {"stage2_plans": plans},
                    )
                    record = await asyncio.to_thread(scan_store.get_scan, scan_id)
                    await self.hub.publish(
                        scan_id,
                        "result",
                        {
                            "summary": record.get("summary") if record else {},
                            "host": host["host_key"],
                            "stage": 2,
                        },
                    )
                progress = min(97, 38 + ((index + 1) / len(hosts)) * 58)
                scan_store.update_scan(scan_id, progress=progress)
                await self.hub.publish(
                    scan_id,
                    "progress",
                    {"progress": progress, "stage": 2, "host": host["host_key"]},
                )
            except ScanStopped:
                raise
            except NmapXmlError as exc:
                failures += 1
                await self._terminal(
                    scan_id,
                    f"[NmapForge] Could not parse Stage 2 XML for {host['host_key']}: {exc}",
                    2,
                )
            except Exception as exc:
                failures += 1
                await self._terminal(
                    scan_id,
                    f"[NmapForge] Stage 2 failed for {host['host_key']}: {exc}",
                    2,
                )
        final_status = "completed" if failures < len(plans) else "failed"
        error = (
            f"Stage 2 failed for {failures} of {len(plans)} host(s)."
            if failures
            else None
        )
        if error and scan_id in self.root_required:
            error = f"{error} {_ROOT_PRIVILEGE_MESSAGE}"
        record = await asyncio.to_thread(scan_store.get_scan, scan_id)
        summary = (record or {}).get("summary", {})
        summary["stage2_plans"] = plans
        summary["stage2_failures"] = failures
        await asyncio.to_thread(scan_store.update_scan, scan_id, summary_json=summary)
        scan_store.mark_finished(
            scan_id,
            final_status,
            exit_code=0 if failures == 0 else 1,
            error=error,
            progress=100,
        )
        record = await asyncio.to_thread(scan_store.get_scan, scan_id)
        await self.hub.publish(
            scan_id,
            "result",
            {"summary": record.get("summary") if record else summary, "stage": 2},
        )
        await self.hub.publish(
            scan_id,
            "status",
            {
                "status": final_status,
                "message": "Enumeration completed"
                if final_status == "completed"
                else error or "Enumeration completed with errors",
            },
        )

    async def _execute(
        self,
        scan_id: str,
        command: list[str],
        *,
        stage: int,
        progress_base: float,
        progress_span: float,
    ) -> tuple[str, int]:
        await self._check_stop(scan_id)
        nmap_bin = find_nmap()
        if not nmap_bin:
            raise ScanFailed(nmap_missing_message())
        command = [
            nmap_bin if Path(part).name.lower() in {"nmap", "nmap.exe"} else part
            for part in command
        ]
        fd, tmp_name = tempfile.mkstemp(prefix=f"{scan_id}-s{stage}-", suffix=".xml")
        os.close(fd)
        xml_path = Path(tmp_name)
        stderr_task: asyncio.Task | None = None
        process: asyncio.subprocess.Process | None = None
        total_stdout = 0
        master_fd: int | None = None
        slave_fd: int | None = None
        try:
            kwargs: dict[str, Any] = {}
            # Nmap buffers XML when stdout is a pipe. A pseudo-terminal makes
            # libc line-buffer stdout so the <taskprogress> elements from
            # --stats-every arrive live, while -oX - still emits pure XML.
            stdout_arg: Any = asyncio.subprocess.PIPE
            stdin_arg: Any = asyncio.subprocess.DEVNULL
            if os.name != "nt":
                import fcntl
                import pty
                import struct
                import termios
                import tty

                master_fd, slave_fd = pty.openpty()
                tty.setraw(slave_fd)
                try:
                    fcntl.ioctl(
                        slave_fd,
                        termios.TIOCSWINSZ,
                        struct.pack("HHHH", 40, 120, 0, 0),
                    )
                except OSError:
                    pass
                stdout_arg = slave_fd
                stdin_arg = slave_fd

                def _make_controlling_tty() -> None:
                    # Nmap only emits interactive stats/taskprogress when it has
                    # a controlling terminal. This also makes XML output line-
                    # buffered, so taskprogress arrives while the scan is live.
                    # Use the PTY slave fd rather than fd 0: uvloop invokes
                    # preexec_fn before it remaps stdin/stdout.
                    os.setsid()
                    fcntl.ioctl(slave_fd, termios.TIOCSCTTY, 0)

                kwargs["preexec_fn"] = _make_controlling_tty
            else:  # pragma: no cover - Windows specific
                kwargs["creationflags"] = (
                    getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
                    | getattr(subprocess, "CREATE_NO_WINDOW", 0)
                )
            process = await asyncio.create_subprocess_exec(
                *command,
                stdin=stdin_arg,
                stdout=stdout_arg,
                stderr=asyncio.subprocess.PIPE,
                **kwargs,
            )
            if slave_fd is not None:
                os.close(slave_fd)
                slave_fd = None
            self.processes[scan_id] = process
            started = time.monotonic()
            stderr_task = asyncio.create_task(
                self._read_stderr(
                    scan_id,
                    process,
                    stage=stage,
                    progress_base=progress_base,
                    progress_span=progress_span,
                    started=started,
                )
            )
            with xml_path.open("wb") as handle:
                if master_fd is not None:
                    os.set_blocking(master_fd, False)
                progress_tail = ""
                seen_progress: set[tuple[str, int]] = set()
                max_progress = progress_base
                while True:
                    if master_fd is not None:
                        try:
                            chunk = os.read(master_fd, 64 * 1024)
                        except BlockingIOError:
                            if process.returncode is not None:
                                # Give the terminal slave a moment to close.
                                await asyncio.sleep(0.03)
                            else:
                                await asyncio.sleep(0.025)
                            continue
                        except OSError:
                            break
                    else:
                        assert process.stdout is not None
                        chunk = await process.stdout.read(64 * 1024)
                    if not chunk:
                        break
                    total_stdout += len(chunk)
                    if total_stdout > MAX_OUTPUT_BYTES:
                        await self._signal_current(scan_id, "kill")
                        raise ScanFailed(
                            f"Nmap XML exceeded the {MAX_OUTPUT_BYTES // (1024 * 1024)} MiB output limit."
                        )
                    handle.write(chunk)
                    progress_tail += chunk.decode("utf-8", errors="replace")
                    if len(progress_tail) > 4096:
                        progress_tail = progress_tail[-2048:]
                    for match in re.finditer(r"<taskprogress\s+([^>]*?)/>", progress_tail):
                        attrs_text = match.group(1)
                        attrs = dict(re.findall(r'(\w+)="([^"]*)"', attrs_text))
                        if "percent" not in attrs:
                            continue
                        try:
                            percent = float(attrs["percent"])
                        except ValueError:
                            continue
                        task = attrs.get("task", "Nmap")
                        current_key = (task, int(percent))
                        if current_key in seen_progress:
                            continue
                        seen_progress.add(current_key)
                        progress = min(99.0, progress_base + (percent / 100.0) * progress_span)
                        progress = max(max_progress, progress)
                        max_progress = progress
                        scan_store.update_scan(scan_id, progress=round(progress, 1))
                        label = f"[stats] {task}: {percent:.2f}%"
                        if attrs.get("remaining"):
                            label += f" · {attrs['remaining']}s remaining"
                        await self._terminal(scan_id, label, stage)
                        await self.hub.publish(
                            scan_id,
                            "stats",
                            {
                                "raw": label,
                                "stage": stage,
                                "percent": percent,
                                "remaining": attrs.get("remaining"),
                                "task": task,
                                "progress": round(progress, 1),
                            },
                        )
            return_code = await process.wait()
            if stderr_task:
                try:
                    await stderr_task
                except Exception:
                    pass
            xml_text = xml_path.read_text(encoding="utf-8", errors="replace")
            return xml_text, return_code
        finally:
            if process is not None and process.returncode is None:
                try:
                    await self._signal_current(scan_id, "kill")
                    await asyncio.wait_for(process.wait(), timeout=6.0)
                except Exception:
                    try:
                        process.kill()
                    except (ProcessLookupError, PermissionError, OSError):
                        pass
            self.processes.pop(scan_id, None)
            control = self.controls.pop(scan_id, None)
            if control is not None:
                try:
                    control.unlink(missing_ok=True)
                except OSError:
                    pass
            if stderr_task and not stderr_task.done():
                stderr_task.cancel()
            if slave_fd is not None:
                try:
                    os.close(slave_fd)
                except OSError:
                    pass
            if master_fd is not None:
                try:
                    os.close(master_fd)
                except OSError:
                    pass
            try:
                xml_path.unlink(missing_ok=True)
            except OSError:
                pass

    async def _read_stderr(
        self,
        scan_id: str,
        process: asyncio.subprocess.Process,
        *,
        stage: int,
        progress_base: float,
        progress_span: float,
        started: float,
    ) -> None:
        assert process.stderr is not None
        while True:
            raw = await process.stderr.readline()
            if not raw:
                break
            text = raw.decode("utf-8", errors="replace").rstrip("\r\n")
            for piece in text.split("\r"):
                piece = piece.rstrip()
                if not piece:
                    continue
                if _ROOT_PRIVILEGE_RE.search(piece):
                    if scan_id not in self.root_required:
                        self.root_required.add(scan_id)
                        await self.hub.publish(
                            scan_id,
                            "notice",
                            {
                                "kind": "privilege",
                                "title": "Administrator/root required",
                                "message": _ROOT_PRIVILEGE_MESSAGE,
                                "suggestion": "-sT",
                            },
                        )
                await self._terminal(scan_id, piece, stage)
                stats = self._parse_stats(piece, stage)
                if stats:
                    percent = stats.get("percent")
                    if percent is not None:
                        progress = min(99.0, progress_base + (float(percent) / 100.0) * progress_span)
                    else:
                        progress = progress_base
                    stats["progress"] = round(progress, 1)
                    self.progress_values[scan_id] = progress
                    scan_store.update_scan(scan_id, progress=round(progress, 1))
                    await self.hub.publish(scan_id, "stats", stats)
                discovery = re.match(
                    r"Discovered open port (\d+)/(tcp|udp) on ([^\s]+)", piece
                )
                if discovery:
                    await self.hub.publish(
                        scan_id,
                        "discovery",
                        {
                            "port": int(discovery.group(1)),
                            "protocol": discovery.group(2),
                            "host": discovery.group(3),
                            "stage": stage,
                        },
                    )

    def _parse_stats(self, line: str, stage: int) -> dict | None:
        if not (
            "Stats:" in line
            or "Timing:" in line
            or "Nmap done" in line
            or "Scan Timing:" in line
        ):
            return None
        result: dict[str, Any] = {"raw": line, "stage": stage}
        elapsed_match = re.search(r"(\d+):(\d+):(\d+) elapsed", line)
        if elapsed_match:
            result["elapsed"] = (
                int(elapsed_match.group(1)) * 3600
                + int(elapsed_match.group(2)) * 60
                + int(elapsed_match.group(3))
            )
        completed = re.search(r"(\d+) hosts completed \((\d+) up\)", line)
        if completed:
            result["hosts_completed"] = int(completed.group(1))
            result["hosts_up"] = int(completed.group(2))
        percent = re.search(r"About ([\d.]+)% done", line)
        if percent:
            result["percent"] = float(percent.group(1))
        eta = re.search(r"ETC:\s*([^\s;)]+)", line)
        if eta:
            result["eta"] = eta.group(1)
        undergoing = re.search(r"\((\d+) undergoing ([^)]+)\)", line)
        if undergoing:
            result["undergoing"] = undergoing.group(2)
        done = re.search(
            r"Nmap done: (\d+) IP address(?:es)? \((\d+) hosts? up\) scanned in ([\d.]+) seconds",
            line,
        )
        if done:
            result["total_hosts"] = int(done.group(1))
            result["hosts_up"] = int(done.group(2))
            result["scan_seconds"] = float(done.group(3))
            result["percent"] = 100.0
        if "percent" not in result and "elapsed" not in result:
            return None
        return result


def _windows_suspend_resume(pid: int, resume: bool) -> None:  # pragma: no cover
    import ctypes

    process_suspend_resume = 0x0800
    handle = ctypes.windll.kernel32.OpenProcess(process_suspend_resume, False, pid)
    if not handle:
        return
    try:
        func = ctypes.windll.ntdll.NtResumeProcess if resume else ctypes.windll.ntdll.NtSuspendProcess
        func(handle)
    finally:
        ctypes.windll.kernel32.CloseHandle(handle)


manager = ScanManager()
