"""Parser for Nmap Scripting Engine Lua metadata.

NSE metadata lives in Lua comments (`-- @args`) and a handful of assignments
(`description`, `categories`, `author`). This parser is deliberately
dependency-free and tolerant of real-world scripts that contain unusual or
incomplete metadata.
"""

from __future__ import annotations

import re
from pathlib import Path

_CATEGORY_BLOCK = re.compile(r"\bcategories\s*=\s*\{(.*?)\}", re.DOTALL)
_QUOTED = re.compile(r"""["']([^"']+)["']""")
_DESCRIPTION_BLOCK = re.compile(r"\bdescription\s*=\s*\[\[(.*?)\]\]", re.DOTALL)
_DESCRIPTION_STRING = re.compile(r'\bdescription\s*=\s*"((?:[^"\\]|\\.)*)"', re.DOTALL)
_AUTHOR_BLOCK = re.compile(r"\bauthor\s*=\s*(\{.*?\}|[^\n]+)", re.DOTALL)
_LICENSE = re.compile(r'\blicense\s*=\s*"([^"]+)"')
_ARG_LINE = re.compile(r"^\s*--\s*@args\s+(.*)$")
_USAGE_LINE = re.compile(r"^\s*--\s*@usage\b\s*(.*)$")
_ARG_NAME = re.compile(r"^([A-Za-z0-9_.\-]+(?:\s*,\s*[A-Za-z0-9_.\-]+)*)\s*(.*)$")

_STRING_HINTS = ("path", "file", "url", "name", "string", "host", "domain", "user", "output")
_NUMBER_HINTS = (
    "number",
    "numeric",
    "integer",
    "seconds",
    "timeout",
    "amount",
    "count",
    "time in",
    "wait time",
    "delay",
    "threads",
    "port ",
    "port number",
    "milliseconds",
)
_BOOLEAN_HINTS = (
    "boolean",
    "if set",
    "set this",
    "set to true",
    "true or false",
    "enable",
    "disable",
    "whether",
    "instructs",
)


def _clean_comment_block(lines: list[str]) -> str:
    cleaned: list[str] = []
    for line in lines:
        line = line.strip()
        if line.startswith("--"):
            line = line[2:].strip()
        cleaned.append(re.sub(r"^<code>(.*?)</code>$", r"\1", line).strip())
    text = " ".join(part for part in cleaned if part)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def _clean_lua_doc(text: str) -> str:
    lines = [line.strip() for line in text.strip().splitlines()]
    # NSE descriptions are indented; preserve paragraph breaks but trim noise.
    out: list[str] = []
    for line in lines:
        if not line and (not out or not out[-1]):
            continue
        out.append(line)
    return "\n".join(out).strip()


def _parse_comment_metadata(lines: list[str]) -> tuple[list[dict], str]:
    args: list[dict] = []
    usage_parts: list[str] = []
    seen: set[str] = set()
    idx = 0
    while idx < len(lines):
        line = lines[idx]
        arg_match = _ARG_LINE.match(line)
        usage_match = _USAGE_LINE.match(line)
        if usage_match:
            usage_parts.append(usage_match.group(1).strip())
            idx += 1
            while idx < len(lines) and re.match(r"^\s*--(?!\s*@)", lines[idx]):
                extra = re.sub(r"^\s*--\s?", "", lines[idx]).strip()
                if extra:
                    usage_parts.append(extra)
                idx += 1
            continue
        if arg_match:
            initial = arg_match.group(1).strip()
            continuations: list[str] = []
            cursor = idx + 1
            while cursor < len(lines) and re.match(r"^\s*--(?!\s*@)", lines[cursor]):
                extra = re.sub(r"^\s*--\s?", "", lines[cursor]).strip()
                if extra:
                    continuations.append(extra)
                cursor += 1
            names_match = _ARG_NAME.match(initial)
            if names_match:
                names = [name.strip() for name in names_match.group(1).split(",")]
                description = " ".join(
                    part for part in [names_match.group(2).strip(), *continuations] if part
                )
                description = re.sub(r"\s+", " ", description).strip()
                for name in names:
                    if not name or name in seen:
                        continue
                    seen.add(name)
                    args.append(_infer_arg(name, description))
            idx = cursor
            continue
        idx += 1
    return args, "\n".join(usage_parts).strip()


