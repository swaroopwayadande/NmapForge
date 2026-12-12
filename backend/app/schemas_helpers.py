"""Validation helpers shared by schemas and command construction."""

from __future__ import annotations

import re

from .config import MAX_TARGETS

_TARGET_BASE = re.compile(r"^[A-Za-z0-9_*?][A-Za-z0-9_.:%@+*?,\[\]\-]*$")
_PORT_SPEC = re.compile(r"^[0-9TUS:,.\-]*$")
_FORBIDDEN_EXTRA = (
    "-ox",
    "-on",
    "-og",
    "-oa",
    "-os",
    "-oh",
    "--output",
    "-il",
    "--resume",
    "--stylesheet",
    "--webxml",
    "--datadir",
    "--script-help",
    "--iflist",
)


def validate_target(value: str) -> str:
    """Validate one or more Nmap targets without accepting option injection."""
    value = value.strip()
    if not value:
        return ""
    if len(value) > 65_536:
        raise ValueError("target list is too large; upload through a smaller file")
    tokens = value.split()
    if len(tokens) > MAX_TARGETS:
        raise ValueError(f"too many targets (maximum {MAX_TARGETS})")
    for token in tokens:
        if token.startswith("-"):
            raise ValueError(f"target may not start with '-': {token}")
        if len(token) > 255:
            raise ValueError("one of the targets is longer than 255 characters")
        base = token
        if "/" in token:
            parts = token.split("/")
            if len(parts) != 2 or not parts[1].isdigit() or not 0 <= int(parts[1]) <= 128:
                raise ValueError(f"invalid CIDR target: {token}")
            base = parts[0]
        if not _TARGET_BASE.fullmatch(base):
            raise ValueError(f"invalid target: {token}")
    return " ".join(tokens)


def validate_port_spec(value: str) -> str:
    value = (value or "").replace(" ", "").strip()
    if len(value) > 2000:
        raise ValueError("port specification is too long")
    if value and not _PORT_SPEC.fullmatch(value):
        raise ValueError("ports may contain numbers, commas, ranges, and T:/U:/S: prefixes")
    return value


def sanitize_extra_args(args: list[str]) -> list[str]:
    if len(args) > 50:
        raise ValueError("too many additional arguments")
    cleaned: list[str] = []
    for arg in args:
        arg = str(arg).strip()
        if not arg:
            continue
        if len(arg) > 300 or any(ch in arg for ch in "\x00\r\n"):
            raise ValueError("additional arguments may not contain control characters")
        lowered = arg.lower()
        if any(lowered == item or lowered.startswith(item + "=") for item in _FORBIDDEN_EXTRA):
            raise ValueError(f"{arg} is managed by NmapForge and cannot be overridden")
        cleaned.append(arg)
    if len(" ".join(cleaned)) > 4000:
        raise ValueError("additional arguments are too long")
    return cleaned


def parse_script_args(value: dict[str, str]) -> dict[str, str]:
    out: dict[str, str] = {}
    for key, val in value.items():
        if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.\-]*", key):
            raise ValueError(f"invalid script argument key: {key}")
        text = str(val)
        if len(text) > 2000 or any(ord(ch) < 9 for ch in text):
            raise ValueError(f"invalid script argument value for {key}")
        out[key] = text
    return out
