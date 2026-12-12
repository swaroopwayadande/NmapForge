"""Pydantic request models and shared API shapes."""

from __future__ import annotations

import re
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .constants import HOST_DISCOVERY, SCAN_TECHNIQUES
from .schemas_helpers import (
    parse_script_args,
    sanitize_extra_args,
    validate_port_spec,
    validate_target,
)

RuleProtocol = Literal["tcp", "udp"]
ScanMode = Literal["single", "two-stage"]
PortMode = Literal["default", "all", "top", "custom"]


class PortRule(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(default="custom-rule", max_length=80)
    label: str = Field(default="Conditional enumeration", max_length=120)
    protocol: RuleProtocol = "tcp"
    ports: list[int] = Field(default_factory=list, max_length=64)
    scripts: list[str] = Field(default_factory=list, max_length=32)
    enabled: bool = True
    builtin: bool = False

    @field_validator("ports")
    @classmethod
    def valid_ports(cls, ports: list[int]) -> list[int]:
        seen: list[int] = []
        for port in ports:
            if not 1 <= int(port) <= 65535:
                raise ValueError("rule ports must be between 1 and 65535")
            if int(port) not in seen:
                seen.append(int(port))
        return seen

    @field_validator("scripts")
    @classmethod
    def valid_scripts(cls, scripts: list[str]) -> list[str]:
        for script in scripts:
            if not re.fullmatch(r"(?:custom:)?[A-Za-z0-9_.\-*?]+", script):
                raise ValueError(f"invalid NSE script name: {script}")
        return scripts


class ScanConfig(BaseModel):
    """Complete, validated scan definition exchanged with the UI."""

    model_config = ConfigDict(extra="ignore")

    mode: ScanMode = "single"
    target: str = ""
    scan_techniques: list[str] = Field(default_factory=lambda: ["-sT"])
    host_discovery: list[str] = Field(default_factory=lambda: ["-Pn"])
    port_mode: PortMode = "default"
    top_ports: int = Field(default=1000, ge=1, le=65535)
    port_spec: str = ""
    service_detection: bool = True
    default_scripts: bool = False
    version_intensity: int = Field(default=7, ge=0, le=9)
    version_light: bool = False
    version_all: bool = False
    os_detection: bool = False
    osscan_guess: bool = False
    timing: int = Field(default=4, ge=0, le=5)
    min_rate: int | None = Field(default=None, ge=1, le=1_000_000)
    max_rate: int | None = Field(default=None, ge=1, le=1_000_000)
    max_retries: int | None = Field(default=None, ge=0, le=100)
    host_timeout: str = ""
    scan_delay: str = ""
    fragment: bool = False
    mtu: int | None = None
    decoys: str = ""
    source_port: str = ""
    data_length: int | None = Field(default=None, ge=0, le=65535)
    spoof_mac: str = ""
    scripts: list[str] = Field(default_factory=list)
    script_args: dict[str, str] = Field(default_factory=dict)
    script_trace: bool = False
    packet_trace: bool = False
    rules: list[PortRule] = Field(default_factory=list)
    auto_rules: bool = True
    udp_discovery: bool = False
    extra_args: list[str] = Field(default_factory=list)

    @field_validator("target")
    @classmethod
    def validate_target_field(cls, value: str) -> str:
        return validate_target(value)

    @field_validator("scan_techniques")
    @classmethod
    def validate_techniques(cls, value: list[str]) -> list[str]:
        unknown = [item for item in value if item not in SCAN_TECHNIQUES]
        if unknown:
            raise ValueError(f"unsupported scan technique(s): {', '.join(unknown)}")
        return list(dict.fromkeys(value))

    @field_validator("host_discovery")
    @classmethod
    def validate_discovery(cls, value: list[str]) -> list[str]:
        for item in value:
            base = item.split(",", 1)[0]
            if item.startswith(("-PS", "-PA", "-PU")):
                if not re.fullmatch(r"-(?:PS|PA|PU)(?:[0-9,\-]+)?", item):
                    raise ValueError(f"invalid host discovery option: {item}")
            elif base not in HOST_DISCOVERY:
                raise ValueError(f"unsupported host discovery option: {item}")
        return list(dict.fromkeys(value))

    @field_validator("port_spec")
    @classmethod
    def validate_ports(cls, value: str) -> str:
        return validate_port_spec(value)

    @field_validator("host_timeout", "scan_delay")
    @classmethod
    def validate_timespecs(cls, value: str) -> str:
        if value and not re.fullmatch(r"\d+(?:\.\d+)?(?:ms|s|m|h)?", value):
            raise ValueError("time values must look like 500ms, 30s, 5m, or 1h")
        return value

    @field_validator("mtu")
    @classmethod
    def validate_mtu(cls, value: int | None) -> int | None:
        if value is not None and value not in (8, 16, 24, 32):
            raise ValueError("MTU must be 8, 16, 24, or 32")
        return value

    @field_validator("decoys")
    @classmethod
    def validate_decoys(cls, value: str) -> str:
        if value and not re.fullmatch(r"[A-Za-z0-9_.:,\-/RND]+", value):
            raise ValueError("invalid decoy specification")
        return value

    @field_validator("source_port")
    @classmethod
    def validate_source_port(cls, value: str) -> str:
        if value and not re.fullmatch(r"\d{1,5}(?:-\d{1,5})?", value):
            raise ValueError("source port must be a port or port range")
        return value

    @field_validator("spoof_mac")
    @classmethod
    def validate_spoof_mac(cls, value: str) -> str:
        if value and not re.fullmatch(r"(?:0|[0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5}|[A-Za-z0-9]+)", value):
            raise ValueError("spoof MAC must be 0, a vendor prefix, or aa:bb:cc:dd:ee:ff")
        return value

    @field_validator("scripts")
    @classmethod
    def validate_scripts(cls, value: list[str]) -> list[str]:
        for script in value:
            if not re.fullmatch(r"(?:custom:)?[A-Za-z0-9_.\-*?]+", script):
                raise ValueError(f"invalid NSE script name: {script}")
        return list(dict.fromkeys(value))

    @field_validator("script_args")
    @classmethod
    def validate_script_args(cls, value: dict[str, str]) -> dict[str, str]:
        out: dict[str, str] = {}
        for key, val in value.items():
            if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.\-]*", key):
                raise ValueError(f"invalid script argument key: {key}")
            if len(str(val)) > 2000 or any(ord(ch) < 9 for ch in str(val)):
                raise ValueError(f"invalid script argument value for {key}")
            out[key] = str(val)
        return out

    @field_validator("extra_args")
    @classmethod
    def validate_extra_args(cls, value: list[str]) -> list[str]:
        return sanitize_extra_args(value)

    @model_validator(mode="after")
    def reconcile_options(self) -> "ScanConfig":
        if self.version_light and self.version_all:
            self.version_all = False
        if self.max_rate is not None and self.min_rate is not None and self.max_rate < self.min_rate:
            raise ValueError("max rate cannot be lower than min rate")
        if not self.service_detection:
            self.version_light = False
            self.version_all = False
        return self


