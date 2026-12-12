# NmapForge — Technical Project Report

| Field | Value |
| --- | --- |
| Project | NmapForge — Advanced Nmap Enumeration Studio |
| Repository | <https://github.com/swaroopwayadande/NmapForge> |
| Version | `1.0.0` (`backend/app/config.py`, `backend/app/__init__.py`) |
| Branch / remote | `master` → `origin/master` |
| Report date | 12 December 2026 |
| Status | Source-complete desktop application; backend tests and frontend build pass locally; no tagged release or published release assets yet; no `LICENSE` file |

> **Scope of this report.** Everything below is based on the checked-in source, packaging scripts, and workflow definitions in this repository. It deliberately separates what is implemented from what is planned. The user-facing guide is [README.md](README.md); this document covers design, internals, build engineering, security posture, and test coverage in more depth.

---

## Contents

1. [Executive Summary and Problem Statement](#1-executive-summary-and-problem-statement)
2. [System Architecture and Technology Stack](#2-system-architecture-and-technology-stack)
3. [Module-by-Module Workflow and Data Flow](#3-module-by-module-workflow-and-data-flow)
4. [Cross-Platform Build and Release Engineering](#4-cross-platform-build-and-release-engineering)
5. [Security, Error Handling, and Edge Cases](#5-security-error-handling-and-edge-cases)
6. [Testing and Realistic Roadmap](#6-testing-and-realistic-roadmap)

---

## 1. Executive Summary and Problem Statement

### 1.1 The problem

Nmap is the reference tool for network discovery and service enumeration, but a repeatable enumeration workflow still requires manual work:

1. **Flag assembly is error-prone.** Raw-socket scans, host discovery, version detection, NSE categories, timing, evasion, and output options interact in ways that are easy to get wrong.
2. **Discovery and deep enumeration are separate runs.** A fast full-port sweep must be followed by a targeted per-host deep scan, and the open-port list must be carried between them by hand.
3. **Results are fragmented.** XML, console output, NSE script output, and scan history live in different places. Comparing two runs usually means diffing files.
4. **NSE discovery and arguments are opaque.** Finding the right script, understanding its arguments, and validating a custom script require reading Lua source and Nmap documentation.
5. **Privilege failures are noisy.** `-sS`, `-O`, and `-sU` fail with root/Administrator errors that are not actionable in a GUI.

### 1.2 The solution

NmapForge is a **local desktop orchestration layer around the system Nmap binary**. It does not reimplement scanning. It provides:

- A structured `ScanConfig` model with server-side validation.
- A live Nmap command that can be edited and parsed back into structured controls.
- A two-stage pipeline: fast port discovery, then per-host targeted deep enumeration.
- Port-triggered NSE rules that add scripts only when matching services are found.
- Live output and progress over a per-scan WebSocket.
- Normalized SQLite storage of hosts, ports, services, OS matches, and NSE results.
- Workspaces, history reload, and two-scan comparison.
- JSON, Markdown, and raw XML export.
- An NSE catalog browser, typed script arguments, and a custom `.nse` editor with validation and local probing.
- Cross-platform packaging: a Windows Inno Setup installer and a Linux AppImage/tarball, both built from a PyInstaller onedir bundle.

The design goal is **observable, repeatable enumeration**, not autonomous exploitation or a hosted scanning service. All scan data remains on the local machine.

### 1.3 Comparison with Zenmap

Zenmap is Nmap's official graphical front end. It is a mature general-purpose GUI for running Nmap, saving profiles, browsing results, viewing network topology, and comparing scans. NmapForge is an independent, workflow-oriented tool with a different centre of gravity.

| Dimension | Zenmap (official Nmap GUI) | NmapForge |
| --- | --- | --- |
| Primary audience | General Nmap users who want a GUI over the CLI | Security engineers running repeatable enumeration workflows |
| Distribution | Shipped with/alongside Nmap on supported platforms | Separate application; Nmap is an external prerequisite |
| UI technology | Native desktop GUI | React/TypeScript SPA in a pywebview window, served by an embedded FastAPI backend |
| Profiles | Built-in and user-editable scan profiles | Six opinionated profiles plus custom configuration; profiles compile into a fully editable command |
| Command editing | Nmap command field | Bidirectional round-trip: command text can be parsed back into structured controls |
| Discovery → deep scan | Separate scans, manually correlated | Automated two-stage pipeline: Stage 1 finds open ports; Stage 2 runs per host against only those ports |
| NSE assistance | Script selection as part of profile/command editing | Searchable catalog, metadata-derived argument types, custom script editor, validation, and local probe |
| Conditional scripts | Not a built-in workflow | Enabled rules add scripts during Stage 2 when trigger ports are open |
| Persistence | Saved scan files and result comparison | SQLite scan history with workspaces, reload, merge of both stages, and structured comparison |
| Topology map | Yes | Not implemented; this is a deliberate scope difference |
| Exports | Nmap output formats and report generation | JSON, Markdown, and raw stage-aware XML |
| Privilege help | Nmap errors surface in output | Preflight detection, actionable dialog, `-sT` fallback, and optional Linux `pkexec` elevation with a control supervisor |
| Platforms | Distributed with Nmap on supported platforms | Windows and Linux release artifacts; macOS path logic exists but no macOS CI build |

The tools are complementary. Zenmap remains a better fit for topology-centric exploration and ad-hoc use. NmapForge is aimed at teams that want a modern, persistent, pipeline-oriented enumeration workspace.

### 1.4 Delivered scope at a glance

- **Backend:** FastAPI + Pydantic v2 + Uvicorn, 24 Python modules (~5,100 lines) under `backend/app/`.
- **Frontend:** React 18 + TypeScript 5.7 + Vite 6 + Tailwind CSS, 35 TS/TSX files (~10,600 lines) under `frontend/src/`.
- **Persistence:** SQLite in WAL mode with `workspaces`, `scans`, `hosts`, `ports`, `script_results`, and `scan_events` tables.
- **Tests:** 52 pytest tests across five test modules (~990 lines).
- **Packaging:** PyInstaller onedir/windowed spec, Linux build script (tarball + AppImage), Inno Setup installer, GitHub Actions release workflow.
- **Not delivered:** code signing, public release, license grant, auto-update, authentication, scheduled/queued scans, topology visualization, and a macOS CI artifact.

---

## 2. System Architecture and Technology Stack

### 2.1 Technology stack

| Layer | Technology | Role |
| --- | --- | --- |
| Desktop shell | `pywebview` 6.x | Native window hosting the local web UI; Windows uses EdgeChromium/WebView2, Linux uses GTK/WebKit2 |
| Desktop launcher | `desktop.py` | Binds a localhost socket, starts Uvicorn in a daemon thread, opens the window, owns shutdown |
| Frontend | React 18.3, TypeScript 5.7, Vite 6.0, Tailwind CSS 3.4, lucide-react | Application shell, scan controls, results views, NSE workbench |
| API | FastAPI 0.115+, Uvicorn 0.30+, Pydantic 2.9+ | REST and WebSocket surface, validation, static SPA serving |
| Scan engine | System `nmap` binary | Performs all network scanning and XML/NSE output |
| Persistence | SQLite 3 (WAL mode) | Workspaces, scans, hosts, ports, scripts, event history |
| NSE metadata | Custom regex parser | Dependency-free extraction of NSE Lua metadata and `@args` documentation |
| Packaging | PyInstaller 6.10+ | Onedir, windowed desktop bundle |
| Linux packaging | `build_linux.sh` + AppImage tooling | Tarball and AppImage |
| Windows packaging | Inno Setup 6 | Per-machine installer |
| CI/CD | GitHub Actions | Windows/Linux builds, frozen smoke tests, release asset publication |

### 2.2 Deployment topology

```text
┌────────────────────────────── pywebview window ──────────────────────────────┐
│  React 18 SPA (built by Vite into frontend/dist)                             │
│  App.tsx · ScanToolbar · CommandLine · OptionsDrawer · WorkspaceTabs         │
│  HostSidebar · HostMatrix · DetailPanel · HistoryDrawer · dialogs            │
└───────────────▲──────────────────────────────────┬───────────────────────────┘
                │ REST /api/*                       │ WebSocket /api/ws/scans/{id}
┌───────────────┴──────────────────────────────────▼───────────────────────────┐
│  FastAPI application (Uvicorn, bound to 127.0.0.1, default port 8765)        │
│  api/system · api/command · api/scans · api/nse · api/workspaces             │
│                                                                              │
│  services/command_builder     services/scanner     services/nmap_xml         │
│  services/scan_store          services/export      services/nse_catalog      │
│  services/nse_parser          services/nse_runner  services/system_info      │
│                                                                              │
│  SQLite (nmapforge.db, WAL) · custom-scripts/ · logs/ · stage XML           │
└───────────────────────────────┬──────────────────────────────────────────────┘
                                │ asyncio.create_subprocess_exec
                                │ (argument vector, no shell)
                       ┌────────▼─────────┐
                       │ system nmap      │
                       │ XML → stdout     │
                       │ stats → PTY/stderr│
                       └──────────────────┘
```

In frozen builds, the SPA, assets, and optional `bin/nmap` tree are inside the PyInstaller bundle. In source runs they are read from `frontend/dist`, `assets/`, and the project root. Runtime data is written to a writable per-user directory for frozen builds and to `backend/data/` for source runs.

### 2.3 Frontend architecture

- **`App.tsx`** is the orchestrator. It loads system info and command options, tracks the selected workspace and scan, manages the editable command, owns the scan lifecycle calls, and opens the missing-Nmap and privilege dialogs.
- **`ScanToolbar`** provides target entry, target-file import, profile selection, scan start/cancel, and mode selection.
- **`CommandLine`** renders the canonical Nmap command, accepts manual edits, applies the round-trip parser, and surfaces validation warnings.
- **`OptionsDrawer`** contains four tabs: `Scan Flags`, `NSE Scripts`, `Timing & Evasion`, and `Auto-Enum Rules`.
- **Workspace tabs** are `Output`, `Ports / Hosts`, `NSE Scripts`, `Host Details`, and `History`. `PortsTab` is a sortable, filterable table; `NseTab` groups findings by host/port/script; `HostDetailsTab` shows addressing, OS matches, uptime, latency, and traceroute data; `OutputTab` is a searchable terminal with auto-scroll and script-trace toggle.
- **`HistoryDrawer`** lists scans, supports reload and deletion, and feeds the comparison workflow.
- **`useScanSocket`** maintains a reconnecting per-scan WebSocket and rebuilds terminal state from replayable events.
- Services such as `service.ts` classify ports into SSL/TLS, HTTP, SMB, SSH, database, and other families for filtering and visual grouping.

The SPA is served by FastAPI from `frontend/dist` in packaged and production runs. During development, Vite serves the UI on port 5173 and proxies `/api` and WebSocket traffic to the backend on port 8000.

### 2.4 Backend architecture

- **`app/main.py`** creates the FastAPI app, installs CORS and gzip middleware, mounts `/api` routers, and serves the SPA with a path-traversal check. FastAPI's default OpenAPI docs are available at `/docs`.
- **Lifespan** creates data directories, initializes SQLite and the default workspace, loads the NSE catalog, and shuts down all scan processes on exit.
- **Routers** are thin: they validate payloads, translate service exceptions into HTTP responses, and offload blocking work with `asyncio.to_thread`.
- **Services** hold the domain logic; they do not depend on the web layer except for typed WebSocket publication in `EventHub`.
- **`config.py`** resolves application constants, source/frozen data paths, Nmap and `pkexec` discovery, and hard limits.
- **`runtime_paths.py`** is deliberately import-light so `desktop.py` can use it before the backend package is configured.

### 2.5 Subprocess and XML pipeline

`scanner.py` launches Nmap with `asyncio.create_subprocess_exec`, never through a shell. On POSIX it allocates a pseudo-terminal, sets it raw, and makes it the child's controlling terminal. This matters because Nmap buffers XML when stdout is a pipe; the PTY makes `--stats-every 2s` `<taskprogress>` elements arrive while the scan is running. On Windows it uses pipes with `CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW`.

XML is written to a temporary file while a bounded tail of the decoded stream is scanned for `<taskprogress>` attributes. The temporary XML is later read, parsed, and persisted; stage XML is also stored on the scan row for raw export.

`nmap_xml.py` uses the standard-library `xml.etree.ElementTree` parser. It normalizes:

- IPv4, IPv6, and MAC addresses, plus MAC vendor.
- Host status, hostnames, latency, uptime, and OS matches with accuracy.
- Ports with protocol, state, reason, service name/product/version/extrainfo, tunnel, method, confidence, and CPEs.
- Host scripts and port scripts, including nested NSE `elem` and `table` structures.
- Traceroute hops when the option was enabled.
- Run statistics and a compact summary.

`merge_nmap_xml_documents` combines the per-host Stage 2 XML runs into one valid `nmaprun` document for raw export, preserving host nodes and keeping the last `runstats` block.

### 2.6 Persistence model

SQLite is opened with a new connection per operation (`timeout=30`, foreign keys enabled) and WAL mode, so the scanner task and API requests can read and write concurrently without sharing connection objects.

| Table | Purpose | Notable constraints |
| --- | --- | --- |
| `workspaces` | Named scan collections | `default` workspace is created on first run and cannot be deleted |
| `scans` | Scan metadata, config JSON, command, stage, progress, XML, errors, summary | Cascades from workspace |
| `hosts` | Normalized host records per scan | Unique `(scan_id, host_key)`; stores stage |
| `ports` | Open/closed ports and service metadata | Unique `(scan_id, host_id, protocol, port)`; stores stage |
| `script_results` | Host-level and port-level NSE findings | Nested elements stored as JSON |
| `scan_events` | Event-history table declared in the schema | Not currently written by the runtime; live replay uses the in-memory `EventHub` buffer |

`scan_store.save_results` upserts hosts and ports, inserts script results, appends stage XML, recomputes counts, and merges stage summaries. Later stages enrich the same logical host/port records rather than creating duplicates. `compare_scans` keys hosts and ports consistently and reports added/removed/changed hosts, added/removed ports, and changed service attributes.

### 2.7 Runtime paths and writable data

`runtime_paths.py` intentionally avoids importing `app.config`, because the desktop launcher needs path resolution before the web application is loaded.

| Context | Data directory | Logs |
| --- | --- | --- |
| Source checkout | `backend/data/` | `backend/data/logs/desktop.log` |
| Frozen Windows | `%APPDATA%\NmapForge` | `%APPDATA%\NmapForge\logs\desktop.log` |
| Frozen Linux | `$XDG_DATA_HOME/nmapforge` or `~/.local/share/nmapforge` | `.../logs/desktop.log` |
| Frozen macOS | `~/Library/Application Support/NmapForge` | `.../logs/desktop.log` |

Overrides: `NMAPFORGE_DATA_DIR`, `NMAPFORGE_DB`, `NMAPFORGE_LOG_DIR`. The data directory contains `nmapforge.db`, `custom-scripts/`, and `logs/`.

Nmap discovery order in `find_nmap()` is:

1. `bin/nmap` or `bin/nmap.exe` inside the bundle (portable Nmap tree).
2. `nmap` on `PATH`.
3. `NMAP_BIN` (absolute path or command name).
4. Known install locations on Windows, Linux, and macOS.

The order is worth noting: the bundled copy wins, and `NMAP_BIN` is an override after `PATH`, not before it.

### 2.8 Privilege model

- **Detection:** `is_elevated()` uses `os.geteuid() == 0` on POSIX and `shell32.IsUserAnAdmin()` on Windows.
- **Preflight:** `require_root_for_config()` enumerates the options that need raw sockets: raw scan techniques, raw discovery, `-O`, decoys, fragmentation, source-port spoofing, MAC spoofing, traceroute, and UDP Stage 1 discovery.
- **Linux elevation:** if `pkexec` is available and the app is not already root, `build_elevated_command()` prefixes the command with `pkexec`. The scanner runs a fixed `/bin/sh` supervisor that starts Nmap, watches a user-writable control file for `pause`/`resume`/`stop`/`kill`, and terminates Nmap if the NmapForge parent process disappears.
- **Fallback:** without elevation, the scan is refused before Nmap starts with an explanation, or the user can switch to `-sT`. Two-stage mode automatically uses `-sT` for Stage 1 when not elevated.
- **Windows:** the installer requests admin rights; the app itself runs as the current user. Privileged scans require launching NmapForge as Administrator or choosing a connect scan.

### 2.9 Startup and shutdown sequence

1. `desktop.py` resolves the data/log directories and configures logging.
2. It binds `127.0.0.1:8765`; if busy, it binds an ephemeral port.
3. `ServerThread` starts Uvicorn with the pre-bound socket, avoiding a bind race.
4. FastAPI's lifespan ensures directories, initializes SQLite and the default workspace, and loads the NSE catalog.
5. The launcher polls `/api/health` for up to 25 seconds.
6. Unless `--server-only` is set, pywebview opens the local URL in a 1440×900 window (minimum 1024×700).
7. On window close or signal, `_shutdown()` terminates active Nmap process groups, stops Uvicorn, and exits. The Uvicorn signal handler is disabled so the GUI loop owns signals.

---

## 3. Module-by-Module Workflow and Data Flow

### 3.1 Module map

| Module | Responsibility | Key inputs / outputs |
| --- | --- | --- |
| `desktop.py` | Desktop lifecycle, socket binding, health wait, window, cleanup | CLI flags → Uvicorn thread + pywebview window |
| `frontend/src/App.tsx` | UI state machine, scan lifecycle, dialogs, workspace switching | REST/WS responses → rendered workspace |
| `frontend/src/lib/profiles.ts` | Six built-in profiles and custom profile | Target → `ScanConfig` |
| `backend/app/schemas.py` | Pydantic models for scan config, rules, NSE payloads | JSON → validated models |
| `backend/app/schemas_helpers.py` | Target, port, and extra-argument validation | Raw strings → safe values |
| `backend/app/services/command_builder.py` | Build argv, detect privilege needs, parse edited commands | `ScanConfig` ↔ Nmap argument vector |
| `backend/app/services/scanner.py` | Async process lifecycle, PTY, live events, pause/resume/stop | argv → XML, logs, stats, status |
| `backend/app/services/nmap_xml.py` | XML → normalized host/port/script model; merge documents | XML → dict |
| `backend/app/services/scan_store.py` | SQLite persistence, detail assembly, comparison | Parsed results ↔ database records |
| `backend/app/services/export.py` | JSON and Markdown report rendering | Detail dict → downloadable text |
| `backend/app/services/nse_parser.py` | NSE Lua metadata parsing | `.nse` source → metadata and typed args |
| `backend/app/services/nse_catalog.py` | Script discovery, indexing, search, expression filtering | Directories → searchable catalog |
| `backend/app/services/nse_runner.py` | Custom script save/validate/probe helpers | Content → validation result or probe output |
| `backend/app/services/system_info.py` | Fresh Nmap lookup, platform, elevation, paths, capabilities | System probe → `/system/info` |
| `backend/app/api/*.py` | HTTP/WebSocket routes | Requests → service calls |
| `backend/app/config.py` | Constants, limits, path resolution, Nmap/pkexec discovery | Environment → runtime config |
| `backend/app/runtime_paths.py` | Cross-platform writable data dirs and Nmap discovery | OS env → paths |

### 3.2 End-to-end data flow

The required canonical path, including the two-stage branch:

```text
┌───────────────────────────────┐
│ 1. User Input                 │
│ target, profile, flags, NSE,  │
│ rules, timing, edited command │
└───────────────┬───────────────┘
                │
                ▼
┌───────────────────────────────┐
│ 2. Command Builder            │
│ ScanConfig validation         │
│ argv allowlists, ports, NSE   │
│ stage 1 + stage 2 templates   │
└───────────────┬───────────────┘
                │  argv (no shell)
                ▼
┌───────────────────────────────┐
│ 3. Nmap Subprocess            │
│ asyncio + PTY / pipes         │
│ optional pkexec supervisor    │
│ XML on stdout, stats on PTY   │
└───────────────┬───────────────┘
                │  nmaprun XML per stage
                ▼
┌───────────────────────────────┐
│ 4. Parser                     │
│ hosts, addresses, ports,      │
│ services, OS, uptime, NSE     │
│ nested elem/table elements    │
└───────────────┬───────────────┘
                │  normalized records
                ▼
┌───────────────────────────────┐
│ 5. Store and Stream           │
│ SQLite merge (stage-aware)    │
│ WebSocket events + snapshots  │
│ replay buffer (2,000 events)  │
└───────────────┬───────────────┘
                │
                ▼
┌───────────────────────────────┐
│ 6. GUI Rendering and Export   │
│ Output, Ports, NSE, Host tabs │
│ JSON / Markdown / XML         │
└───────────────────────────────┘
```

Two-stage mode inserts planning between parsing and the final render:

```text
Stage 1 XML → hosts with open ports
            → per-host TCP/UDP port lists
            → matching conditional rules
            → per-host Stage 2 argv
            → Stage 2 XML (one run per host)
            → merged results and summary
```

### 3.3 Scan lifecycle

**Single stage**

1. `POST /api/scans` validates the config, checks that Nmap is available, creates the scan row, and starts the manager task.
2. The command is built, privilege requirements are checked, and the process is launched.
3. XML and stderr are streamed and persisted; progress events are published.
4. On exit, a non-zero code fails the scan with the trace preserved. Empty XML is an explicit failure.
5. Parsed results are saved, the scan is marked completed, and a `result` event plus a `status` event are published.

**Two stages**

1. Stage 1 runs `-sS` when elevated, otherwise `-sT`, with `-Pn`, either `-p-` or a UDP/TCP discovery spec, `--min-rate 2000`, `--open`, and XML to stdout.
2. Stage 1 results are parsed and saved. If no host has open ports, the scan completes with a clear message and no Stage 2 runs.
3. For each host with open ports, the manager builds a `T:<tcp>` / `U:<udp>` port spec, resolves explicit plus rule-triggered scripts, and builds a Stage 2 command.
4. Stage 2 forces `-Pn`, `-sV --version-intensity 7`, and `-sC`, then applies the exact port spec and per-host script union. UDP is added when the port spec contains `U:`.
5. Stage 2 results are saved and merged after each host. A failure for one host is counted and logged without aborting the remaining hosts.
6. The final status is `completed` when at least one host plan did not fail; otherwise `failed`. The summary records `stage2_failures` and the full plan list.

### 3.4 Command construction

`command_builder.py` is deliberately deterministic and allowlist-driven.

- **Targets:** `target_tokens()` splits whitespace. Validation rejects tokens starting with `-`, oversized lists, and too many targets. It accepts IPs, CIDR, ranges, hostnames, and wildcard forms.
- **Techniques and discovery:** only values from `SCAN_TECHNIQUES` and `HOST_DISCOVERY` are accepted; `-PS`/`-PA`/`-PU` may carry port lists.
- **Ports:** `default` means no explicit port flag (Nmap's top 1000), `all` → `-p-`, `top` → `--top-ports N`, `custom` → `-p <spec>`.
- **Detection:** `-sV` with intensity or `--version-light`/`--version-all`, `-sC` for default scripts, `-O` with optional `--osscan-guess`.
- **Performance:** `-T0..5`, optional min/max rate, retries, host timeout, and scan delay.
- **Evasion:** `-f`, `--mtu` (8/16/24/32 only), decoys, source port, data length, MAC spoofing, packet trace.
- **Scripts:** explicit script IDs, absolute paths for `custom:<stem>`, `--script-args` with escaped values, and optional `--script-trace`.
- **Output:** every command ends with `-oX - --stats-every 2s`; these are internal options and are rejected in user extra arguments.
- **Validation:** `extra_args` rejects output/redirect options (`-oN`, `-oG`, `-oA`, `-ox`, `-il`, `--resume`, `--stylesheet`, `--webxml`, `--datadir`, and similar) to protect the XML/stdout contract.

**Stage 1:** `[-sS|-sT] -Pn [-sU -p T:-,U:...] -p- --min-rate 2000 --open -oX - --stats-every 2s <targets>`.

**Stage 2:** `-Pn -sV --version-intensity 7 -sC -p <T:...[,U:...]>`, plus UDP technique when needed, timing/evasion options, scripts, and XML output.

### 3.5 Live events and process control

`EventHub` retains a replay buffer per scan (2,000 events) and fans events out to connected WebSockets. On connect, the client first receives a `snapshot` of status, stage, progress, counts, and error, then replayed events, then live traffic.

| Event | Meaning |
| --- | --- |
| `snapshot` | Initial state sent by the WebSocket route |
| `status` | running, paused, stopping, stopped, failed, completed |
| `stage` | Stage 1/2 start and completion, per-host Stage 2 context and plan |
| `command` | Canonical command for the current stage |
| `log` | Terminal lines with stage tag |
| `stats` | Parsed task progress/ETA/rate data |
| `progress` | Overall percentage updates |
| `plan` | Per-host Stage 2 plan (ports, scripts, auto-queued scripts) |
| `result` | Updated summary/counts after a stage or host |

Pause/resume/stop behavior:

- **Unprivileged POSIX:** `SIGSTOP`/`SIGCONT` to the process group; stop sends `SIGTERM`, then `SIGKILL` if needed.
- **Windows:** `NtSuspendProcess`/`NtResumeProcess` via `ctypes`; stop terminates the process.
- **Elevated Linux (`pkexec`):** control file commands are written atomically, consumed by the root-side supervisor, and applied to the child. A watcher kills Nmap if the desktop process dies, preventing orphaned privileged scans.

### 3.6 CLI round-trip

`parse_command_text()` tokenizes with `shlex`, optionally strips `sudo` and `nmap`, resets the base config, and maps recognized flags back into `ScanConfig` fields. Handled forms include:

- Techniques and discovery flags.
- `-p-`, `-p <spec>`, `--top-ports`.
- `-sV`, `-sC`, `-O`, `--osscan-guess`, version intensity/light/all.
- `-T`, rate/retry/timeout/delay options.
- Fragmentation, MTU, decoys, source port, data length, MAC spoofing, packet trace.
- Scripts, script arguments, script trace, and extra arguments.

Unknown tokens are retained as extra arguments subject to validation. Malformed quoting raises a user-facing error. The applied command is never executed as shell text: it is parsed, validated, and rebuilt into an argument vector.

### 3.7 Persistence, comparison, and export

- **Scan detail** combines the scan row, config, summary, hosts, ports, scripts, and stage plans.
- **Comparison** accepts `base_id` and `compare_id`, builds host and port maps, and reports added/removed/changed hosts, added/removed ports, and service changes. It refuses comparisons involving missing scans.
- **Exports:**
  - JSON: normalized detail with config, summary, counts, hosts, ports, and scripts.
  - Markdown: metadata table, host sections, port/service details, OS matches, and NSE findings.
  - XML: raw Stage 1 or Stage 2 XML, or merged XML for two-stage scans.
- **Raw view:** `GET /api/scans/{id}/raw` returns XML and logs together with the resolved stage.
- **Workspaces:** create, rename, describe, delete (except `default`), and list scans with limit/offset validation.

### 3.8 NSE subsystem

1. **Discovery:** `NMAPFORGE_SCRIPT_DIRS`, paths derived from the Nmap install location, standard installation paths, and the per-user custom directory. Only directories containing `.nse` files are indexed.
2. **Parsing:** `nse_parser.py` extracts ID, filename, categories, author, license, description, usage, and `@args`. It infers string, number, boolean, and select types, defaults, choices, and secret-like names (`password`, `pwd`, `secret`, `hash`, `private-key`, `api-key`, `credential`).
3. **Search:** full-text matching plus a boolean expression grammar with `and`, `or`, `not`, parentheses, quoted terms, and glob patterns. Expressions are capped at 300 characters; results are capped at `NSE_SEARCH_LIMIT` (1,000).
4. **Custom scripts:** filename validation restricts names to `.nse` with letters, numbers, dots, dashes, and underscores. The request schema caps content at 600,000 characters; the separate `CUSTOM_SCRIPT_LIMIT` constant (512 KiB) is defined but not currently enforced. Validation writes a temporary file and runs `nmap --script-help`; probes run a local `-sT` scan against a user-supplied target and port list with a timeout.
5. **Rules:** built-in HTTP, SMB, SNMP, and SSH rules plus user-created rules. A rule has a protocol, trigger ports, script list, label, and enabled flag. During Stage 2, the union of explicit scripts and matching rules is compiled per host. Custom scripts use the `custom:<stem>` prefix.

### 3.9 UI workflows

- **Configure:** choose a profile or open the options drawer; every change updates the command preview.
- **Round-trip:** edit the command, apply, and the controls are rebuilt; reset restores the generated command.
- **Scan:** start a single or two-stage scan; cancel, pause, or resume from the status bar.
- **Inspect:** switch between live output, sortable ports, grouped NSE findings, and host details; sidebars filter by host or service.
- **Persist:** reload historical scans, switch workspaces, compare two scans, delete scans.
- **NSE:** search the catalog, select categories, edit typed arguments, create/edit/validate/probe custom scripts, and add them to the scan or a rule.
- **Export:** download JSON, Markdown, or stage-aware XML.

---

## 4. Cross-Platform Build and Release Engineering

### 4.1 Artifact matrix

| Artifact | Produced by | Actual name |
| --- | --- | --- |
| Windows onedir bundle | `pyinstaller nmapforge.spec` | `dist\NmapForge\NmapForge.exe` |
| Windows installer | Inno Setup | `dist\NmapForge-Setup.exe` |
| Linux onedir bundle | `build_linux.sh` / PyInstaller | `dist/NmapForge/NmapForge` |
| Linux tarball | `build_linux.sh` | `dist/NmapForge-<version>-linux-<arch>.tar.gz` |
| Linux AppImage | `build_linux.sh` | `dist/NmapForge-<version>-<arch>.AppImage` |

`<version>` defaults to `1.0.0`; `<arch>` is `x86_64` on the release runner. The Windows installer name is **not** versioned or architecture-suffixed in the current Inno script (`OutputBaseFilename=NmapForge-Setup`).

### 4.2 PyInstaller bundle

`nmapforge.spec` defines an **onedir, windowed** build:

- Entry point: `desktop.py`; `pathex` includes `backend/`.
- Bundled data: `frontend/dist`, `assets/`, and an optional `bin/` portable Nmap tree.
- Hidden imports: all `app` submodules, Uvicorn protocols (`uvloop` on non-Windows, `httptools`, `websockets`), and pywebview backends.
- Linux: GTK/GDK/GLib/Gio/WebKit2 imports plus WebKit2/Soup typelibs, trying the 4.1/Soup 3.0 pair before 4.0/Soup 2.4. The GI hook is restricted to Adwaita/hicolor icons and a small theme set to avoid multi-hundred-megabyte bundles.
- Windows: EdgeChromium/WinForms/MSHTML backends plus pythonnet.
- macOS: Cocoa backend imports are present.
- `console=False`, `upx=False`, no archive, excludes tkinter, pytest, Qt bindings, CEF, numpy, and yt-dlp.
- The build fails early if `frontend/dist/index.html` is missing.

### 4.3 Linux build pipeline

`build_linux.sh` performs:

1. Frontend production build (`npm run build`).
2. A `--system-site-packages` virtualenv (default `.build-venv`) so PyInstaller can see distro `gi`; installs `backend/requirements-build.txt`.
3. `pyinstaller --noconfirm --clean nmapforge.spec`.
4. Tarball creation from `dist/NmapForge`.
5. AppDir construction with an `AppRun` launcher, desktop entry, and icon.
6. `appimagetool` download (two URL fallbacks) or `APPIMAGETOOL` override, then AppImage packaging with `ARCH` and `APPIMAGE_EXTRACT_AND_RUN=1`.

Environment controls: `NMAPFORGE_VERSION`, `NO_APPIMAGE=1`, `APPIMAGETOOL`, `NMAPFORGE_BUILD_VENV`.

**Important:** the AppImage packages the PyInstaller bundle and desktop metadata. It does **not** bundle the host's full GTK/WebKit stack. Targets need GTK 3, WebKit2 GTK, and a glibc compatible with the Ubuntu 22.04 build environment. FUSE 2 is needed unless `--appimage-extract-and-run` is used.

### 4.4 Windows installer

`installer_windows.iss` uses Inno Setup 6:

- `OutputBaseFilename=NmapForge-Setup`.
- `ArchitecturesAllowed=x64compatible` and `ArchitecturesInstallIn64BitMode=x64compatible`.
- `PrivilegesRequired=admin` for installation.
- Start Menu shortcut always; Desktop shortcut optional (`desktopicon`, unchecked by default).
- Post-install launch option.
- Version comes from `/DMyAppVersion=...`, defaulting to `1.0.0`.
- The script refuses to compile if `dist\NmapForge\NmapForge.exe` is missing (explicit check in the `[Code]` section).

CI builds on `windows-latest` with Python 3.12, Node 20, `npm ci`, PyInstaller, and the Inno compiler installed via Chocolatey.

### 4.5 GitHub Actions release workflow

`release.yml` triggers on:

- Pushes of tags matching `v*`.
- Manual `workflow_dispatch`.

Jobs:

1. **Windows installer:** build frontend, install build requirements, PyInstaller, smoke-test the frozen bundle with `--server-only` against `/api/health` and `/api/system/info` (`frozen=true`), compile Inno Setup, upload `dist/NmapForge-Setup.exe`.
2. **Linux AppImage:** build frontend, install GTK/WebKit/build packages, run `build_linux.sh` with the resolved version, smoke-test the frozen bundle the same way, upload `NmapForge-*.AppImage` and `NmapForge-*-linux-*.tar.gz`.
3. **Release:** only for `v*` tags, after both builds, downloads all artifacts and publishes them with `softprops/action-gh-release@v2` and generated release notes.

Version resolution strips a leading `v`; manual runs fall back to `1.0.0`. The workflow does **not** run pytest or the standalone `npm run typecheck` script (the frontend build does invoke `tsc -b`), does not sign binaries, does not generate checksums, and has no macOS job.

### 4.6 Build/release caveats

- PyInstaller cannot cross-compile; Windows and Linux artifacts must be built on their respective OSes.
- The backend `VERSION` constant remains `1.0.0` regardless of tag; only the installer and Linux artifact names receive the tag version. A release tag such as `v1.2.0` would therefore label artifacts 1.2.0 while `/api/system/info` still reports 1.0.0 unless the constant is updated.
- Python dependencies use version ranges, not hashes, so builds are not bit-for-bit reproducible. `package-lock.json` pins the frontend tree.
- No release has been published from this repository yet; the workflow has not been validated by an actual tag in this environment.
- Windows artifacts are unsigned; SmartScreen warnings are expected. Linux artifacts are unsigned and have no published checksums.

---

## 5. Security, Error Handling, and Edge Cases

### 5.1 Trust model

NmapForge is a **single-user local tool**. The backend binds to `127.0.0.1`, has no authentication or authorization layer, and assumes the local user is trusted. The security boundary that matters is the boundary between the UI's structured inputs and the Nmap argument vector, plus the boundary between the unprivileged UI and any elevated Nmap process.

### 5.2 Input validation and limits

| Control | Limit / rule | Enforced in |
| --- | --- | --- |
| Targets | Reject leading `-`; max 65,536 tokens; max 65,536 characters | `schemas_helpers.validate_target` |
| Target file | Max 4,096 entries in the UI | `ScanToolbar` |
| Port specs | Digits and `T/U/S/:,.-` only | `validate_port_spec` |
| Scan techniques | Must be in the supported allowlist | `schemas.ScanConfig` |
| Host discovery | Allowlist plus validated `-PS/-PA/-PU` port syntax | `schemas.ScanConfig` |
| Timing | 0–5 | `ScanConfig` |
| Rates | 1–1,000,000 | `ScanConfig` |
| Retries | 0–100 | `ScanConfig` |
| MTU | 8, 16, 24, or 32 | `ScanConfig` |
| Time values | `500ms`, `30s`, `5m`, `1h` form | `ScanConfig` |
| Extra args | Output/redirect and dangerous options rejected | `schemas_helpers` |
| XML output | 512 MiB per stage | `MAX_OUTPUT_BYTES` |
| Terminal buffer | 5,000 lines | `MAX_TERMINAL_LINES` |
| Event replay | 2,000 events | `SCAN_EVENT_HISTORY` |
| NSE search | 1,000 results; expression ≤ 300 chars | `NSE_SEARCH_LIMIT`, parser |
| Custom NSE | Strict `.nse` filename; 600,000-character request cap; unused 512 KiB constant | `CustomScriptSave`, `safe_custom_filename`, `CUSTOM_SCRIPT_LIMIT` |

### 5.3 Command execution safety

- Nmap runs through `asyncio.create_subprocess_exec(*argv)`, not `shell=True`. Spaces, quotes, and shell metacharacters in validated values remain data, not syntax.
- The only shell use is the fixed `pkexec` supervisor script under `sh -c`; the script text is a constant and the Nmap arguments are passed positionally after it.
- Output redirection is controlled by NmapForge (`-oX -` to a captured stream/temp file), and user-supplied output flags are rejected.
- Custom script references are resolved to absolute paths only inside `CUSTOM_SCRIPTS_DIR`; names are validated against a strict regex.
- CLI round-trip parsing is best-effort and rebuilds the argv from validated fields; it does not execute the user's text directly.
- The SPA static handler resolves requested paths and rejects anything outside `frontend/dist`, preventing path traversal.

### 5.4 Privilege and elevation safety

- Privilege needs are computed before launch; without root or `pkexec`, the scan fails with instructions instead of a raw Nmap error.
- On Linux, `pkexec` prompts through PolicyKit; NmapForge does not store credentials.
- The elevated wrapper:
  - Lives in a fixed heredoc, not user text.
  - Uses a control file in the writable data directory.
  - Refuses to follow symlinks and uses atomic `mv` before reading commands.
  - Kills Nmap when the parent NmapForge process exits.
  - Caps the control action vocabulary to `pause`, `resume`, `stop`, and `kill`.
- Windows elevation relies on the OS: run the app as Administrator when raw scans are required. The installer's admin requirement is for installation, not for every run.
- Elevated scans inherit the user's Nmap environment; the app does not sanitize Nmap configuration files or `.nmap` data directories.

### 5.5 Missing dependencies and startup failures

- **Nmap missing:** `system_info.nmap_version()` performs a fresh `find_nmap()` on each call and returns install guidance for the current platform. The UI shows a dialog with `winget`, `apt`, and `brew` commands plus **Recheck**.
- **Nmap removed after startup:** the scanner re-resolves the binary before each stage and raises `nmap_missing_message()` if it disappears.
- **`pkexec` missing:** `can_elevate()` returns false; the privilege dialog explains how to install PolicyKit or use `-sT`.
- **Frontend not built:** FastAPI returns a JSON message explaining that `frontend/dist` is missing, and `nmapforge.spec` refuses to build without it.
- **pywebview/GTK missing:** `desktop.py` logs the import failure, suggests installing GTK packages or using `--server-only`, and exits cleanly.
- **Port 8765 busy:** the launcher binds an ephemeral port; server-only mode still reports on the chosen port via logs.

### 5.6 Error handling matrix

| Failure | Behavior |
| --- | --- |
| Invalid target/port/argument | Pydantic validation error returned before a scan row runs |
| Nmap exits non-zero | Scan fails; stderr and exit code are preserved in logs |
| Root-required Nmap error | Output is scanned for known privilege phrases; the user gets the actionable root message |
| Empty XML | Explicit "Nmap produced no XML output" failure |
| Malformed XML | `NmapXmlError` is caught; scan fails with the parse error |
| XML over 512 MiB | Process is killed and the scan fails with the size limit |
| Stage 2 host failure | Logged and counted; other hosts continue; final status reflects partial failure |
| No hosts with open ports | Stage 1 completes cleanly; Stage 2 is skipped with an explanation |
| WebSocket disconnect | Client reconnects and replays the retained event history |
| User stops a scan | Process group is terminated; status becomes `stopped` |
| App exits with active scans | `terminate_all_sync()` kills process groups and control supervisors |
| Unexpected server exception | Global handler returns a generic 500 payload with the exception string |

### 5.7 Data and filesystem safety

- Frozen builds never write into `Program Files` or the AppImage mount; SQLite, custom scripts, logs, and control files go to the per-user data directory.
- Source runs keep data under `backend/data/`, which is ignored by git.
- SQLite uses WAL and foreign keys; deleting a workspace cascades scans, hosts, ports, and scripts. The `default` workspace is protected from deletion.
- Uninstalling the app does not remove user scan history.
- Temporary XML and control files are deleted after each stage; shutdown also clears outstanding control files.
- Scan history and logs are **not encrypted at rest**. Anyone with access to the user's profile can read them.

### 5.8 API and network exposure

- Default bind: `127.0.0.1` only.
- CORS defaults allow the Vite dev origins and localhost backend origins; override with `NMAPFORGE_CORS_ORIGINS`.
- `backend/run.py` respects `NMAPFORGE_HOST`/`NMAPFORGE_PORT` and can be bound to a non-loopback address. If you do that, you expose an unauthenticated API that can launch Nmap scans. Add authentication, TLS, and a reverse proxy before any remote exposure.
- WebSocket routes are not independently authenticated; the same local-only assumption applies.
- No scan data is uploaded by the application.

### 5.9 Known security limitations

- No code signing, checksums, or supply-chain attestations for release artifacts.
- No authentication or CSRF protection; localhost binding is the only access control.
- No sandbox around custom NSE scripts beyond Nmap's own Lua environment; scripts run with the privileges of the Nmap process.
- The XML parser is the standard library parser. It is fed local Nmap output, not arbitrary untrusted XML, and output is size-capped, but it is not a hardened parser for hostile documents.
- Logs may contain target addresses, service banners, script output, and Nmap command lines.
- The app does not verify Nmap's binary integrity; it trusts the discovered executable on `PATH` or at the configured path.

---

## 6. Testing and Realistic Roadmap

### 6.1 Verification performed

On 12 December 2026, in this checkout:

| Check | Command | Result |
| --- | --- | --- |
| Backend tests | `cd backend && .venv/bin/python -m pytest -q` | **52 passed** (2 dependency deprecation warnings) |
| Frontend typecheck | `cd frontend && npm run typecheck` | Passed |
| Frontend production build | `cd frontend && npm run build` | Passed; Vite produced `dist/` (≈318 kB JS, ≈65 kB CSS before gzip) |

The backend suite ran on Linux with Nmap installed. It does not start real scans; scan starts are mocked and results are seeded by parsing sample XML, except for one custom-script validation path that invokes local Nmap. The Windows and Linux frozen smoke tests are defined in the release workflow but were **not** executed locally during this review.

### 6.2 Test suite map

| File | Coverage |
| --- | --- |
| `backend/tests/test_api.py` | Health/system info, missing-Nmap guidance, scan start, history, detail, exports, comparison, delete, command preview/parse, custom NSE save/list/validate/delete |
| `backend/tests/test_command_builder.py` | Flag compilation, target/port handling, privilege reasons, pkexec command shape, script args, custom scripts, CLI round-trip, quoting |
| `backend/tests/test_nmap_xml.py` | Sample parsing, addresses, ports, services, OS/uptime, nested NSE elements, malformed XML, merged documents |
| `backend/tests/test_nse_parser.py` | Categories, descriptions, authors, `@args` types, defaults/choices, secret detection, malformed metadata tolerance |
| `backend/tests/test_runtime_paths.py` | Resource paths, user data dirs, Nmap discovery order, install guidance, platform ordering |

The API tests use an isolated temporary SQLite database configured in `conftest.py`, so they do not touch user data.

### 6.3 Coverage gaps

- No automated end-to-end scan against a real target; the core process/PTY/WebSocket path is exercised manually.
- No frontend unit, component, or Playwright tests, despite Playwright output paths being ignored.
- The release workflow builds artifacts but does not run pytest or the standalone `npm run typecheck` script. The frontend build still fails on TypeScript errors because it runs `tsc -b`.
- No tests for pause/resume/stop, pkexec supervision, or Windows suspend/resume in CI.
- No load, fuzzing, or hostile-XML tests.
- No coverage measurement or threshold.
- No test of the Inno Setup installer or AppImage on a clean machine.
- The backend `VERSION` constant is not derived from the release tag, so version drift is untested.

### 6.4 Roadmap

The following items are **not implemented**; they are ordered by practical value.

**Immediate (release hygiene)**

1. Add a `LICENSE` file and align the README license badge.
2. Push a `v1.0.0` tag and verify the release workflow, asset names, and installation on clean Windows/Linux hosts.
3. Add SHA-256 checksums and, eventually, code signing for Windows and Linux artifacts.
4. Derive the backend version from a single source (tag or generated file) so `/api/system/info`, installers, and artifacts agree.
5. Add pytest and an explicit `npm run typecheck` job to CI before packaging.

**Near term (quality and operations)**

6. Add a containerized or local Nmap integration test that runs a real `-sT` scan against a controlled target and asserts parsed results and WebSocket events.
7. Add frontend component tests and a Playwright smoke flow for configure → scan → results.
8. Pin Python dependencies with hashes or a lock file; add dependency and container scanning.
9. Add HTML/PDF report export and richer diff exports (CSV/JSON) for scan comparisons.
10. Add a scan queue and scheduled scans with a clear concurrency model.

**Medium term (product depth)**

11. Optional authentication and TLS for users who deliberately bind the API beyond localhost.
12. macOS build and notarization, or explicitly document macOS as source-only.
13. Auto-update and signed update manifests.
14. Import/export of scan profiles and rule sets.
15. Accessibility and keyboard-navigation pass; high-contrast theme.
16. Topology visualization if it can be done without diluting the enumeration workflow.

**Long term (only with a clear use case)**

17. Multi-user server mode with per-user workspaces and audit logging.
18. Distributed scan workers.
19. Integrations with vulnerability databases or ticketing systems.

### 6.5 Release checklist

- [ ] `LICENSE` present; README badge and license section agree.
- [ ] Version bumped in `backend/app/config.py` and `backend/app/__init__.py`.
- [ ] `pytest -q` green.
- [ ] `npm run typecheck` and `npm run build` green.
- [ ] Tag `vX.Y.Z` pushed; Windows and Linux jobs green.
- [ ] `NmapForge-Setup.exe` installed on a clean Windows VM with Nmap present and absent.
- [ ] AppImage and tarball launched on a clean Ubuntu 22.04/24.04 environment with GTK/WebKit available.
- [ ] Installer and AppImage checksums published.
- [ ] README asset names and version examples match the published artifacts.
- [ ] SmartScreen/unsigned-artifact guidance reviewed.

---

## Appendix A — API Surface

All routes are prefixed with `/api`.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Liveness and version |
| `GET` | `/system/info` | Platform, Nmap, elevation, paths, capabilities |
| `POST` | `/command/preview` | Compile a `ScanConfig` into a command |
| `POST` | `/command/parse` | Parse an edited command into a `ScanConfig` |
| `GET` | `/command/options` | Techniques, discovery, categories, timing, defaults |
| `GET` | `/nse/scripts` | Search/filter indexed scripts |
| `GET` | `/nse/scripts/{id}` | Script metadata and source |
| `POST` | `/nse/refresh` | Re-index scripts |
| `GET` | `/nse/custom` | List custom scripts |
| `POST` | `/nse/custom` | Save a custom script |
| `DELETE` | `/nse/custom/{filename}` | Delete a custom script |
| `POST` | `/nse/custom/validate` | Validate metadata with `nmap --script-help` |
| `POST` | `/nse/custom/probe` | Local `-sT` probe |
| `GET` | `/scans` | List scans |
| `POST` | `/scans` | Start a scan |
| `GET` | `/scans/compare` | Compare two scans |
| `GET` | `/scans/{id}` | Scan detail |
| `POST` | `/scans/{id}/pause` | Pause |
| `POST` | `/scans/{id}/resume` | Resume |
| `POST` | `/scans/{id}/stop` | Stop |
| `DELETE` | `/scans/{id}` | Delete |
| `GET` | `/scans/{id}/logs` | Terminal/log trace |
| `GET` | `/scans/{id}/xml` | Raw XML, optional `stage` |
| `GET` | `/scans/{id}/raw` | XML and logs |
| `GET` | `/scans/{id}/export` | `json`, `markdown`, or `xml` |
| `WS` | `/ws/scans/{id}` | Snapshot and live scan events |
| `GET` | `/workspaces` | List workspaces |
| `POST` | `/workspaces` | Create workspace |
| `GET` | `/workspaces/{id}` | Read workspace |
| `PATCH` | `/workspaces/{id}` | Rename/describe |
| `DELETE` | `/workspaces/{id}` | Delete workspace |
| `GET` | `/workspaces/{id}/scans` | Workspace scan listing |

## Appendix B — Environment Variables

| Variable | Effect |
| --- | --- |
| `NMAPFORGE_DATA_DIR` | Override per-user data directory |
| `NMAPFORGE_DB` | Override SQLite path |
| `NMAPFORGE_LOG_DIR` | Override log directory |
| `NMAP_BIN` | Nmap executable path or command name |
| `NMAPFORGE_SCRIPT_DIRS` | Extra NSE directories, OS path separator |
| `NMAPFORGE_HOST` / `NMAPFORGE_PORT` | Bind address/port for `backend/run.py` |
| `NMAPFORGE_RELOAD` | Uvicorn reload for development |
| `NMAPFORGE_CORS_ORIGINS` | Allowed CORS origins |
| `PKEXEC_BIN` | Override `pkexec` discovery |

## Appendix C — Repository Metrics

- 93 tracked files in the initial repository commit.
- 24 backend application modules (~5,144 lines).
- 35 frontend TypeScript/TSX files (~10,643 lines).
- 5 backend test modules plus fixtures (~988 lines).
- Default application version: `1.0.0`.
- Default desktop port: `8765`; ephemeral fallback.
- SQLite tables: 6 (`workspaces`, `scans`, `hosts`, `ports`, `script_results`, `scan_events`).

---

**Document scope:** This report is a snapshot of the repository at version 1.0.0. It is not a security certification or a guarantee of fitness. Review the [README](README.md), the source, and the release workflow before deploying or redistributing NmapForge. Nmap is a trademark of Insecure.Com LLC; NmapForge is an independent project and is not affiliated with or endorsed by the Nmap Project.
