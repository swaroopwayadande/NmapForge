"""Nmap argument construction, validation warnings, and CLI round-tripping."""

from __future__ import annotations

import os
import re
import shlex
from pathlib import Path

from ..config import CUSTOM_SCRIPTS_DIR, NMAP_BIN, PKEXEC_BIN
from ..constants import HOST_DISCOVERY, RAW_REQUIRED_TECHNIQUES, SCAN_TECHNIQUES
from ..runtime_paths import find_nmap
from ..schemas import ScanConfig

_INTERNAL_OPTIONS = {"-oX", "--stats-every"}
_OUTPUT_OPTIONS = {"-oN", "-oG", "-oA", "-oS", "-oH", "--output"}
_TECHNIQUES = set(SCAN_TECHNIQUES)
_DISCOVERY_EXACT = set(HOST_DISCOVERY)
_EXTRA_VALUE_OPTIONS = {
    "--exclude",
    "--excludefile",
    "--exclude-ports",
    "--min-hostgroup",
    "--max-hostgroup",
    "--min-parallelism",
    "--max-parallelism",
    "--min-rtt-timeout",
    "--max-rtt-timeout",
    "--initial-rtt-timeout",
    "--max-os-tries",
    "--script-timeout",
    "--scanflags",
    "--ip-options",
    "--ttl",
    "--proxies",
    "--data-string",
    "-e",
    "-S",
}


def is_elevated() -> bool:
    """Best-effort administrator/root detection across platforms."""
    try:
        if hasattr(os, "geteuid"):
            return os.geteuid() == 0
        if os.name == "nt":  # pragma: no cover - exercised on Windows only
            import ctypes

            return bool(ctypes.windll.shell32.IsUserAnAdmin())  # type: ignore[attr-defined]
    except Exception:
        return False
    return False


def can_elevate() -> bool:
    """Whether an unprivileged Linux GUI can request root via pkexec."""
    return (
        os.name != "nt"
        and not is_elevated()
        and bool(PKEXEC_BIN)
        and Path(PKEXEC_BIN).is_file()
    )


def build_elevated_command(
    command: list[str], config: ScanConfig
) -> tuple[list[str], list[str], bool]:
    """Prefix ``pkexec`` when the selected options require root privileges.

    Returns ``(effective_command, reasons, used_pkexec)``. When elevation is
    needed but unavailable the original command is returned with its reasons so
    the caller can refuse to run and explain why.
    """
    if os.name == "nt" or is_elevated():
        return command, [], False
    reasons = require_root_for_config(config)
    if not reasons or not can_elevate():
        return command, reasons, False
    return [PKEXEC_BIN, *command], reasons, True


def target_tokens(target: str) -> list[str]:
    return [part for part in target.split() if part]


def quote_command(args: list[str]) -> str:
    return shlex.join(args)


def resolve_script_tokens(scripts: list[str]) -> tuple[list[str], list[str]]:
    """Resolve custom script IDs to absolute paths and report missing files."""
    tokens: list[str] = []
    missing: list[str] = []
    for script in scripts:
        if script.startswith("custom:"):
            stem = script.split(":", 1)[1]
            path = CUSTOM_SCRIPTS_DIR / f"{stem}.nse"
            if path.is_file():
                tokens.append(str(path))
            else:
                missing.append(script)
                tokens.append(script)
        else:
            tokens.append(script)
    return tokens, missing


def compile_script_args(args: dict[str, str]) -> str:
    """Compile the UI argument map into Nmap's comma-separated --script-args."""
    parts: list[str] = []
    for key, raw in args.items():
        value = str(raw).replace("\\", "\\\\").replace('"', '\\"')
        parts.append(f'{key}="{value}"')
    return ",".join(parts)


def require_root_for_config(config: ScanConfig) -> list[str]:
    reasons: list[str] = []
    raw_techniques = [tech for tech in config.scan_techniques if tech in RAW_REQUIRED_TECHNIQUES]
    if raw_techniques:
        reasons.append(f"raw-socket scan techniques ({', '.join(raw_techniques)})")
    raw_discovery = [
        option
        for option in config.host_discovery
        if option.startswith(("-PS", "-PA", "-PU", "-PE"))
    ]
    if raw_discovery:
        reasons.append(f"raw-socket host discovery ({', '.join(raw_discovery)})")
    if config.os_detection:
        reasons.append("OS detection (-O)")
    if config.decoys:
        reasons.append("decoy routing (-D)")
    if config.fragment or config.mtu:
        reasons.append("packet fragmentation")
    if config.spoof_mac:
        reasons.append("MAC spoofing")
    if config.source_port:
        reasons.append("source-port spoofing")
    if "--traceroute" in config.extra_args:
        reasons.append("traceroute (--traceroute)")
    if config.mode == "two-stage" and config.udp_discovery:
        reasons.append("UDP stage-1 discovery")
    return reasons


