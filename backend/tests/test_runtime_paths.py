"""Tests for cross-platform resource, user-data, and Nmap discovery paths."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

from app import runtime_paths


def test_resource_path_uses_meipass(monkeypatch, tmp_path) -> None:
    monkeypatch.setattr(sys, "_MEIPASS", str(tmp_path), raising=False)
    assert runtime_paths.resource_path("assets/nmapforge.png") == str(
        tmp_path / "assets" / "nmapforge.png"
    )


def test_resource_path_falls_back_to_cwd(monkeypatch, tmp_path) -> None:
    monkeypatch.delattr(sys, "_MEIPASS", raising=False)
    monkeypatch.chdir(tmp_path)
    assert runtime_paths.resource_path("frontend/dist") == str(tmp_path / "frontend" / "dist")


def test_linux_user_data_dir(monkeypatch, tmp_path) -> None:
    monkeypatch.setattr(runtime_paths.os, "name", "posix")
    monkeypatch.setattr(runtime_paths.sys, "platform", "linux")
    monkeypatch.setenv("XDG_DATA_HOME", str(tmp_path / "share"))
    assert runtime_paths.get_user_data_dir() == tmp_path / "share" / "nmapforge"


def test_macos_user_data_dir(monkeypatch) -> None:
    monkeypatch.setattr(runtime_paths.os, "name", "posix")
    monkeypatch.setattr(runtime_paths.sys, "platform", "darwin")
    assert runtime_paths.get_user_data_dir() == (
        Path.home() / "Library" / "Application Support" / "NmapForge"
    )


def test_find_nmap_prefers_bundled_binary(monkeypatch, tmp_path) -> None:
    bundled = tmp_path / "bin" / "nmap"
    bundled.parent.mkdir(parents=True)
    bundled.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
    bundled.chmod(0o755)
    monkeypatch.setattr(runtime_paths, "resource_path", lambda _name: str(bundled))
    assert runtime_paths.find_nmap() == str(bundled)


def test_find_nmap_falls_back_to_path(monkeypatch, tmp_path) -> None:
    monkeypatch.setattr(runtime_paths, "resource_path", lambda name: str(tmp_path / name))
    monkeypatch.setattr(runtime_paths.shutil, "which", lambda _name: "/opt/custom/nmap")
    assert runtime_paths.find_nmap() == "/opt/custom/nmap"


def test_missing_nmap_message_has_all_platform_commands() -> None:
    message = runtime_paths.nmap_missing_message()
    assert "winget install Insecure.Nmap" in message
    assert "sudo apt install nmap" in message
    assert "brew install nmap" in message


@pytest.mark.parametrize(
    ("platform", "expected"),
    [("windows", "winget install Insecure.Nmap"), ("linux", "sudo apt install nmap"), ("macos", "brew install nmap")],
)
def test_install_help_starts_with_current_platform(monkeypatch, platform, expected) -> None:
    monkeypatch.setattr(runtime_paths, "platform_key", lambda: platform)
    assert runtime_paths.nmap_install_help()[0]["command"] == expected
