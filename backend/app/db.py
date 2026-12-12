"""Small, thread-safe SQLite persistence layer.

A new connection is opened per operation. SQLite WAL mode allows the scanner
task and API requests to read and write concurrently without sharing objects
between threads.
"""

from __future__ import annotations

import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Iterator

from .config import DB_PATH, ensure_dirs

SCHEMA = """
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scans (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    mode TEXT NOT NULL,
    status TEXT NOT NULL,
    target TEXT NOT NULL,
    config_json TEXT NOT NULL,
    command TEXT NOT NULL DEFAULT '',
    stage INTEGER NOT NULL DEFAULT 0,
    progress REAL NOT NULL DEFAULT 0,
    hosts_up INTEGER NOT NULL DEFAULT 0,
    open_ports INTEGER NOT NULL DEFAULT 0,
    started_at TEXT,
    finished_at TEXT,
    exit_code INTEGER,
    raw_output TEXT NOT NULL DEFAULT '',
    stage1_xml TEXT,
    stage2_xml TEXT,
    error TEXT,
    summary_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_scans_workspace ON scans(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS hosts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    host_key TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'up',
    ip_address TEXT,
    ipv6_address TEXT,
    mac_address TEXT,
    mac_vendor TEXT,
    hostnames_json TEXT NOT NULL DEFAULT '[]',
    os_json TEXT NOT NULL DEFAULT '[]',
    uptime_json TEXT NOT NULL DEFAULT '{}',
    latency REAL,
    stage INTEGER NOT NULL DEFAULT 1,
    UNIQUE(scan_id, host_key)
);

CREATE TABLE IF NOT EXISTS ports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    host_id INTEGER NOT NULL REFERENCES hosts(id) ON DELETE CASCADE,
    protocol TEXT NOT NULL,
    port INTEGER NOT NULL,
    state TEXT NOT NULL,
    reason TEXT,
    service_name TEXT,
    product TEXT,
    version TEXT,
    extrainfo TEXT,
    tunnel TEXT,
    method TEXT,
    conf INTEGER,
    cpes_json TEXT NOT NULL DEFAULT '[]',
    stage INTEGER NOT NULL DEFAULT 1,
    UNIQUE(scan_id, host_id, protocol, port)
);
CREATE INDEX IF NOT EXISTS idx_ports_scan ON ports(scan_id);

CREATE TABLE IF NOT EXISTS script_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    host_id INTEGER NOT NULL REFERENCES hosts(id) ON DELETE CASCADE,
    port_id INTEGER REFERENCES ports(id) ON DELETE CASCADE,
    protocol TEXT,
    port INTEGER,
    script_id TEXT NOT NULL,
    output TEXT NOT NULL DEFAULT '',
    elements_json TEXT NOT NULL DEFAULT '{}',
    source TEXT NOT NULL DEFAULT 'port',
    stage INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_scripts_scan ON script_results(scan_id);

CREATE TABLE IF NOT EXISTS scan_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);
"""


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def new_id(prefix: str = "") -> str:
    value = uuid.uuid4().hex
    return f"{prefix}{value}" if prefix else value


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    ensure_dirs()
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    ensure_dirs()
    with connect() as conn:
        conn.executescript(SCHEMA)
        row = conn.execute("SELECT COUNT(*) AS n FROM workspaces").fetchone()
        if row["n"] == 0:
            now = utc_now()
            conn.execute(
                "INSERT INTO workspaces (id, name, description, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?)",
                (
                    "default",
                    "Default Workspace",
                    "Scans and findings collected in this workspace.",
                    now,
                    now,
                ),
            )


def row_to_dict(row: sqlite3.Row | None) -> dict | None:
    return dict(row) if row is not None else None