def privilege_warnings(config: ScanConfig, elevated: bool | None = None) -> list[str]:
    elevated = is_elevated() if elevated is None else elevated
    reasons = require_root_for_config(config)
    if reasons and not elevated:
        if can_elevate():
            return [
                "This configuration needs elevated privileges: "
                + ", ".join(reasons)
                + ". NmapForge will request administrator approval with pkexec before scanning."
            ]
        hints = [
            "This configuration needs elevated privileges: " + ", ".join(reasons) + ".",
            "Run NmapForge as Administrator/root, or switch to a TCP connect scan (-sT) "
            "for options that support it.",
        ]
        if os.name != "nt":
            hints.append("Install pkexec (policykit-1) to request elevation graphically.")
        return hints
    if not elevated and config.mode == "two-stage":
        return [
            "Mode B will use a TCP connect() discovery pass because NmapForge is not running as root.",
            "The deep stage still works, but SYN/UDP discovery and OS detection need elevated privileges.",
        ]
    return []


def _port_args(config: ScanConfig) -> list[str]:
    if config.port_mode == "all":
        return ["-p-"]
    if config.port_mode == "top":
        return ["--top-ports", str(config.top_ports)]
    if config.port_mode == "custom" and config.port_spec:
        return ["-p", config.port_spec]
    return []


def _performance_args(config: ScanConfig) -> list[str]:
    args = [f"-T{config.timing}"]
    if config.min_rate is not None:
        args += ["--min-rate", str(config.min_rate)]
    if config.max_rate is not None:
        args += ["--max-rate", str(config.max_rate)]
    if config.max_retries is not None:
        args += ["--max-retries", str(config.max_retries)]
    if config.host_timeout:
        args += ["--host-timeout", config.host_timeout]
    if config.scan_delay:
        args += ["--scan-delay", config.scan_delay]
    return args


def _evasion_args(config: ScanConfig) -> list[str]:
    args: list[str] = []
    if config.fragment:
        args.append("-f")
    if config.mtu:
        args += ["--mtu", str(config.mtu)]
    if config.decoys:
        args += ["-D", config.decoys]
    if config.source_port:
        args += ["--source-port", config.source_port]
    if config.data_length is not None:
        args += ["--data-length", str(config.data_length)]
    if config.spoof_mac:
        args += ["--spoof-mac", config.spoof_mac]
    if config.packet_trace:
        args.append("--packet-trace")
    return args


def _script_args(config: ScanConfig, scripts: list[str], stage2: bool = False) -> list[str]:
    args: list[str] = []
    if config.script_trace:
        args.append("--script-trace")
    if scripts:
        tokens, missing = resolve_script_tokens(scripts)
        # Missing custom scripts are intentionally left in place so Nmap emits a
        # clear loading error in the live trace.
        if tokens:
            args += ["--script", ",".join(tokens)]
        if missing:
            args  # kept for future non-fatal warning metadata
    compiled = compile_script_args(config.script_args)
    if compiled:
        args += ["--script-args", compiled]
    return args


def _build_standard(
    config: ScanConfig,
    *,
    targets: list[str],
    scripts: list[str] | None = None,
    port_override: str | None = None,
    force_deep: bool = False,
) -> list[str]:
    args = [NMAP_BIN]
    effective_scripts = config.scripts if scripts is None else scripts

    if force_deep:
        # Stage 2 bypasses host discovery and forces full version + default NSE.
        # Explicitly include UDP when an exact per-host port spec contains U:.
        if port_override and "U:" in port_override:
            args.append("-sU")
            if "T:" in port_override:
                args.append("-sS" if is_elevated() else "-sT")
        args.append("-Pn")
        args += ["-sV", "--version-intensity", "7"]
        args.append("-sC")
        if port_override:
            args += ["-p", port_override]
        else:
            args += _port_args(config)
        if config.version_all:
            args.remove("--version-intensity")
            args.remove("7")
            args.append("--version-all")
        if config.version_light:
            args.remove("--version-intensity")
            args.remove("7")
            args.append("--version-light")
    else:
        args += config.scan_techniques
        args += config.host_discovery
        args += _port_args(config)
        if config.service_detection:
            args.append("-sV")
            if config.version_all:
                args.append("--version-all")
            elif config.version_light:
                args.append("--version-light")
            else:
                args += ["--version-intensity", str(config.version_intensity)]
        if config.default_scripts:
            args.append("-sC")
        if config.os_detection:
            args.append("-O")
            if config.osscan_guess:
                args.append("--osscan-guess")

    args += _performance_args(config)
    args += _evasion_args(config)
    args += config.extra_args
    args += _script_args(config, effective_scripts, stage2=force_deep)
    args += ["-oX", "-", "--stats-every", "2s"]
    args += targets
    return args


