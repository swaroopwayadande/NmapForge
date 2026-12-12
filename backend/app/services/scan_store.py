"""Persistence and read models for scans, hosts, ports, and NSE findings."""

from __future__ import annotations

import json
from datetime import datetime
from typing import Any

from ..db import connect, new_id, utc_now
from ..schemas import ScanConfig
from .nmap_xml import merge_nmap_xml_documents

_ALLOWED_SCAN_FIELDS = {
    "label",
    "status",
    "command",
    "stage",
    "progress",
    "hosts_up",
    "open_ports",
    "started_at",
    "finished_at",
    "exit_code",
    "raw_output",
    "stage1_xml",
    "stage2_xml",
    "error",
    "summary_json",
}


def _json_dump(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _json_load(value: str | None, fallback: Any) -> Any:
    if not value:
        return fallback
    try:
        return json.loads(value)
    except (TypeError, json.JSONDecodeError):
        return fallback


def create_scan(
    config: ScanConfig,
    workspace_id: str,
    label: str | None = None,
) -> dict:
    scan_id = new_id("scan_")
    now = utc_now()
    display_label = (label or "").strip() or f"{config.target or 'Untargeted'} · {now[11:19]}"
    with connect() as conn:
        workspace = conn.execute("SELECT id FROM workspaces WHERE id=?", (workspace_id,)).fetchone()
        if workspace is None:
            workspace_id = "default"
        conn.execute(
            """
            INSERT INTO scans (id, workspace_id, label, mode, status, target, config_json,
                               created_at, summary_json)
            VALUES (?, ?, ?, ?, 'queued', ?, ?, ?, '{}')
            """,
            (
                scan_id,
                workspace_id,
                display_label,
                config.mode,
                config.target,
                _json_dump(config.model_dump()),
                now,
            ),
        )
        row = conn.execute("SELECT * FROM scans WHERE id=?", (scan_id,)).fetchone()
    return _scan_row(row)


def _scan_row(row: Any) -> dict:
    record = dict(row)
    record["config"] = _json_load(record.pop("config_json", "{}"), {})
    record["summary"] = _json_load(record.pop("summary_json", "{}"), {})
    record["has_stage1_xml"] = bool(record.get("stage1_xml"))
    record["has_stage2_xml"] = bool(record.get("stage2_xml"))
    record["has_output"] = bool(record.get("raw_output"))
    record.pop("stage1_xml", None)
    record.pop("stage2_xml", None)
    record.pop("raw_output", None)
    return record


def get_scan(scan_id: str, include_raw_output: bool = False) -> dict | None:
    with connect() as conn:
        row = conn.execute("SELECT * FROM scans WHERE id=?", (scan_id,)).fetchone()
    if row is None:
        return None
    record = _scan_row(row)
    if include_raw_output:
        record["raw_output"] = row["raw_output"]
        record["stage1_xml"] = row["stage1_xml"]
        record["stage2_xml"] = row["stage2_xml"]
    return record


def get_scan_config(scan_id: str) -> ScanConfig | None:
    record = get_scan(scan_id)
    if not record:
        return None
    try:
        return ScanConfig.model_validate(record["config"])
    except Exception:
        return None


def get_scan_logs(scan_id: str) -> str:
    with connect() as conn:
        row = conn.execute("SELECT raw_output FROM scans WHERE id=?", (scan_id,)).fetchone()
    return row["raw_output"] if row else ""


def get_scan_xml(scan_id: str, stage: int | None = None) -> tuple[str, int | None]:
    with connect() as conn:
        row = conn.execute(
            "SELECT stage1_xml, stage2_xml FROM scans WHERE id=?", (scan_id,)
        ).fetchone()
    if row is None:
        return "", stage
    if stage == 1:
        return row["stage1_xml"] or "", 1
    if stage == 2:
        return row["stage2_xml"] or "", 2
    if row["stage2_xml"]:
        return row["stage2_xml"], 2
    if row["stage1_xml"]:
        return row["stage1_xml"], 1
    return "", None


def update_scan(scan_id: str, **fields: Any) -> None:
    updates = {key: value for key, value in fields.items() if key in _ALLOWED_SCAN_FIELDS}
    if not updates:
        return
    if "summary_json" in updates and not isinstance(updates["summary_json"], str):
        updates["summary_json"] = _json_dump(updates["summary_json"])
    assignments = ", ".join(f"{key}=?" for key in updates)
    values = list(updates.values()) + [scan_id]
    with connect() as conn:
        conn.execute(f"UPDATE scans SET {assignments} WHERE id=?", values)


def mark_running(scan_id: str, command: str, stage: int = 1) -> None:
    update_scan(
        scan_id,
        status="running",
        command=command,
        stage=stage,
        started_at=utc_now(),
        error=None,
        progress=2,
    )


def mark_finished(
    scan_id: str,
    status: str,
    *,
    exit_code: int | None = None,
    error: str | None = None,
    progress: float | None = None,
) -> None:
    fields: dict[str, Any] = {
        "status": status,
        "finished_at": utc_now(),
        "exit_code": exit_code,
        "error": error,
    }
    if progress is not None:
        fields["progress"] = progress
    update_scan(scan_id, **fields)


def list_scans(
    workspace_id: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> dict:
    where = "WHERE scans.workspace_id=?" if workspace_id else ""
    params: list[Any] = [workspace_id] if workspace_id else []
    with connect() as conn:
        total = conn.execute(f"SELECT COUNT(*) AS n FROM scans {where}", params).fetchone()["n"]
        rows = conn.execute(
            f"""
            SELECT scans.*, workspaces.name AS workspace_name
            FROM scans JOIN workspaces ON workspaces.id=scans.workspace_id
            {where}
            ORDER BY scans.created_at DESC
            LIMIT ? OFFSET ?
            """,
            [*params, max(1, min(limit, 200)), max(0, offset)],
        ).fetchall()
    scans = []
    for row in rows:
        item = _scan_row(row)
        item["workspace_name"] = row["workspace_name"]
        item.pop("command", None)
        scans.append(item)
    return {"scans": scans, "total": total}


def get_scan_detail(scan_id: str) -> dict | None:
    record = get_scan(scan_id)
    if record is None:
        return None
    with connect() as conn:
        host_rows = conn.execute(
            "SELECT * FROM hosts WHERE scan_id=? ORDER BY host_key", (scan_id,)
        ).fetchall()
        port_rows = conn.execute(
            "SELECT * FROM ports WHERE scan_id=? ORDER BY host_id, protocol, port", (scan_id,)
        ).fetchall()
        script_rows = conn.execute(
            "SELECT * FROM script_results WHERE scan_id=? ORDER BY host_id, protocol, port, script_id",
            (scan_id,),
        ).fetchall()
    scripts_by_port: dict[int, list] = {}
    host_scripts: dict[int, list] = {}
    for script in script_rows:
        record_script = {
            "id": script["script_id"],
            "output": script["output"],
            "elements": _json_load(script["elements_json"], []),
            "source": script["source"],
            "stage": script["stage"],
        }
        if script["port_id"]:
            scripts_by_port.setdefault(script["port_id"], []).append(record_script)
        else:
            host_scripts.setdefault(script["host_id"], []).append(record_script)
    ports_by_host: dict[int, list] = {}
    for port in port_rows:
        ports_by_host.setdefault(port["host_id"], []).append(
            {
                "id": port["id"],
                "protocol": port["protocol"],
                "port": port["port"],
                "state": port["state"],
                "reason": port["reason"],
                "stage": port["stage"],
                "service": {
                    "name": port["service_name"] or "",
                    "product": port["product"] or "",
                    "version": port["version"] or "",
                    "extrainfo": port["extrainfo"] or "",
                    "tunnel": port["tunnel"] or "",
                    "method": port["method"] or "",
                    "conf": port["conf"] or 0,
                    "cpes": _json_load(port["cpes_json"], []),
                },
                "scripts": scripts_by_port.get(port["id"], []),
            }
        )
    hosts = []
    for host in host_rows:
        host_dict = dict(host)
        host_dict["hostnames"] = _json_load(host_dict.pop("hostnames_json"), [])
        host_dict["os"] = _json_load(host_dict.pop("os_json"), [])
        host_dict["uptime"] = _json_load(host_dict.pop("uptime_json"), {})
        host_dict["ports"] = ports_by_host.get(host["id"], [])
        host_dict["scripts"] = host_scripts.get(host["id"], [])
        hosts.append(host_dict)
    record["hosts"] = hosts
    record["counts"] = {
        "hosts": len(hosts),
        "ports": sum(len(host["ports"]) for host in hosts),
        "scripts": len(script_rows),
    }
    return record


def delete_scan(scan_id: str) -> bool:
    with connect() as conn:
        cursor = conn.execute("DELETE FROM scans WHERE id=?", (scan_id,))
    return cursor.rowcount > 0


def _append_run_xml(scan_id: str, stage: int, xml_doc: str | None, conn) -> None:
    if not xml_doc:
        return
    field = "stage1_xml" if stage == 1 else "stage2_xml"
    row = conn.execute(f"SELECT {field} AS doc FROM scans WHERE id=?", (scan_id,)).fetchone()
    existing = row["doc"] if row else None
    if not existing:
        merged = xml_doc
    else:
        merged = merge_nmap_xml_documents([existing, xml_doc])
    conn.execute(f"UPDATE scans SET {field}=? WHERE id=?", (merged, scan_id))


def _upsert_host(conn, scan_id: str, host: dict, stage: int) -> int:
    values = {
        "scan_id": scan_id,
        "host_key": host["host_key"],
        "state": host.get("state", "up"),
        "ip_address": host.get("ip_address"),
        "ipv6_address": host.get("ipv6_address"),
        "mac_address": host.get("mac_address"),
        "mac_vendor": host.get("mac_vendor"),
        "hostnames_json": _json_dump(host.get("hostnames", [])),
        "os_json": _json_dump(host.get("os", [])),
        "uptime_json": _json_dump(host.get("uptime", {})),
        "latency": host.get("latency"),
        "stage": stage,
    }
    conn.execute(
        """
        INSERT INTO hosts (scan_id, host_key, state, ip_address, ipv6_address, mac_address,
                           mac_vendor, hostnames_json, os_json, uptime_json, latency, stage)
        VALUES (:scan_id, :host_key, :state, :ip_address, :ipv6_address, :mac_address,
                :mac_vendor, :hostnames_json, :os_json, :uptime_json, :latency, :stage)
        ON CONFLICT(scan_id, host_key) DO UPDATE SET
            state=excluded.state,
            ip_address=COALESCE(excluded.ip_address, hosts.ip_address),
            ipv6_address=COALESCE(excluded.ipv6_address, hosts.ipv6_address),
            mac_address=COALESCE(excluded.mac_address, hosts.mac_address),
            mac_vendor=COALESCE(excluded.mac_vendor, hosts.mac_vendor),
            hostnames_json=CASE WHEN excluded.hostnames_json != '[]'
                THEN excluded.hostnames_json ELSE hosts.hostnames_json END,
            os_json=CASE WHEN excluded.os_json != '[]'
                THEN excluded.os_json ELSE hosts.os_json END,
            uptime_json=CASE WHEN excluded.uptime_json != '{}'
                THEN excluded.uptime_json ELSE hosts.uptime_json END,
            latency=COALESCE(excluded.latency, hosts.latency),
            stage=MAX(hosts.stage, excluded.stage)
        """,
        values,
    )
    row = conn.execute(
        "SELECT id FROM hosts WHERE scan_id=? AND host_key=?", (scan_id, host["host_key"])
    ).fetchone()
    return int(row["id"])


def _upsert_port(conn, scan_id: str, host_id: int, port: dict, stage: int) -> int:
    service = port.get("service", {})
    values = {
        "scan_id": scan_id,
        "host_id": host_id,
        "protocol": port["protocol"],
        "port": port["port"],
        "state": port.get("state", "open"),
        "reason": port.get("reason", ""),
        "service_name": service.get("name", ""),
        "product": service.get("product", ""),
        "version": service.get("version", ""),
        "extrainfo": service.get("extrainfo", ""),
        "tunnel": service.get("tunnel", ""),
        "method": service.get("method", ""),
        "conf": service.get("conf", 0),
        "cpes_json": _json_dump(service.get("cpes", [])),
        "stage": stage,
    }
    conn.execute(
        """
        INSERT INTO ports (scan_id, host_id, protocol, port, state, reason, service_name,
                           product, version, extrainfo, tunnel, method, conf, cpes_json, stage)
        VALUES (:scan_id, :host_id, :protocol, :port, :state, :reason, :service_name,
                :product, :version, :extrainfo, :tunnel, :method, :conf, :cpes_json, :stage)
        ON CONFLICT(scan_id, host_id, protocol, port) DO UPDATE SET
            state=excluded.state,
            reason=COALESCE(NULLIF(excluded.reason, ''), ports.reason),
            service_name=COALESCE(NULLIF(excluded.service_name, ''), ports.service_name),
            product=COALESCE(NULLIF(excluded.product, ''), ports.product),
            version=COALESCE(NULLIF(excluded.version, ''), ports.version),
            extrainfo=COALESCE(NULLIF(excluded.extrainfo, ''), ports.extrainfo),
            tunnel=COALESCE(NULLIF(excluded.tunnel, ''), ports.tunnel),
            method=COALESCE(NULLIF(excluded.method, ''), ports.method),
            conf=MAX(ports.conf, excluded.conf),
            cpes_json=CASE WHEN excluded.cpes_json != '[]'
                THEN excluded.cpes_json ELSE ports.cpes_json END,
            stage=MAX(ports.stage, excluded.stage)
        """,
        values,
    )
    row = conn.execute(
        "SELECT id FROM ports WHERE scan_id=? AND host_id=? AND protocol=? AND port=?",
        (scan_id, host_id, port["protocol"], port["port"]),
    ).fetchone()
    return int(row["id"])


def _insert_scripts(conn, scan_id: str, host_id: int, port_id: int | None, scripts: list[dict], stage: int, source: str) -> None:
    if port_id is not None:
        conn.execute("DELETE FROM script_results WHERE scan_id=? AND port_id=?", (scan_id, port_id))
    else:
        conn.execute(
            "DELETE FROM script_results WHERE scan_id=? AND host_id=? AND source='host'",
            (scan_id, host_id),
        )
    for script in scripts:
        conn.execute(
            """
            INSERT INTO script_results (scan_id, host_id, port_id, protocol, port, script_id,
                                        output, elements_json, source, stage)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                scan_id,
                host_id,
                port_id,
                None,
                None,
                script.get("id", "unknown"),
                script.get("output", ""),
                _json_dump(script.get("elements", [])),
                source,
                stage,
            ),
        )


def save_results(
    scan_id: str,
    parsed: dict,
    stage: int,
    xml_doc: str | None = None,
    extra_summary: dict | None = None,
) -> dict:
    """Merge parsed Nmap results into the scan's persistent result set."""
    hosts = parsed.get("hosts", [])
    with connect() as conn:
        existing = conn.execute(
            "SELECT summary_json FROM scans WHERE id=?", (scan_id,)
        ).fetchone()
        if existing is None:
            raise KeyError(scan_id)
        for host in hosts:
            host_id = _upsert_host(conn, scan_id, host, stage)
            for port in host.get("ports", []):
                port_id = _upsert_port(conn, scan_id, host_id, port, stage)
                _insert_scripts(
                    conn,
                    scan_id,
                    host_id,
                    port_id,
                    port.get("scripts", []),
                    stage,
                    source="port",
                )
                # Fill script_result.protocol/port for easier grouping.
                conn.execute(
                    "UPDATE script_results SET protocol=?, port=? WHERE scan_id=? AND port_id=?",
                    (port["protocol"], port["port"], scan_id, port_id),
                )
            _insert_scripts(
                conn,
                scan_id,
                host_id,
                None,
                host.get("scripts", []),
                stage,
                source="host",
            )
        _append_run_xml(scan_id, stage, xml_doc, conn)
        host_count = conn.execute(
            "SELECT COUNT(*) AS n FROM hosts WHERE scan_id=?", (scan_id,)
        ).fetchone()["n"]
        port_count = conn.execute(
            "SELECT COUNT(*) AS n FROM ports WHERE scan_id=? AND state LIKE 'open%'", (scan_id,)
        ).fetchone()["n"]
        service_count = conn.execute(
            "SELECT COUNT(DISTINCT protocol || ':' || port) AS n FROM ports "
            "WHERE scan_id=? AND state LIKE 'open%'",
            (scan_id,),
        ).fetchone()["n"]
        script_count = conn.execute(
            "SELECT COUNT(*) AS n FROM script_results WHERE scan_id=?", (scan_id,)
        ).fetchone()["n"]
        summary = _json_load(existing["summary_json"], {})
        if stage == 1:
            summary["stage1"] = parsed.get("summary", {})
        else:
            summary["stage2"] = parsed.get("summary", {})
        summary["counts"] = {
            "hosts": host_count,
            "ports": port_count,
            "services": service_count,
            "scripts": script_count,
        }
        if extra_summary:
            summary.update(extra_summary)
        conn.execute(
            """
            UPDATE scans SET summary_json=?, hosts_up=?, open_ports=?,
                   stage=MAX(stage, ?)
            WHERE id=?
            """,
            (_json_dump(summary), host_count, port_count, stage, scan_id),
        )
    return summary


def set_scan_xml(scan_id: str, stage: int, xml_doc: str) -> None:
    field = "stage1_xml" if stage == 1 else "stage2_xml"
    update_scan(scan_id, **{field: xml_doc})


# ---------------------------------------------------------------------------
# Workspaces
# ---------------------------------------------------------------------------


def list_workspaces() -> list[dict]:
    with connect() as conn:
        rows = conn.execute(
            """
            SELECT w.*, COUNT(s.id) AS scan_count
            FROM workspaces w LEFT JOIN scans s ON s.workspace_id=w.id
            GROUP BY w.id ORDER BY w.created_at
            """
        ).fetchall()
    return [dict(row) for row in rows]


def create_workspace(name: str, description: str = "") -> dict:
    now = utc_now()
    workspace_id = new_id("ws_")
    with connect() as conn:
        conn.execute(
            "INSERT INTO workspaces (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
            (workspace_id, name.strip(), description.strip(), now, now),
        )
        row = conn.execute("SELECT * FROM workspaces WHERE id=?", (workspace_id,)).fetchone()
    result = dict(row)
    result["scan_count"] = 0
    return result


def update_workspace(workspace_id: str, name: str | None, description: str | None) -> dict | None:
    updates: dict[str, str] = {}
    if name is not None:
        updates["name"] = name.strip()
    if description is not None:
        updates["description"] = description.strip()
    if not updates:
        return get_workspace(workspace_id)
    updates["updated_at"] = utc_now()
    assignments = ", ".join(f"{key}=?" for key in updates)
    with connect() as conn:
        cursor = conn.execute(
            f"UPDATE workspaces SET {assignments} WHERE id=?",
            [*updates.values(), workspace_id],
        )
        if cursor.rowcount == 0:
            return None
    return get_workspace(workspace_id)


def get_workspace(workspace_id: str) -> dict | None:
    with connect() as conn:
        row = conn.execute(
            """
            SELECT w.*, COUNT(s.id) AS scan_count
            FROM workspaces w LEFT JOIN scans s ON s.workspace_id=w.id
            WHERE w.id=? GROUP BY w.id
            """,
            (workspace_id,),
        ).fetchone()
    return dict(row) if row else None


def delete_workspace(workspace_id: str) -> tuple[bool, str | None]:
    if workspace_id == "default":
        return False, "The default workspace cannot be deleted."
    with connect() as conn:
        cursor = conn.execute("DELETE FROM workspaces WHERE id=?", (workspace_id,))
    if cursor.rowcount == 0:
        return False, "Workspace not found."
    return True, None


# ---------------------------------------------------------------------------
# Scan comparison
# ---------------------------------------------------------------------------


def _host_port_map(scan_id: str) -> dict[str, dict]:
    with connect() as conn:
        hosts = conn.execute(
            "SELECT id, host_key, ip_address, hostnames_json, os_json FROM hosts WHERE scan_id=?",
            (scan_id,),
        ).fetchall()
        ports = conn.execute(
            """
            SELECT host_id, protocol, port, state, service_name, product, version
            FROM ports WHERE scan_id=? AND state LIKE 'open%'
            """,
            (scan_id,),
        ).fetchall()
        scripts = conn.execute(
            "SELECT host_id, script_id FROM script_results WHERE scan_id=?", (scan_id,)
        ).fetchall()
    scripts_by_host: dict[int, set[str]] = {}
    for script in scripts:
        scripts_by_host.setdefault(script["host_id"], set()).add(script["script_id"])
    ports_by_host: dict[int, dict[str, dict]] = {}
    for port in ports:
        ports_by_host.setdefault(port["host_id"], {})[f"{port['protocol']}/{port['port']}"] = dict(port)
    result: dict[str, dict] = {}
    for host in hosts:
        hostnames = _json_load(host["hostnames_json"], [])
        result[host["host_key"]] = {
            "host_key": host["host_key"],
            "ip_address": host["ip_address"],
            "hostnames": hostnames,
            "os": _json_load(host["os_json"], []),
            "ports": ports_by_host.get(host["id"], {}),
            "scripts": sorted(scripts_by_host.get(host["id"], set())),
        }
    return result


def compare_scans(base_id: str, compare_id: str) -> dict | None:
    base = get_scan_detail(base_id)
    compare = get_scan_detail(compare_id)
    if base is None or compare is None:
        return None
    base_hosts = _host_port_map(base_id)
    compare_hosts = _host_port_map(compare_id)
    all_host_keys = sorted(set(base_hosts) | set(compare_hosts))
    host_diffs = []
    for host_key in all_host_keys:
        in_base = host_key in base_hosts
        in_compare = host_key in compare_hosts
        base_ports = base_hosts.get(host_key, {}).get("ports", {})
        compare_ports = compare_hosts.get(host_key, {}).get("ports", {})
        added_ports = sorted(set(compare_ports) - set(base_ports))
        removed_ports = sorted(set(base_ports) - set(compare_ports))
        changed_ports = []
        for key in sorted(set(base_ports) & set(compare_ports)):
            left = base_ports[key]
            right = compare_ports[key]
            changes = []
            for field in ("state", "service_name", "product", "version"):
                if (left.get(field) or "") != (right.get(field) or ""):
                    changes.append(
                        {
                            "field": field,
                            "before": left.get(field) or "",
                            "after": right.get(field) or "",
                        }
                    )
            if changes:
                changed_ports.append({"port": key, "changes": changes})
        status = "added" if in_compare and not in_base else "removed" if in_base and not in_compare else "changed" if (added_ports or removed_ports or changed_ports) else "unchanged"
        meta = compare_hosts.get(host_key) or base_hosts.get(host_key) or {}
        host_diffs.append(
            {
                **meta,
                "status": status,
                "in_base": in_base,
                "in_compare": in_compare,
                "added_ports": added_ports,
                "removed_ports": removed_ports,
                "changed_ports": changed_ports,
            }
        )
    return {
        "base": {
            "id": base_id,
            "label": base.get("label"),
            "created_at": base.get("created_at"),
            "summary": base.get("summary"),
        },
        "compare": {
            "id": compare_id,
            "label": compare.get("label"),
            "created_at": compare.get("created_at"),
            "summary": compare.get("summary"),
        },
        "summary": {
            "hosts_added": sum(1 for host in host_diffs if host["status"] == "added"),
            "hosts_removed": sum(1 for host in host_diffs if host["status"] == "removed"),
            "hosts_changed": sum(
                1
                for host in host_diffs
                if host["status"] == "changed"
                and not host["added_ports"]
                and not host["removed_ports"]
                and host["changed_ports"]
            ),
            "ports_added": sum(len(host["added_ports"]) for host in host_diffs),
            "ports_removed": sum(len(host["removed_ports"]) for host in host_diffs),
            "services_changed": sum(len(host["changed_ports"]) for host in host_diffs),
        },
        "hosts": host_diffs,
    }
