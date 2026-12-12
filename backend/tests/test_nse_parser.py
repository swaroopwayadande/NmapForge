"""NSE metadata parsing, type inference, and catalog search expressions."""

from __future__ import annotations

from pathlib import Path

import pytest

from app.services.nse_catalog import _parse_expression
from app.services.nse_parser import parse_nse_file

SCRIPT = '''local nmap = require "nmap"
local shortport = require "shortport"

description = [[
Enumerates a fictional HTTP surface and reports metadata.
Second line of the description.
]]

---
-- @usage
-- nmap --script demo-http -p 80 <host>
--
-- @args demo-http.path base path to query (default: "/")
-- @args demo-http.timeout seconds to wait for each request
-- @args demo-http.mode select the probe mode. Options: "fast", "full".
-- @args demo-http.verbose enable verbose output
--
-- @output
-- PORT   STATE SERVICE
-- 80/tcp open  http

author = {"Ada Lovelace", "Grace Hopper"}
license = "Same as Nmap--See https://nmap.org/book/man-legal.html"
categories = {"safe", "discovery", "external"}

portrule = function(host, port)
  return shortport.http(host, port)
end
'''


@pytest.fixture()
def script_file(tmp_path: Path) -> Path:
    path = tmp_path / "demo-http.nse"
    path.write_text(SCRIPT, encoding="utf-8")
    return path


def test_parse_metadata(script_file: Path) -> None:
    parsed = parse_nse_file(script_file)
    assert parsed["id"] == "demo-http"
    assert parsed["filename"] == "demo-http.nse"
    assert parsed["categories"] == ["safe", "discovery", "external"]
    assert parsed["author"] == "Ada Lovelace, Grace Hopper"
    assert parsed["license"].startswith("Same as Nmap")
    assert "Enumerates a fictional" in parsed["description"]
    assert "nmap --script demo-http" in parsed["usage"]
    assert parsed["custom"] is False
    assert parsed["args_count"] == 4


def test_arg_type_inference(script_file: Path) -> None:
    args = {arg["name"]: arg for arg in parse_nse_file(script_file)["args"]}
    assert args["demo-http.path"]["type"] == "string"
    assert args["demo-http.path"]["default"] == "/"
    assert args["demo-http.timeout"]["type"] == "number"
    assert args["demo-http.mode"]["type"] == "select"
    assert args["demo-http.mode"]["choices"] == ["fast", "full"]
    assert args["demo-http.verbose"]["type"] == "boolean"


def test_custom_id_and_fallback_metadata(tmp_path: Path) -> None:
    path = tmp_path / "bare.nse"
    path.write_text("portrule = function() return false end\n", encoding="utf-8")
    parsed = parse_nse_file(path, custom=True)
    assert parsed["id"] == "custom:bare"
    assert parsed["custom"] is True
    assert parsed["categories"] == ["uncategorized"]
    assert parsed["description"] == "No description provided."


@pytest.mark.parametrize(
    ("expression", "matches"),
    [
        ('safe', [("safe", True), ("vuln", False)]),
        ('safe and discovery', [("safe discovery", True), ("safe", False)]),
        ('safe or vuln', [("vuln", True), ("auth", False)]),
        ('safe and not intrusive', [("safe", True), ("safe intrusive", False)]),
        ('(safe or discovery) and not external', [("safe", True), ("external", False)]),
    ],
)
def test_expression_parser(expression: str, matches: list[tuple[str, bool]]) -> None:
    node = _parse_expression(expression)
    for categories, expected in matches:
        script = {
            "id": "demo-script",
            "filename": "demo-script.nse",
            "categories": categories.split(),
        }
        from app.services.nse_catalog import _eval_node

        assert _eval_node(node, script) is expected


def test_expression_parser_rejects_garbage() -> None:
    with pytest.raises(ValueError):
        _parse_expression("safe and (")