def build_single_command(config: ScanConfig) -> list[str]:
    return _build_standard(config, targets=target_tokens(config.target), scripts=config.scripts)


def build_stage1_command(config: ScanConfig, elevated: bool | None = None) -> list[str]:
    elevated = is_elevated() if elevated is None else elevated
    technique = "-sS" if elevated else "-sT"
    args = [NMAP_BIN, technique, "-Pn"]
    if config.udp_discovery:
        udp_ports: list[int] = []
        for rule in config.rules:
            if rule.enabled and rule.protocol == "udp":
                udp_ports.extend(rule.ports)
        udp_ports = sorted(set(udp_ports) | {161})
        args += ["-sU", "-p", f"T:-,U:{','.join(str(p) for p in udp_ports)}"]
    else:
        args += ["-p-"]
    args += ["--min-rate", "2000", "--open", "-oX", "-", "--stats-every", "2s"]
    args += target_tokens(config.target)
    return args


def effective_scripts_for_host(
    config: ScanConfig,
    host_ports: dict[str, list[int]],
) -> list[str]:
    """Add enabled conditional-rule scripts that match a host's open ports."""
    scripts = list(config.scripts)
    if config.auto_rules:
        for rule in config.rules:
            if not rule.enabled:
                continue
            open_here = set(host_ports.get(rule.protocol, []))
            if open_here.intersection(rule.ports):
                scripts.extend(rule.scripts)
    return list(dict.fromkeys(scripts))


def build_stage2_command(
    config: ScanConfig,
    target: str,
    ports: list[str],
    scripts: list[str],
) -> list[str]:
    port_spec = ",".join(ports)
    return _build_standard(
        config,
        targets=[target],
        scripts=scripts,
        port_override=port_spec,
        force_deep=True,
    )


def build_stage2_template(config: ScanConfig) -> str:
    """Human-readable command template for the editable deep-stage preview."""
    ports: list[str] = []
    if config.udp_discovery:
        for rule in config.rules:
            if rule.enabled and rule.protocol == "udp":
                ports.extend(f"U:{port}" for port in rule.ports)
    ports += [f"T:{port}" for port in (80, 443)]
    scripts = list(config.scripts)
    if config.auto_rules:
        for rule in config.rules:
            if rule.enabled:
                scripts.extend(rule.scripts)
    scripts = list(dict.fromkeys(scripts))
    args = _build_standard(
        config,
        targets=["<HOST>"],
        scripts=scripts,
        port_override="<OPEN_PORTS>",
        force_deep=True,
    )
    return quote_command(args)


def build_preview(config: ScanConfig) -> dict:
    elevated = is_elevated()
    warnings = privilege_warnings(config, elevated)
    if not config.target:
        warnings.append("Enter at least one target before starting a scan.")
    if config.mode == "two-stage":
        stage1 = quote_command(build_stage1_command(config, elevated))
        stage2 = build_stage2_template(config)
        command = stage2
    else:
        stage1 = None
        command = quote_command(build_single_command(config))
        stage2 = None
        if not config.scan_techniques:
            warnings.append("No scan technique is selected; Nmap will choose its default.")
        if "-sn" in config.host_discovery:
            warnings.append("-sn disables port scanning and NSE; use it only for host discovery.")
    return {
        "command": command,
        "stage1": stage1,
        "stage2": stage2,
        "warnings": warnings,
        "requires_root": bool(require_root_for_config(config)),
        "elevated": elevated,
        "can_elevate": can_elevate(),
        "nmap_found": find_nmap() is not None,
    }


def _split_script_args(value: str) -> list[str]:
    parts: list[str] = []
    buf: list[str] = []
    quote = ""
    escaped = False
    for char in value:
        if escaped:
            buf.append(char)
            escaped = False
        elif char == "\\":
            escaped = True
            buf.append(char)
        elif quote:
            buf.append(char)
            if char == quote:
                quote = ""
        elif char in {'"', "'"}:
            quote = char
            buf.append(char)
        elif char == ",":
            parts.append("".join(buf))
            buf = []
        else:
            buf.append(char)
    parts.append("".join(buf))
    return parts


