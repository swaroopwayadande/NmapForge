"""End-to-end API tests against an isolated SQLite database.

Scans are seeded by mocking ScanManager.start and persisting parsed XML
directly, so the suite never shells out to Nmap except for the fast custom
script validation check.
"""

from __future__ import annotations

import json

import pytest

from app.services import scan_store
from app.services.nmap_xml import parse_nmap_xml
from app.services.scanner import manager

from samples import SAMPLE_XML


def _seed_scan(client, monkeypatch, label: str, xml: str) -> str:
    monkeypatch.setattr(manager, "start", lambda scan_id, config: None)
    response = client.post(
        "/api/scans",
        json={
            "label": label,
            "workspace_id": "default",
            "config": {
                "target": "10.0.0.5",
                "mode": "single",
                "scan_techniques": ["-sT"],
                "host_discovery": ["-Pn"],
                "service_detection": True,
            },
        },
    )
    assert response.status_code == 201, response.text
    scan_id = response.json()["id"]
    scan_store.save_results(scan_id, parse_nmap_xml(xml), 1, xml)
    scan_store.mark_finished(scan_id, "completed", exit_code=0, progress=100)
    return scan_id


@pytest.fixture()
def seeded_scan(client, monkeypatch) -> str:
    scan_id = _seed_scan(client, monkeypatch, "Seeded lab scan", SAMPLE_XML)
    yield scan_id
    scan_store.delete_scan(scan_id)


def test_system_info(client) -> None:
    response = client.get("/api/system/info")
    assert response.status_code == 200
    data = response.json()
    assert data["app"] == "NmapForge"
    assert "nmap" in data and data["nmap"]["available"] is True
    assert "can_elevate" in data
    assert "pkexec" in data
    assert data["nmap"]["install_help"]


def test_start_scan_without_nmap_returns_guidance(client, monkeypatch) -> None:
    import app.api.scans as scans_api

    monkeypatch.setattr(scans_api, "find_nmap", lambda: None)
    response = client.post(
        "/api/scans",
        json={
            "workspace_id": "default",
            "config": {
                "target": "127.0.0.1",
                "mode": "single",
                "scan_techniques": ["-sT"],
            },
        },
    )
    assert response.status_code == 503
    detail = response.json()["detail"]
    assert "winget install Insecure.Nmap" in detail
    assert "sudo apt install nmap" in detail
    assert "brew install nmap" in detail


def test_command_options_and_preview(client) -> None:
    options = client.get("/api/command/options")
    assert options.status_code == 200
    body = options.json()
    assert any(item["flag"] == "-sT" for item in body["scan_techniques"])
    assert len(body["default_rules"]) >= 4
    assert "can_elevate" in body

    preview = client.post(
        "/api/command/preview",
        json={"config": {"target": "10.0.0.0/24", "mode": "two-stage"}},
    )
    assert preview.status_code == 200
    data = preview.json()
    assert data["nmap_found"] is True
    assert "<HOST>" in data["stage2"]
    assert "<OPEN_PORTS>" in data["stage2"]


