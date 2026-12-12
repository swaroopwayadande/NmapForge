"""Index and search local NSE scripts without a database."""

from __future__ import annotations

import fnmatch
import os
import re
import threading
from pathlib import Path

from ..config import CUSTOM_SCRIPTS_DIR, NMAP_BIN, NSE_SEARCH_LIMIT
from ..runtime_paths import find_nmap
from .nse_parser import parse_nse_file

BUILTIN_CATEGORIES = [
    "auth",
    "broadcast",
    "brute",
    "default",
    "discovery",
    "dos",
    "exploit",
    "external",
    "fuzzer",
    "intrusive",
    "malware",
    "safe",
    "version",
    "vuln",
]


class ExpressionError(ValueError):
    pass


def discover_script_directories() -> list[Path]:
    candidates: list[Path] = []
    env_value = os.environ.get("NMAPFORGE_SCRIPT_DIRS", "")
    for part in env_value.split(os.pathsep):
        if part:
            candidates.append(Path(part).expanduser())
    nmap_path = Path(find_nmap() or NMAP_BIN)
    if nmap_path.is_absolute():
        prefix = nmap_path.resolve().parent.parent
        install_dir = nmap_path.resolve().parent
        candidates += [
            prefix / "share" / "nmap" / "scripts",
            prefix / "nmap" / "scripts",
            # Portable/bundled Nmap distributions keep scripts next to the exe.
            install_dir / "scripts",
            install_dir / "share" / "nmap" / "scripts",
        ]
    candidates += [
        Path("/usr/share/nmap/scripts"),
        Path("/usr/local/share/nmap/scripts"),
        Path("/snap/nmap/current/share/nmap/scripts"),
        Path("/opt/homebrew/share/nmap/scripts"),
        Path("/opt/local/share/nmap/scripts"),
        Path("C:/Program Files (x86)/Nmap/scripts"),
        Path("C:/Program Files/Nmap/scripts"),
    ]
    seen: set[str] = set()
    found: list[Path] = []
    for candidate in candidates:
        try:
            resolved = candidate.resolve()
        except OSError:
            continue
        key = str(resolved)
        if key in seen:
            continue
        seen.add(key)
        if resolved.is_dir() and any(resolved.glob("*.nse")):
            found.append(resolved)
    return found


def _parse_expression(expression: str) -> object:
    """Parse a small boolean expression of NSE categories and script globs."""
    if len(expression) > 300:
        raise ExpressionError("Expression is too long (300 characters max).")
    tokens: list[str] = []
    pos = 0
    pattern = re.compile(
        r"\s*(?:(and|or|not)\b|(\()|(\))|(\"[^\"]+\"|'[^']+'|[A-Za-z0-9_.*?/:-]+))",
        re.IGNORECASE,
    )
    while pos < len(expression):
        match = pattern.match(expression, pos)
        if not match:
            if expression[pos:].strip() == "":
                break
            raise ExpressionError(f"Unexpected character near '{expression[pos:pos + 12]}'")
        if match.group(1):
            tokens.append(match.group(1).lower())
        elif match.group(2):
            tokens.append("(")
        elif match.group(3):
            tokens.append(")")
        elif match.group(4):
            term = match.group(4)
            if term[:1] in {'"', "'"} and term[-1:] == term[:1]:
                term = term[1:-1]
            tokens.append(term.lower())
        pos = match.end()
    if not tokens:
        raise ExpressionError("Expression is empty.")

    index = 0

    def parse_or() -> object:
        nonlocal index
        node = parse_and()
        while index < len(tokens) and tokens[index] == "or":
            index += 1
            node = ("or", node, parse_and())
        return node

    def parse_and() -> object:
        nonlocal index
        node = parse_not()
        while index < len(tokens) and tokens[index] == "and":
            index += 1
            node = ("and", node, parse_not())
        return node

    def parse_not() -> object:
        nonlocal index
        if index < len(tokens) and tokens[index] == "not":
            index += 1
            return ("not", parse_not())
        if index < len(tokens) and tokens[index] == "(":
            index += 1
            node = parse_or()
            if index >= len(tokens) or tokens[index] != ")":
                raise ExpressionError("Missing closing parenthesis.")
            index += 1
            return node
        if index >= len(tokens):
            raise ExpressionError("Expression ended unexpectedly.")
        token = tokens[index]
        if token in {"and", "or", ")"}:
            raise ExpressionError(f"Unexpected '{token}'.")
        index += 1
        return ("term", token)

    node = parse_or()
    if index != len(tokens):
        raise ExpressionError(f"Unexpected token '{tokens[index]}'.")
    return node


def _matches_term(script: dict, term: str) -> bool:
    if term in script["categories"]:
        return True
    script_id = script["id"]
    filename = script["filename"]
    if any(ch in term for ch in "*?[]"):
        return fnmatch.fnmatch(script_id.lower(), term) or fnmatch.fnmatch(filename.lower(), term)
    return script_id.lower() == term or filename.lower() == term