class CommandPreviewRequest(BaseModel):
    config: ScanConfig


class CommandParseRequest(BaseModel):
    command: str = Field(min_length=1, max_length=16_000)
    config: ScanConfig
    preserve_target: bool = False


class ScanCreate(BaseModel):
    config: ScanConfig
    label: str | None = Field(default=None, max_length=120)
    workspace_id: str = "default"


class WorkspaceCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=500)


class WorkspaceUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=500)


class ScriptArg(BaseModel):
    name: str
    description: str = ""
    type: Literal["string", "number", "boolean", "select"] = "string"
    default: str | None = None
    choices: list[str] = Field(default_factory=list)
    secret: bool = False
    placeholder: str | None = None


class NseScriptSummary(BaseModel):
    id: str
    filename: str
    categories: list[str] = Field(default_factory=list)
    description: str = ""
    args_count: int = 0
    custom: bool = False


class NseScriptDetail(NseScriptSummary):
    author: str = ""
    license: str = ""
    usage: str = ""
    args: list[ScriptArg] = Field(default_factory=list)
    source: str = ""


class CustomScriptSave(BaseModel):
    filename: str = Field(min_length=1, max_length=120)
    content: str = Field(min_length=1, max_length=600_000)


class CustomScriptValidate(BaseModel):
    filename: str = Field(default="nmapforge-test.nse", max_length=120)
    content: str = Field(min_length=1, max_length=600_000)


class CustomScriptProbe(BaseModel):
    filename: str = Field(min_length=1, max_length=120)
    target: str = Field(min_length=1, max_length=500)
    ports: str = Field(default="80", max_length=100)
    script_args: dict[str, str] = Field(default_factory=dict)

    @field_validator("target")
    @classmethod
    def valid_target(cls, value: str) -> str:
        return validate_target(value)

    @field_validator("ports")
    @classmethod
    def valid_ports(cls, value: str) -> str:
        return validate_port_spec(value)

    @field_validator("script_args")
    @classmethod
    def valid_args(cls, value: dict[str, str]) -> dict[str, str]:
        return parse_script_args(value)


class NseSearchResponse(BaseModel):
    scripts: list[NseScriptSummary]
    total: int
    categories: dict[str, int]
    expression_error: str | None = None