def test_command_parse_round_trip(client) -> None:
    response = client.post(
        "/api/command/parse",
        json={
            "command": "nmap -sT -Pn -p 22,80 -sV -T3 --script http-title 10.0.0.5",
            "config": {"target": "old"},
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["config"]["target"] == "10.0.0.5"
    assert data["config"]["port_mode"] == "custom"
    assert data["config"]["port_spec"] == "22,80"
    assert data["config"]["scripts"] == ["http-title"]
    assert "10.0.0.5" in data["normalized_command"]

    bad = client.post(
        "/api/command/parse",
        json={"command": 'nmap --script "unterminated', "config": {"target": "a"}},
    )
    assert bad.status_code == 422


def test_nse_catalog_search_and_detail(client) -> None:
    search = client.get("/api/nse/scripts", params={"q": "http-title", "limit": 10})
    assert search.status_code == 200
    body = search.json()
    assert body["total"] >= 1
    assert any(script["id"] == "http-title" for script in body["scripts"])
    assert body["categories"]

    expression = client.get(
        "/api/nse/scripts", params={"expression": "safe and discovery", "limit": 5}
    )
    assert expression.status_code == 200
    assert expression.json()["expression_error"] is None

    invalid = client.get("/api/nse/scripts", params={"expression": "safe and ("})
    assert invalid.status_code == 200
    assert invalid.json()["expression_error"]

    detail = client.get("/api/nse/scripts/http-title")
    assert detail.status_code == 200
    assert detail.json()["id"] == "http-title"
    assert detail.json()["source"]

    missing = client.get("/api/nse/scripts/definitely-not-a-script")
    assert missing.status_code == 404


def test_custom_script_lifecycle(client) -> None:
    content = (
        'description = [[\nA test script created by the NmapForge suite.\n]]\n'
        'categories = {"safe", "discovery"}\n'
        "-- @usage\n-- nmap --script nmapforge-test-script -p 80 <host>\n"
        "portrule = function(host, port) return false end\n"
        'action = function(host, port) return "ok" end\n'
    )
    save = client.post(
        "/api/nse/custom",
        json={"filename": "nmapforge-test-script.nse", "content": content},
    )
    assert save.status_code == 200, save.text
    assert save.json()["filename"] == "nmapforge-test-script.nse"
    assert save.json()["script"]["categories"] == ["safe", "discovery"]

    listing = client.get("/api/nse/custom")
    assert any(
        script["id"] == "custom:nmapforge-test-script" for script in listing.json()["scripts"]
    )

    validate = client.post(
        "/api/nse/custom/validate",
        json={"filename": "nmapforge-test-script.nse", "content": content},
    )
    assert validate.status_code == 200, validate.text
    assert validate.json()["ok"] is True
    assert validate.json()["metadata"]["id"] == "custom:nmapforge-test-script"

    traversal = client.post(
        "/api/nse/custom",
        json={"filename": "../evil.nse", "content": content},
    )
    assert traversal.status_code == 422

    delete = client.delete("/api/nse/custom/nmapforge-test-script.nse")
    assert delete.status_code == 200
    assert client.delete("/api/nse/custom/nmapforge-test-script.nse").status_code == 404


def test_workspace_lifecycle(client) -> None:
    created = client.post(
        "/api/workspaces", json={"name": "Engagement Alpha", "description": "External"}
    )
    assert created.status_code == 201
    workspace = created.json()
    assert workspace["name"] == "Engagement Alpha"
    assert workspace["scan_count"] == 0

    updated = client.patch(
        f"/api/workspaces/{workspace['id']}",
        json={"name": "Engagement Alpha v2"},
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Engagement Alpha v2"

    listing = client.get("/api/workspaces")
    assert any(item["id"] == workspace["id"] for item in listing.json()["workspaces"])

    deleted = client.delete(f"/api/workspaces/{workspace['id']}")
    assert deleted.status_code == 200
    assert client.get(f"/api/workspaces/{workspace['id']}").status_code == 404
    assert client.delete("/api/workspaces/default").status_code == 409


def test_scan_detail_logs_raw_and_exports(client, seeded_scan: str) -> None:
    detail = client.get(f"/api/scans/{seeded_scan}")
    assert detail.status_code == 200
    data = detail.json()
    assert data["status"] == "completed"
    assert data["hosts_up"] == 1
    assert data["open_ports"] == 2
    assert data["summary"]["counts"] == {"hosts": 1, "ports": 2, "services": 2, "scripts": 3}
    host = data["hosts"][0]
    assert host["ip_address"] == "10.0.0.5"
    assert [port["port"] for port in host["ports"]] == [22, 80]
    assert host["ports"][0]["scripts"][0]["id"] == "ssh-hostkey"

    raw = client.get(f"/api/scans/{seeded_scan}/raw")
    assert raw.status_code == 200
    assert raw.json()["xml"].startswith("<?xml")
    assert raw.json()["stage"] == 1

    logs = client.get(f"/api/scans/{seeded_scan}/logs")
    assert logs.status_code == 200
    assert "logs" in logs.json()

    json_export = client.get(f"/api/scans/{seeded_scan}/export", params={"format": "json"})
    assert json_export.status_code == 200
    export_body = json.loads(json_export.text)
    assert export_body["id"] == seeded_scan
    assert "hosts" in export_body

    markdown = client.get(f"/api/scans/{seeded_scan}/export", params={"format": "markdown"})
    assert markdown.status_code == 200
    assert "# NmapForge" in markdown.text
    assert "10.0.0.5" in markdown.text

    xml_export = client.get(f"/api/scans/{seeded_scan}/export", params={"format": "xml"})
    assert xml_export.status_code == 200
    assert xml_export.text.startswith("<?xml")
    assert "attachment" in xml_export.headers["content-disposition"]


def test_scan_compare(client, monkeypatch) -> None:
    modified = SAMPLE_XML.replace(
        '<state state="closed" reason="reset"/>',
        '<state state="open" reason="syn-ack"/>'
        '<service name="http" product="nginx" version="1.26.0" method="probed" conf="10">'
        "<cpe>cpe:/a:igor_sysoev:nginx:1.26.0</cpe></service>",
    ).replace('version="1.25.3"', 'version="1.26.0"')
    base_id = _seed_scan(client, monkeypatch, "Base scan", SAMPLE_XML)
    compare_id = _seed_scan(client, monkeypatch, "Compare scan", modified)
    try:
        response = client.get(
            "/api/scans/compare", params={"base_id": base_id, "compare_id": compare_id}
        )
        assert response.status_code == 200, response.text
        data = response.json()
        assert data["summary"]["ports_added"] == 1
        assert data["summary"]["ports_removed"] == 0
        assert data["summary"]["services_changed"] == 1
        host = data["hosts"][0]
        assert host["status"] == "changed"
        assert host["added_ports"] == ["tcp/443"]
        assert host["changed_ports"][0]["port"] == "tcp/80"

        missing = client.get(
            "/api/scans/compare",
            params={"base_id": base_id, "compare_id": "scan_missing"},
        )
        assert missing.status_code == 404
    finally:
        scan_store.delete_scan(base_id)
        scan_store.delete_scan(compare_id)


def test_scan_websocket_snapshot_and_ping(client, seeded_scan: str) -> None:
    with client.websocket_connect(f"/api/ws/scans/{seeded_scan}") as websocket:
        snapshot = websocket.receive_json()
        assert snapshot["type"] == "snapshot"
        assert snapshot["data"]["id"] == seeded_scan
        assert snapshot["data"]["status"] == "completed"
        websocket.send_text("ping")
        pong = websocket.receive_json()
        assert pong["type"] == "pong"

    with client.websocket_connect("/api/ws/scans/scan_missing") as websocket:
        with pytest.raises(Exception):
            websocket.receive_json()


def test_scan_validation_and_delete(client, monkeypatch) -> None:
    monkeypatch.setattr(manager, "start", lambda scan_id, config: None)
    no_target = client.post(
        "/api/scans",
        json={"workspace_id": "default", "config": {"target": "", "mode": "single"}},
    )
    assert no_target.status_code == 422

    missing_workspace = client.post(
        "/api/scans",
        json={
            "workspace_id": "ws_missing",
            "config": {"target": "10.0.0.1", "mode": "single"},
        },
    )
    assert missing_workspace.status_code == 404

    created = client.post(
        "/api/scans",
        json={
            "workspace_id": "default",
            "label": "Delete me",
            "config": {"target": "127.0.0.1", "mode": "single"},
        },
    )
    assert created.status_code == 201
    scan_id = created.json()["id"]
    assert client.get(f"/api/scans/{scan_id}").json()["label"] == "Delete me"
    assert client.delete(f"/api/scans/{scan_id}").status_code == 200
    assert client.get(f"/api/scans/{scan_id}").status_code == 404