def _eval_node(node: object, script: dict) -> bool:
    while True:
        kind = node[0]  # type: ignore[index]
        if kind == "term":
            return _matches_term(script, node[1])  # type: ignore[index]
        if kind == "not":
            return not _eval_node(node[1], script)  # type: ignore[index]
        if kind == "and":
            return _eval_node(node[1], script) and _eval_node(node[2], script)  # type: ignore[index]
        if kind == "or":
            return _eval_node(node[1], script) or _eval_node(node[2], script)  # type: ignore[index]
        raise ExpressionError("Invalid expression node.")


class NseCatalog:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._scripts: dict[str, dict] = {}
        self._directories: list[Path] = []
        self._loaded = False

    @property
    def directories(self) -> list[Path]:
        return list(self._directories)

    def load(self, force: bool = False) -> None:
        with self._lock:
            if self._loaded and not force:
                return
            standard_dirs = discover_script_directories()
            custom_dir = CUSTOM_SCRIPTS_DIR
            scripts: dict[str, dict] = {}
            for directory in standard_dirs:
                for path in sorted(directory.glob("*.nse")):
                    try:
                        meta = parse_nse_file(path, custom=False)
                        scripts.setdefault(meta["id"], meta)
                    except Exception:
                        continue
            if custom_dir.exists():
                for path in sorted(custom_dir.glob("*.nse")):
                    try:
                        meta = parse_nse_file(path, custom=True)
                        scripts[meta["id"]] = meta
                    except Exception:
                        continue
            self._directories = standard_dirs
            self._scripts = scripts
            self._loaded = True

    def refresh(self) -> None:
        self.load(force=True)

    def reload_custom(self) -> None:
        with self._lock:
            for key in [key for key in self._scripts if key.startswith("custom:")]:
                del self._scripts[key]
            if CUSTOM_SCRIPTS_DIR.exists():
                for path in sorted(CUSTOM_SCRIPTS_DIR.glob("*.nse")):
                    try:
                        meta = parse_nse_file(path, custom=True)
                        self._scripts[meta["id"]] = meta
                    except Exception:
                        continue

    def categories(self) -> dict[str, int]:
        counts: dict[str, int] = {}
        with self._lock:
            for script in self._scripts.values():
                for category in script["categories"]:
                    counts[category] = counts.get(category, 0) + 1
        return dict(sorted(counts.items(), key=lambda pair: (-pair[1], pair[0])))

    def search(
        self,
        query: str = "",
        categories: list[str] | None = None,
        expression: str = "",
        offset: int = 0,
        limit: int = 200,
    ) -> tuple[list[dict], int, str | None]:
        self.load()
        selected_categories = {cat.lower() for cat in (categories or []) if cat}
        tree = None
        expression_error: str | None = None
        if expression.strip():
            try:
                tree = _parse_expression(expression)
            except ExpressionError as exc:
                expression_error = str(exc)

        query_terms = [part.lower() for part in query.split() if part]
        matched: list[dict] = []
        with self._lock:
            values = sorted(self._scripts.values(), key=lambda item: (item["custom"], item["id"]))
            for script in values:
                if selected_categories and not selected_categories.intersection(
                    {cat.lower() for cat in script["categories"]}
                ):
                    continue
                haystack = " ".join(
                    [
                        script["id"],
                        script["filename"],
                        script["description"],
                        " ".join(script["categories"]),
                        " ".join(arg["name"] for arg in script.get("args", [])),
                    ]
                ).lower()
                if query_terms and not all(term in haystack for term in query_terms):
                    continue
                if tree is not None and not _eval_node(tree, script):
                    continue
                matched.append(script)
        total = len(matched)
        capped_limit = max(1, min(limit, NSE_SEARCH_LIMIT))
        window = matched[offset : offset + capped_limit]
        summaries = [
            {
                "id": script["id"],
                "filename": script["filename"],
                "categories": script["categories"],
                "description": script["description"],
                "args_count": script["args_count"],
                "custom": script["custom"],
            }
            for script in window
        ]
        return summaries, total, expression_error

    def custom_scripts(self) -> list[dict]:
        self.load()
        with self._lock:
            values = [item for item in self._scripts.values() if item["custom"]]
        return [
            {
                "id": script["id"],
                "filename": script["filename"],
                "categories": script["categories"],
                "description": script["description"],
                "args_count": script["args_count"],
                "custom": True,
            }
            for script in sorted(values, key=lambda item: item["id"])
        ]

    def get(self, script_id: str) -> dict | None:
        self.load()
        with self._lock:
            script = self._scripts.get(script_id)
            if not script:
                return None
            record = dict(script)
        path = Path(record["path"])
        try:
            record["source"] = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            record["source"] = ""
        record["description"] = record.get("full_description", record["description"])
        record.pop("full_description", None)
        record.pop("path", None)
        return record

    def all_script_ids(self) -> set[str]:
        self.load()
        return set(self._scripts.keys())


catalog = NseCatalog()
