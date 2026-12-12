"""Command construction, privilege warnings, script resolution, round-tripping."""

from __future__ import annotations

import pytest

from app.config import NMAP_BIN
from app.schemas import PortRule, ScanConfig
from app.services.command_builder import (
    build_elevated_command,
    build_preview,
    build_single_command,
    build_stage1_command,
    build_stage2_command,
    build_stage2_template,
    compile_script_args,
    effective_scripts_for_host,
    parse_command_text,
    privilege_warnings,
    require_root_for_config,
)
from app.services import command_builder


def test_single_stage_default_command() -> None:
    config = ScanConfig(target="10.0.0.0/24")
    args = build_single_command(config)
    assert args[0] == NMAP_BIN
    assert "-sT" in args
    assert "-Pn" in args
    assert "-sV" in args
    assert "--version-intensity" in args
    assert args[-1] == "10.0.0.0/24"
    assert args.count("-oX") == 1
    assert args.count("--stats-every") == 1


def test_port_modes() -> None:
    top = build_single_command(ScanConfig(target="a", port_mode="top", top_ports=50))
    assert top[top.index("--top-ports") + 1] == "50"

    all_ports = build_single_command(ScanConfig(target="a", port_mode="all"))
    assert "-p-" in all_ports

    custom = build_single_command(
        ScanConfig(target="a", port_mode="custom", port_spec="22,80,8000-8010")
    )
    assert custom[custom.index("-p") + 1] == "22,80,8000-8010"

    default = build_single_command(ScanConfig(target="a"))
    assert "-p" not in default and "-p-" not in default and "--top-ports" not in default


def test_service_scripts_and_options() -> None:
    config = ScanConfig(
        target="a",
        scripts=["http-title", "http-headers"],
        script_args={"http.useragent": 'Forge "1.0"', "timeout": "5"},
        default_scripts=True,
        os_detection=True,
        osscan_guess=True,
        timing=3,
        min_rate=100,
        max_rate=500,
        max_retries=2,
        host_timeout="5m",
        scan_delay="500ms",
    )
    args = build_single_command(config)
    assert "-sC" in args
    assert "-O" in args
    assert "--osscan-guess" in args
    assert "-T3" in args
    assert args[args.index("--min-rate") + 1] == "100"
    assert args[args.index("--max-rate") + 1] == "500"
    assert args[args.index("--max-retries") + 1] == "2"
    assert args[args.index("--host-timeout") + 1] == "5m"
    assert args[args.index("--scan-delay") + 1] == "500ms"
    script_value = args[args.index("--script") + 1]
    assert "http-title" in script_value and "http-headers" in script_value
    compiled = args[args.index("--script-args") + 1]
    assert 'http.useragent="Forge \\"1.0\\""' in compiled


def test_compile_script_args_escapes() -> None:
    compiled = compile_script_args({"a": 'x"y', "b": "c\\d"})
    assert compiled == 'a="x\\"y",b="c\\\\d"'


def test_stage1_command_unprivileged_and_elevated() -> None:
    config = ScanConfig(target="192.0.2.0/24", mode="two-stage", udp_discovery=False)
    plain = build_stage1_command(config, elevated=False)
    assert "-sT" in plain and "-sS" not in plain
    assert "-p-" in plain
    assert plain[plain.index("--min-rate") + 1] == "2000"
    assert "--open" in plain
    assert "-sV" not in plain

    privileged = build_stage1_command(config, elevated=True)
    assert "-sS" in privileged


def test_stage1_udp_discovery_uses_rule_ports() -> None:
    config = ScanConfig(
        target="192.0.2.0/24",
        mode="two-stage",
        udp_discovery=True,
        rules=[
            PortRule(id="snmp", protocol="udp", ports=[161, 162], scripts=["snmp-info"]),
            PortRule(id="dns", protocol="udp", ports=[53], enabled=False, scripts=["dns-nsid"]),
        ],
    )
    args = build_stage1_command(config, elevated=False)
    assert "-sU" in args
    spec = args[args.index("-p") + 1]
    assert spec == "T:-,U:161,162"


def test_effective_scripts_for_host_and_rules() -> None:
    config = ScanConfig(
        target="a",
        mode="two-stage",
        scripts=["http-title"],
        rules=[
            PortRule(id="web", protocol="tcp", ports=[80, 443], scripts=["http-enum"]),
            PortRule(id="smb", protocol="tcp", ports=[445], scripts=["smb-os-discovery"]),
            PortRule(
                id="off",
                protocol="tcp",
                ports=[22],
                scripts=["ssh-hostkey"],
                enabled=False,
            ),
        ],
    )
    assert effective_scripts_for_host(config, {"tcp": [80], "udp": []}) == [
        "http-title",
        "http-enum",
    ]
    assert effective_scripts_for_host(config, {"tcp": [22], "udp": []}) == ["http-title"]

    config.auto_rules = False
    assert effective_scripts_for_host(config, {"tcp": [80], "udp": []}) == ["http-title"]