def _infer_arg(name: str, description: str) -> dict:
    lower_name = name.lower()
    lower_desc = description.lower()
    arg_type = "string"
    choices: list[str] = []
    default: str | None = None

    option_matches = re.findall(
        r"(?:options?(?:\s+are)?\s*[:=]?\s*|set to\s+)([^.]{0,180})",
        description,
        re.IGNORECASE,
    )
    for candidate in option_matches:
        values = re.findall(r"['\"`]([A-Za-z0-9_.\-]{1,30})['\"`]", candidate)
        if not values:
            values = re.findall(r"<code>([A-Za-z0-9_.\-]{1,30})</code>", candidate)
        if 2 <= len(set(values)) <= 12:
            choices = list(dict.fromkeys(values))
            arg_type = "select"
            break

    if arg_type == "string":
        if any(hint in lower_desc for hint in _BOOLEAN_HINTS) or lower_name.endswith(
            (".all", ".verbose", ".debug", ".random", ".force", ".list")
        ):
            arg_type = "boolean"
        elif any(hint in lower_desc for hint in _NUMBER_HINTS) or lower_name.endswith(
            (".timeout", ".port", ".delay", ".threads", ".bytes")
        ):
            arg_type = "number"

    default_match = re.search(
        r"\bdefault(?:s to| is|:|=)?\s*<code>([^<]+)</code>|\bdefault(?:s to| is|:|=)?\s*['\"]([^'\"]+)['\"]|\bdefault(?:s to| is|:|=)?\s*([A-Za-z0-9_.\-/]+)",
        description,
        re.IGNORECASE,
    )
    if default_match:
        default = next((group for group in default_match.groups() if group), None)
        if default and default.lower() in {"value", "all", "none"}:
            default = None

    if arg_type == "boolean" and default is not None:
        default = "true" if default.lower() in {"true", "yes", "1", "on"} else "false"

    secret = bool(
        re.search(
            r"(?:^|[._-])(pass(?:word|wd)?|pwd|secret|hash|private[-_]?key|api[-_]?key|credential)s?(?:$|[._-])",
            lower_name,
        )
    )
    if "password" in lower_name or lower_name.endswith(("pass", "pwd")):
        secret = True

    placeholder = {
        "number": "e.g. 5000",
        "boolean": "true / false",
        "select": " / ".join(choices[:4]) if choices else "select a value",
        "string": "value",
    }[arg_type] if arg_type != "select" else " / ".join(choices[:4])

    return {
        "name": name,
        "description": description,
        "type": arg_type,
        "default": default,
        "choices": choices,
        "secret": secret,
        "placeholder": placeholder,
    }


def parse_nse_file(path: Path, custom: bool = False) -> dict:
    text = path.read_text(encoding="utf-8", errors="replace")
    lines = text.splitlines()

    categories: list[str] = []
    category_match = _CATEGORY_BLOCK.search(text)
    if category_match:
        categories = list(dict.fromkeys(_QUOTED.findall(category_match.group(1))))
    if not categories:
        categories = ["uncategorized"]

    description = ""
    desc_match = _DESCRIPTION_BLOCK.search(text)
    if desc_match:
        description = _clean_lua_doc(desc_match.group(1))
    if not description:
        string_match = _DESCRIPTION_STRING.search(text)
        if string_match:
            description = string_match.group(1).replace("\\n", "\n").strip()

    comment_args, usage = _parse_comment_metadata(lines)
    args = comment_args

    author = ""
    author_match = _AUTHOR_BLOCK.search(text)
    if author_match:
        block = author_match.group(1)
        authors = _QUOTED.findall(block)
        if authors:
            author = ", ".join(list(dict.fromkeys(authors))[:8])
    license_text = ""
    license_match = _LICENSE.search(text)
    if license_match:
        license_text = license_match.group(1)

    script_id = f"custom:{path.stem}" if custom else path.stem
    short_description = description.splitlines()[0] if description else "No description provided."
    if len(short_description) > 260:
        short_description = short_description[:257].rstrip() + "..."

    return {
        "id": script_id,
        "filename": path.name,
        "categories": categories,
        "description": short_description,
        "full_description": description,
        "args_count": len(args),
        "custom": custom,
        "author": author,
        "license": license_text,
        "usage": usage,
        "args": args,
        "path": str(path),
    }