def _unquote(value: str) -> str:
    value = value.strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
        inner = value[1:-1]
        return inner.replace('\\"', '"').replace("\\\\", "\\")
    return value


def _parse_script_args(value: str) -> dict[str, str]:
    parsed: dict[str, str] = {}
    for piece in _split_script_args(value):
        piece = piece.strip()
        if not piece:
            continue
        if "=" in piece:
            key, raw = piece.split("=", 1)
            key = key.strip()
            if re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.\-]*", key):
                parsed[key] = _unquote(raw)
        elif re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.\-]*", piece):
            parsed[piece] = ""
    return parsed


def _parse_scripts(value: str) -> list[str]:
    found: list[str] = []
    for piece in value.split(","):
        piece = piece.strip()
        if not piece:
            continue
        path = Path(piece)
        try:
            if path.is_file() and path.resolve().parent == CUSTOM_SCRIPTS_DIR.resolve():
                found.append(f"custom:{path.stem}")
                continue
        except OSError:
            pass
        if re.fullmatch(r"(?:custom:)?[A-Za-z0-9_.\-*?]+", piece):
            found.append(piece)
    return under_unique(found)


def under_unique(values: list[str]) -> list[str]:
    return list(dict.fromkeys(values))


def parse_command_text(command: str, base: ScanConfig, preserve_target: bool = False) -> ScanConfig:
    """Best-effort round trip from an edited Nmap command back into ScanConfig."""
    try:
        tokens = shlex.split(command)
    except ValueError as exc:
        raise ValueError(f"Could not tokenize the command: {exc}") from exc
    if tokens and tokens[0] == "sudo":
        tokens.pop(0)
    if tokens and Path(tokens[0]).name.lower() in {"nmap", "nmap.exe"}:
        tokens.pop(0)

    config = base.model_copy(deep=True)
    config.scan_techniques = []
    config.host_discovery = []
    config.port_mode = "default"
    config.port_spec = ""
    config.top_ports = 1000
    config.service_detection = False
    config.default_scripts = False
    config.version_intensity = 7
    config.version_light = False
    config.version_all = False
    config.os_detection = False
    config.osscan_guess = False
    config.timing = 4
    config.min_rate = None
    config.max_rate = None
    config.max_retries = None
    config.host_timeout = ""
    config.scan_delay = ""
    config.fragment = False
    config.mtu = None
    config.decoys = ""
    config.source_port = ""
    config.data_length = None
    config.spoof_mac = ""
    config.scripts = []
    config.script_args = {}
    config.script_trace = False
    config.packet_trace = False
    config.extra_args = []
    targets: list[str] = []
    idx = 0

    def take_value(token: str, i: int) -> tuple[str, int] | None:
        if "=" in token and token.startswith("--"):
            return token.split("=", 1)[1], i
        if i + 1 < len(tokens):
            return tokens[i + 1], i + 1
        return None

    while idx < len(tokens):
        token = tokens[idx]
        if token in {"<HOST>", "<host>", "<OPEN_PORTS>", "<open-ports>"}:
            idx += 1
            continue
        if token in _TECHNIQUES:
            config.scan_techniques.append(token)
        elif token in _DISCOVERY_EXACT:
            config.host_discovery.append(token)
        elif token.startswith(("-PS", "-PA", "-PU")):
            config.host_discovery.append(token)
        elif token == "-sV":
            config.service_detection = True
        elif token == "-sC":
            config.default_scripts = True
        elif token == "-O":
            config.os_detection = True
        elif token == "--osscan-guess":
            config.osscan_guess = True
        elif token == "--version-light":
            config.version_light = True
            config.service_detection = True
        elif token == "--version-all":
            config.version_all = True
            config.service_detection = True
        elif token == "--version-intensity" or token.startswith("--version-intensity="):
            got = take_value(token, idx)
            if got:
                raw, idx = got
                try:
                    config.version_intensity = max(0, min(9, int(raw)))
                except ValueError:
                    pass
        elif token == "-p-" or token == "-p":
            got = take_value(token, idx)
            if token == "-p-" or not got:
                config.port_mode = "all"
            else:
                raw, idx = got
                if raw == "<OPEN_PORTS>":
                    pass
                elif raw.startswith("-"):
                    config.port_mode = "all"
                else:
                    config.port_mode = "custom"
                    config.port_spec = raw
        elif token.startswith("-p") and len(token) > 2:
            value = token[2:]
            if value == "-":
                config.port_mode = "all"
            else:
                config.port_mode = "custom"
                config.port_spec = value
        elif token == "--top-ports" or token.startswith("--top-ports="):
            got = take_value(token, idx)
            if got:
                raw, idx = got
                try:
                    config.top_ports = max(1, min(65535, int(raw)))
                    config.port_mode = "top"
                except ValueError:
                    pass
        elif token.startswith("-T") and len(token) >= 3 and token[2:].isdigit():
            config.timing = max(0, min(5, int(token[2:])))
        elif token == "-T":
            got = take_value(token, idx)
            if got:
                raw, idx = got
                if raw.isdigit():
                    config.timing = max(0, min(5, int(raw)))
        elif token in {"--min-rate", "--max-rate", "--max-retries", "--host-timeout", "--scan-delay"}:
            got = take_value(token, idx)
            if got:
                raw, idx = got
                try:
                    if token == "--min-rate":
                        config.min_rate = int(raw)
                    elif token == "--max-rate":
                        config.max_rate = int(raw)
                    elif token == "--max-retries":
                        config.max_retries = int(raw)
                    elif token == "--host-timeout":
                        config.host_timeout = raw
                    else:
                        config.scan_delay = raw
                except ValueError:
                    pass
        elif token == "-f":
            config.fragment = True
        elif token == "--mtu" or token.startswith("--mtu="):
            got = take_value(token, idx)
            if got:
                raw, idx = got
                try:
                    config.mtu = int(raw)
                except ValueError:
                    pass
        elif token == "-D" or token.startswith("-D"):
            if token == "-D":
                got = take_value(token, idx)
                if got:
                    config.decoys, idx = got
            else:
                config.decoys = token[2:]
        elif token == "--source-port" or token.startswith("--source-port=") or token == "-g" or token.startswith("-g"):
            if token in {"-g", "--source-port"} or token.startswith(("--source-port=", "-g")):
                if token in {"-g", "--source-port"}:
                    got = take_value(token, idx)
                    if got:
                        config.source_port, idx = got
                elif token.startswith("--source-port="):
                    config.source_port = token.split("=", 1)[1]
                else:
                    config.source_port = token[2:]
        elif token == "--data-length" or token.startswith("--data-length="):
            got = take_value(token, idx)
            if got:
                raw, idx = got
                try:
                    config.data_length = int(raw)
                except ValueError:
                    pass
        elif token == "--spoof-mac" or token.startswith("--spoof-mac="):
            got = take_value(token, idx)
            if got:
                config.spoof_mac, idx = got
        elif token == "--script":
            got = take_value(token, idx)
            if got:
                raw, idx = got
                config.scripts.extend(_parse_scripts(raw))
        elif token.startswith("--script="):
            config.scripts.extend(_parse_scripts(token.split("=", 1)[1]))
        elif token == "--script-args":
            got = take_value(token, idx)
            if got:
                raw, idx = got
                config.script_args.update(_parse_script_args(raw))
        elif token.startswith("--script-args="):
            config.script_args.update(_parse_script_args(token.split("=", 1)[1]))
        elif token == "--script-trace":
            config.script_trace = True
        elif token == "--packet-trace":
            config.packet_trace = True
        elif token == "--open":
            pass
        elif token in _INTERNAL_OPTIONS or token in _OUTPUT_OPTIONS:
            if token in {"-oX", "--stats-every"} or token in _OUTPUT_OPTIONS:
                idx += 1
        elif token.startswith("--stats-every=") or token.startswith(("--output=",)):
            pass
        elif token.startswith("--"):
            config.extra_args.append(token)
        elif token.startswith("-"):
            if token in _EXTRA_VALUE_OPTIONS:
                got = take_value(token, idx)
                if got:
                    raw, idx = got
                    config.extra_args.extend([token, raw])
            else:
                config.extra_args.append(token)
        else:
            targets.append(token)
        idx += 1

    config.scan_techniques = under_unique(config.scan_techniques)
    config.host_discovery = under_unique(config.host_discovery)
    config.scripts = under_unique(config.scripts)
    if targets and not preserve_target and config.mode != "two-stage":
        config.target = " ".join(targets)
    if not config.target and targets:
        config.target = " ".join(targets)
    # Re-validate all assembled values through the Pydantic model.
    return ScanConfig.model_validate(config.model_dump())