def test_stage2_command_forces_deep_enumeration() -> None:
    config = ScanConfig(target="a", mode="two-stage")
    args = build_stage2_command(config, "10.0.0.5", ["22,80", "U:161"], ["http-title"])
    assert "-Pn" in args
    assert "-sV" in args
    assert args[args.index("--version-intensity") + 1] == "7"
    assert "-sC" in args
    assert args[args.index("-p") + 1] == "22,80,U:161"
    assert args[args.index("--script") + 1] == "http-title"
    assert args[-1] == "10.0.0.5"
    assert "-sU" in args


def test_stage2_template_contains_placeholders() -> None:
    config = ScanConfig(
        target="a",
        mode="two-stage",
        rules=[PortRule(id="web", protocol="tcp", ports=[80], scripts=["http-enum"])],
    )
    template = build_stage2_template(config)
    assert "<HOST>" in template
    assert "<OPEN_PORTS>" in template
    assert "http-enum" in template


def test_parse_command_round_trip() -> None:
    base = ScanConfig(target="old")
    command = (
        "sudo nmap -sT -Pn -p 22,80,8000-8010 -sV --version-intensity 5 -T3 "
        "--min-rate 500 --max-retries 1 --script http-title,http-headers "
        "--script-args 'http.useragent=Forge/1.0,timeout=5' --open "
        "-oX - --stats-every 2s 10.0.0.5 scanme.example"
    )
    config = parse_command_text(command, base)
    assert config.target == "10.0.0.5 scanme.example"
    assert config.scan_techniques == ["-sT"]
    assert config.host_discovery == ["-Pn"]
    assert config.port_mode == "custom"
    assert config.port_spec == "22,80,8000-8010"
    assert config.service_detection is True
    assert config.version_intensity == 5
    assert config.timing == 3
    assert config.min_rate == 500
    assert config.max_retries == 1
    assert config.scripts == ["http-title", "http-headers"]
    assert config.script_args == {"http.useragent": "Forge/1.0", "timeout": "5"}


def test_parse_command_preserves_target_when_requested() -> None:
    base = ScanConfig(target="keep.example")
    config = parse_command_text("nmap -sT -p 443 10.0.0.9", base, preserve_target=True)
    assert config.target == "keep.example"


def test_parse_command_rejects_invalid_quoting() -> None:
    with pytest.raises(ValueError):
        parse_command_text('nmap --script "unterminated', ScanConfig(target="a"))


def test_preview_warnings_and_shape() -> None:
    config = ScanConfig(target="10.0.0.1", mode="two-stage")
    preview = build_preview(config)
    assert set(preview) == {
        "command",
        "stage1",
        "stage2",
        "warnings",
        "requires_root",
        "elevated",
        "can_elevate",
        "nmap_found",
    }
    assert preview["stage1"] and preview["stage2"]
    assert preview["command"] == preview["stage2"]
    assert preview["nmap_found"] is True

    empty = build_preview(ScanConfig())
    assert any("target" in warning.lower() for warning in empty["warnings"])


def test_privilege_warnings_for_raw_techniques() -> None:
    config = ScanConfig(target="a", scan_techniques=["-sS"], os_detection=True)
    warnings = privilege_warnings(config, elevated=False)
    assert warnings and "elevated" in warnings[0]
    assert privilege_warnings(config, elevated=True) == []


def test_require_root_detects_traceroute_and_raw_discovery() -> None:
    traceroute = require_root_for_config(ScanConfig(target="a", extra_args=["--traceroute"]))
    assert any("traceroute" in reason for reason in traceroute)

    discovery = require_root_for_config(ScanConfig(target="a", host_discovery=["-PS"]))
    assert any("host discovery" in reason for reason in discovery)

    assert require_root_for_config(ScanConfig(target="a")) == []


def test_build_elevated_command_wraps_only_when_needed(monkeypatch) -> None:
    command = ["/usr/bin/nmap", "-sT", "-Pn", "10.0.0.1"]
    plain = ScanConfig(target="10.0.0.1")
    raw = ScanConfig(target="10.0.0.1", scan_techniques=["-sS"])
    monkeypatch.setattr(command_builder, "is_elevated", lambda: False)
    monkeypatch.setattr(command_builder, "PKEXEC_BIN", "/usr/bin/pkexec")

    effective, reasons, via_pkexec = build_elevated_command(command, plain)
    assert effective == command
    assert reasons == [] and via_pkexec is False

    monkeypatch.setattr(command_builder, "can_elevate", lambda: True)
    effective, reasons, via_pkexec = build_elevated_command(command, raw)
    assert effective == ["/usr/bin/pkexec", *command]
    assert reasons and via_pkexec is True

    monkeypatch.setattr(command_builder, "can_elevate", lambda: False)
    effective, reasons, via_pkexec = build_elevated_command(command, raw)
    assert effective == command
    assert reasons and via_pkexec is False

    monkeypatch.setattr(command_builder, "is_elevated", lambda: True)
    effective, reasons, via_pkexec = build_elevated_command(command, raw)
    assert effective == command and reasons == [] and via_pkexec is False


def test_extra_args_reject_managed_output_flags() -> None:
    with pytest.raises(ValueError):
        ScanConfig(target="a", extra_args=["-oX", "/tmp/evil.xml"])
    with pytest.raises(ValueError):
        ScanConfig(target="a", extra_args=["--resume", "previous.xml"])
