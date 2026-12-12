# NmapForge

**A cross-platform, Nmap-only enumeration studio for security engineers, network administrators, and lab builders.**

NmapForge wraps the system `nmap` binary in a modern desktop UI with structured scan controls, a bidirectional command editor, a two-stage discovery and deep-enumeration pipeline, an NSE browser and custom-script workbench, conditional port-triggered automation, and persistent workspace history.

[![Release](https://img.shields.io/github/v/release/swaroopwayadande/NmapForge?display_name=release&sort=semver)](https://github.com/swaroopwayadande/NmapForge/releases)
[![Release workflow](https://github.com/swaroopwayadande/NmapForge/actions/workflows/release.yml/badge.svg)](https://github.com/swaroopwayadande/NmapForge/actions/workflows/release.yml)
[![Python](https://img.shields.io/badge/python-3.10%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![Platforms](https://img.shields.io/badge/platform-Windows%20%7C%20Linux-0f172a)](#installation-and-usage)
[![License](https://img.shields.io/badge/license-not%20specified-lightgrey)](#license)

![NmapForge workspace](docs/workspace.png)

---

## Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [Scan Profiles](#scan-profiles)
- [Prerequisites](#prerequisites)
- [Installation and Usage](#installation-and-usage)
  - [Option A — Prebuilt Releases](#option-a--prebuilt-releases-no-python-required)
  - [Option B — Run from Source](#option-b--run-from-source)
  - [Option C — Build Standalone Installers](#option-c--build-standalone-installers)
- [Quick Start](#quick-start)
- [Project Architecture](#project-architecture)
- [Screenshots](#screenshots)
- [Development and Testing](#development-and-testing)
- [API and WebSocket Interface](#api-and-websocket-interface)
- [Data Locations and Environment Variables](#data-locations-and-environment-variables)
- [Troubleshooting](#troubleshooting)
- [Limitations and Project Status](#limitations-and-project-status)
- [Legal Disclaimer](#legal-disclaimer)
- [License](#license)

---

## Overview

NmapForge is a local desktop application built around one rule: **Nmap does the scanning; NmapForge makes the scan structured, observable, and repeatable.**

Instead of assembling command-line flags by hand, you build a validated `ScanConfig` through the UI. Every change is compiled into a live, editable Nmap command. Editing that command and pressing **Apply** parses it back into the same structured controls. Scans run as child processes of the embedded FastAPI backend, their progress and output stream into the workspace, and parsed XML results are stored in SQLite for later review, comparison, and export.

The app is designed for local use on a trusted machine. It is not a hosted scanning service, does not require a database server, and does not send scan data anywhere.

For implementation details, module workflows, build engineering, and test coverage, see [PROJECT_REPORT.md](PROJECT_REPORT.md).

## Key Features

### Scan orchestration

- **Six scan profiles** — Quick Sweep, Two-Stage Deep Enum, Full Port + NSE Discovery, SMB / AD Enum, Web Enum, and UDP Top 100 — plus a fully custom configuration.
- **Single-stage and two-stage modes** — Stage 1 discovers live hosts and open ports quickly; Stage 2 re-enumerates each responding host with version detection, default NSE, and selected scripts against only the ports that were found.
- **Structured scan controls** — scan techniques (`-sS`, `-sT`, `-sU`, `-sA`, `-sN`, `-sF`, `-sX`, `-sO`), host discovery, port modes, service/version detection, OS detection, timing, rates, retries, timeouts, evasion options, and extra Nmap arguments.
- **Bidirectional command editor** — the generated command is always visible and copyable; edits are parsed back into the controls with validation. NmapForge never executes the typed command through a shell.
- **Target lists** — enter IP addresses, CIDR ranges, and hostnames directly, or import a `.txt`, `.list`, or `.csv` target file (up to 4,096 entries in the UI).
- **Live progress** — Nmap runs behind a pseudo-terminal on Linux/macOS so `--stats-every 2s` `<taskprogress>` XML and stderr statistics stream while the scan is running.
- **Pause, resume, and stop** — process-group signals on Linux/macOS, `NtSuspendProcess`/`NtResumeProcess` on Windows, and a root-side control supervisor for `pkexec`-elevated Linux scans.
- **Missing-Nmap and privilege handling** — actionable GUI dialogs instead of raw `FileNotFoundError` or opaque exit codes.

### Results and reporting

- **Live Nmap output** — searchable, auto-scrolling terminal with stage markers, `--script-trace` support, and reconnect/resume behavior.
- **Ports / Hosts table** — sortable by host, port, protocol, state, service, version, and CPE; filter by host or service from the sidebar.
- **Host details** — IPv4/IPv6, MAC address and vendor, hostnames, latency, OS matches with confidence, uptime, and traceroute lines when `--traceroute` is enabled.
- **NSE findings view** — host scripts and port scripts grouped by host, port, service, and script ID, with nested `elem`/`table` output preserved from Nmap XML.
- **Raw evidence** — raw Nmap logs plus the original XML for each stage are retained and downloadable.
- **Exports** — JSON, Markdown report, and raw Nmap XML. XML exports can target Stage 1 or Stage 2; JSON and Markdown render the merged scan detail.
- **History and workspaces** — scans persist to SQLite, can be reloaded from history, grouped into workspaces, and compared.
- **Scan comparison** — diff two scans to see added/removed hosts, added/removed ports, and changed service state, product, or version.

### NSE workbench

- **Indexed NSE library** — NmapForge discovers scripts from the Nmap installation, `NMAPFORGE_SCRIPT_DIRS`, and the per-user custom-script directory.
- **Search and filtering** — full-text search across script IDs, descriptions, categories, and argument names; category filters; boolean expressions with `and`, `or`, `not`, parentheses, and glob terms.
- **Typed script arguments** — the NSE metadata parser infers string, number, boolean, and select arguments from `@args` comments, including defaults and password-like secret fields.
- **Custom `.nse` editor** — create and edit user scripts; validate metadata and loading with `nmap --script-help`; and run a local `-sT` probe against a target and port list before adding the script to a scan.
- **Conditional enumeration rules** — built-in HTTP, SMB, SNMP, and SSH rules add scripts when matching ports are found during a two-stage scan. Rules are createable, editable, duplicable, enable/disable-able, and fully configurable.

### Cross-platform desktop

- **Windows installer** — Inno Setup installer generated from the PyInstaller onedir bundle; no Python installation required for end users.
- **Linux AppImage and tarball** — portable AppImage plus a plain onedir tarball; no Python installation required for end users.
- **Per-user data** — packaged builds store scans, custom scripts, and logs outside the application directory under the OS-standard user data location.
- **External Nmap** — Nmap remains a separate prerequisite. A portable Nmap tree can optionally be placed in a `bin/` directory next to the executable and will be preferred over `PATH`.

## Scan Profiles

| Profile | Mode | Technique | Ports | Detection | NSE | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| **Quick Sweep** | Single | `-sT` | Top 100 | None | None | `-Pn`, `-T4`; fastest surface check |
| **Two-Stage Deep Enum** | Two-stage | `-sT` (Stage 1 uses `-sS` when elevated) | All TCP | `-sV` intensity 7 | `-sC` + rules | Stage 2 targets only open ports, per host |
| **Full Port + NSE Discovery** | Single | `-sT` | All TCP | `-sV` intensity 7 | `-sC` | Full single-pass enumeration; rules are available for two-stage use |
| **SMB / AD Enum** | Single | `-sT` | `53,88,139,389,445,464,636,3268,3269,3389` | `-sV` | SMB/LDAP scripts | `smb-enum-shares`, `smb-enum-users`, `smb-security-mode`, `smb-os-discovery`, `ldap-rootdse` |
| **Web Enum** | Single | `-sT` | `80,443,8000,8008,8080,8081,8443,8888` | `-sV` | HTTP/TLS scripts | `http-enum`, `http-headers`, `http-title`, `http-methods`, `ssl-enum-ciphers` |
| **UDP Top 100** | Single | `-sU` | Top 100 | `-sV` | None | Requires root/Administrator or graphical `pkexec` elevation |
| **Custom Configuration** | Either | Any supported selection | Any | Configurable | Configurable | Uses the flags, scripts, and rules currently open in the options drawer |

Conditional auto-enumeration rules only expand during **Two-stage** Stage 2. Single-stage scans use the explicit NSE selection in the scan configuration.

## Prerequisites

### Nmap

NmapForge drives an external Nmap installation. Install Nmap before launching the app, or place a portable Nmap distribution in a `bin/` directory alongside the app bundle.

| Platform | Recommended install |
| --- | --- |
| Windows | `winget install Insecure.Nmap` or the installer from <https://nmap.org/download.html> |
| Debian / Ubuntu | `sudo apt update && sudo apt install nmap` |
| Fedora | `sudo dnf install nmap` |
| macOS | `brew install nmap` |
| Arch | `sudo pacman -S nmap` |

If Nmap cannot be found, NmapForge shows a dialog with the commands above and a **Recheck** button. Restarting the app is not required after a PATH change in most cases; click **Recheck** to re-run discovery.

### Privileges

The following options require raw-socket access, which means Administrator on Windows or root on Linux/macOS:

- Scan techniques: `-sS`, `-sU`, `-sA`, `-sN`, `-sF`, `-sX`, `-sO`
- OS detection: `-O` (and `--osscan-guess`)
- Decoys (`-D`), packet fragmentation (`-f`, `--mtu`), source-port spoofing (`--source-port`), MAC spoofing (`--spoof-mac`)
- Raw host discovery: `-PS`, `-PA`, `-PU`, `-PE`
- `--traceroute`
- UDP discovery in two-stage Stage 1

NmapForge detects whether it is elevated and warns before a scan that needs privileges. On Linux, if `pkexec` is available, it can request administrator approval for compatible scans and keeps pause/resume/stop working through a small root-side control wrapper. Without elevation, use `-sT` (TCP connect), which does not need raw sockets.

> The Windows installer requests administrator rights to install into `Program Files`. The installed application can be launched normally; use **Run as administrator** only when you need privileged Nmap options.

### Desktop runtime libraries

- **Windows 10/11 x64** — WebView2 Runtime. It is present on current Windows releases and can be installed from Microsoft if missing.
- **Linux** — GTK 3 and WebKit2 GTK (4.0 on Ubuntu 22.04; newer distributions may provide 4.1). The AppImage relocates the PyInstaller bundle but does not bundle GTK/WebKit, so these libraries must be present on the host. A compatible glibc is also required. The tarball avoids FUSE but has the same GTK/WebKit requirement.
- **macOS** — the source runtime has macOS path handling, but the release workflow only produces Windows and Linux artifacts.

## Installation and Usage

### Option A — Prebuilt Releases (No Python Required)

Download artifacts from the repository's [Releases page](https://github.com/swaroopwayadande/NmapForge/releases). If the page is empty, no release has been published yet; use Option B or Option C. The release workflow publishes these asset names:

| Platform | Asset | Notes |
| --- | --- | --- |
| Windows x64 | `NmapForge-Setup.exe` | Inno Setup installer, 64-bit |
| Linux x86_64 | `NmapForge-<version>-x86_64.AppImage` | Example: `NmapForge-1.0.0-x86_64.AppImage` |
| Linux x86_64 | `NmapForge-<version>-linux-x86_64.tar.gz` | Plain onedir bundle fallback |

#### Windows

1. Install Nmap:

   ```powershell
   winget install Insecure.Nmap
   ```

2. Download `NmapForge-Setup.exe` from Releases.
3. Run the installer. It installs to `Program Files\NmapForge`, creates Start Menu and optional Desktop shortcuts, and requires administrator rights for installation.
4. Launch **NmapForge** from the Start Menu.
5. If Nmap is missing, use the install commands in the app dialog, install Nmap, and click **Recheck**.

The generated installer is not code-signed, so Windows SmartScreen may show a warning. Choose **More info → Run anyway** only if you trust the downloaded artifact.

#### Linux

1. Install Nmap:

   ```bash
   sudo apt update && sudo apt install nmap
   ```

2. Download the versioned AppImage from Releases.
3. Make it executable and launch it:

   ```bash
   chmod +x NmapForge-<version>-x86_64.AppImage
   ./NmapForge-<version>-x86_64.AppImage
   ```

4. If FUSE 2 is unavailable:

   ```bash
   ./NmapForge-<version>-x86_64.AppImage --appimage-extract-and-run
   ```

5. If the AppImage does not start on your distribution, extract and run the tarball:

   ```bash
   tar -xzf NmapForge-<version>-linux-x86_64.tar.gz
   ./NmapForge/NmapForge
   ```

Release AppImages are built on Ubuntu 22.04. If the AppImage does not start, try the tarball to rule out FUSE, or build from source against your distribution's GTK/WebKit stack.

### Option B — Run from Source

Source runs use Python 3.10+ and Node.js 20+ (CI builds with Python 3.10 on Ubuntu 22.04 and Python 3.12 on Windows).

#### 1. Clone and create a virtual environment

```bash
git clone https://github.com/swaroopwayadande/NmapForge.git
cd NmapForge
```

Create the environment for your platform:

```bash
# Linux — required so pywebview can import the distribution's GTK bindings
python3 -m venv --system-site-packages .venv

# macOS
python3 -m venv .venv

# Windows (PowerShell)
py -3.12 -m venv .venv
```

Then activate it and install the backend dependencies:

```bash
source .venv/bin/activate          # Windows: .venv\Scripts\activate
python -m pip install --upgrade pip
pip install -r backend/requirements.txt
```

On Linux, install the GTK/WebKit bindings before running the desktop window:

```bash
# Ubuntu 24.04 / newer
sudo apt install python3-gi python3-gi-cairo gir1.2-gtk-3.0 gir1.2-webkit2-4.1

# Ubuntu 22.04
sudo apt install python3-gi python3-gi-cairo gir1.2-gtk-3.0 gir1.2-webkit2-4.0
```

#### 2. Build the frontend

```bash
cd frontend
npm ci
npm run build
cd ..
```

#### 3. Launch the desktop app

```bash
python desktop.py
```

The launcher starts the embedded backend on `127.0.0.1:8765` (or an ephemeral port if 8765 is busy) and opens the native pywebview window.

#### Development mode (browser UI)

Run the API and Vite dev server in separate terminals:

```bash
# Terminal 1
cd backend
python run.py                     # http://127.0.0.1:8000

# Terminal 2
cd frontend
npm run dev                       # http://localhost:5173, proxied to :8000
```

The Vite dev server proxies `/api` and WebSocket traffic to `http://127.0.0.1:8000`.

### Option C — Build Standalone Installers

Build outputs are produced locally; PyInstaller cannot cross-compile, so build Windows on Windows and Linux on Linux.

#### Linux: onedir bundle, tarball, and AppImage

Install the build dependencies:

```bash
sudo apt update
sudo apt install -y \
  python3-venv python3-dev python3-gi python3-gi-cairo \
  gir1.2-gtk-3.0 gir1.2-webkit2-4.0 libwebkit2gtk-4.0-37 \
  libglib2.0-bin shared-mime-info desktop-file-utils squashfs-tools
```

Then run the build script:

```bash
chmod +x build_linux.sh
./build_linux.sh
```

`build_linux.sh` performs the full pipeline:

1. Builds the React frontend with `npm run build`.
2. Creates a `--system-site-packages` virtualenv so PyInstaller can see the distro GTK bindings, then installs `backend/requirements-build.txt`.
3. Runs `pyinstaller --noconfirm --clean nmapforge.spec`.
4. Produces `dist/NmapForge/NmapForge` and `dist/NmapForge-<version>-linux-<arch>.tar.gz`.
5. Downloads `appimagetool` if needed and produces `dist/NmapForge-<version>-<arch>.AppImage`.

Useful environment variables:

```bash
NO_APPIMAGE=1 ./build_linux.sh            # bundle + tarball only
NMAPFORGE_VERSION=1.0.0 ./build_linux.sh  # override artifact version
APPIMAGETOOL=/path/to/appimagetool ./build_linux.sh
NMAPFORGE_BUILD_VENV=.build-venv ./build_linux.sh
```

#### Windows: PyInstaller bundle and Inno Setup installer

Prerequisites: Python 3.12 x64, Node.js 20+, and [Inno Setup 6](https://jrsoftware.org/isinfo.php).

```powershell
py -3.12 -m venv .venv
.venv\Scripts\activate
pip install -r backend\requirements-build.txt

cd frontend
npm ci
npm run build
cd ..

pyinstaller nmapforge.spec --noconfirm --clean
iscc /DMyAppVersion=1.0.0 installer_windows.iss
```

Outputs:

- `dist\NmapForge\NmapForge.exe` — unpacked onedir bundle
- `dist\NmapForge-Setup.exe` — Inno Setup installer

The installer script refuses to compile if `dist\NmapForge\NmapForge.exe` is missing. The version is passed with `/DMyAppVersion=<version>`; without it the script defaults to `1.0.0`.

#### GitHub Actions release

The workflow at `.github/workflows/release.yml` runs on any `v*` tag (and can be started manually):

```bash
git tag v1.0.0
git push origin v1.0.0
```

For a tag, the workflow:

- builds the frontend and PyInstaller bundle on Windows and Ubuntu 22.04;
- smoke-tests the frozen backend with `/api/health` and `/api/system/info`;
- compiles the Inno Setup installer;
- uploads `NmapForge-Setup.exe`, the AppImage, and the Linux tarball to a GitHub Release;
- passes the tag version (without the leading `v`) to Inno Setup and the AppImage artifact name.

`workflow_dispatch` builds and uploads the CI artifacts without creating a release. No tags have been pushed yet in this repository; the first release is created when you push one.

## Quick Start

1. Install Nmap (see [Prerequisites](#prerequisites)).
2. Launch NmapForge.
3. Enter a target such as `scanme.nmap.org`, `10.10.0.0/24`, or a host list.
4. Choose a profile, or open **Options / NSE → Scan Flags** for full control.
5. Watch the generated command update as you change options. Edit it directly and press **Apply** to round-trip the settings.
6. Press **Scan**. Use **Cancel**, or the status-bar pause/resume controls, as needed.
7. Inspect **Nmap Output**, **Ports / Hosts**, **NSE Scripts**, and **Host Details**.
8. Open **Scans & History** to reload, compare, or export completed scans.

## Project Architecture

```text
NmapForge/
├── README.md                      # User-facing setup, feature, and API guide
├── PROJECT_REPORT.md              # Technical project report (this document's companion)
├── desktop.py                     # pywebview + embedded Uvicorn desktop launcher
├── nmapforge.spec                 # PyInstaller onedir/windowed build definition
├── build_linux.sh                 # Frontend + PyInstaller + tarball + AppImage pipeline
├── installer_windows.iss          # Inno Setup installer script
├── assets/                        # Application icons
├── backend/
│   ├── run.py                     # Standalone Uvicorn development/API runner
│   ├── main.py                    # Compatibility ASGI entrypoint (app.main:app)
│   ├── requirements.txt           # Runtime dependencies
│   ├── requirements-dev.txt       # Runtime + pytest/httpx
│   ├── requirements-build.txt     # Runtime + PyInstaller
│   ├── app/
│   │   ├── main.py                # FastAPI app, lifespan, static frontend serving
│   │   ├── config.py              # Paths, limits, nmap/pkexec discovery, version
│   │   ├── runtime_paths.py       # Bundled resources, per-user data, find_nmap()
│   │   ├── db.py                  # SQLite schema (WAL) and connection helpers
│   │   ├── schemas.py             # Pydantic ScanConfig, rule, and API models
│   │   ├── schemas_helpers.py     # Target/port/argument validation
│   │   ├── constants.py           # Techniques, discovery flags, timing labels, default rules
│   │   ├── api/
│   │   │   ├── system.py          # /health, /system/info
│   │   │   ├── command.py         # /command/options, /command/preview, /command/parse
│   │   │   ├── scans.py           # Scan lifecycle, history, XML/raw/export, WebSocket
│   │   │   ├── nse.py             # NSE library, refresh, custom script operations
│   │   │   └── workspaces.py      # Workspace CRUD and workspace scan listing
│   │   └── services/
│   │       ├── command_builder.py # Nmap command construction, elevation, CLI round-trip
│   │       ├── scanner.py         # Async scan manager, PTY streaming, pause/resume/stop
│   │       ├── nmap_xml.py        # Nmap XML -> normalized host/port/script model
│   │       ├── scan_store.py      # SQLite persistence, detail views, compare
│   │       ├── export.py          # JSON, Markdown, and raw XML exports
│   │       ├── nse_parser.py      # Dependency-free NSE Lua metadata parser
│   │       ├── nse_catalog.py     # NSE discovery, search, boolean expressions
│   │       ├── nse_runner.py      # Custom NSE validation and local probes
│   │       └── system_info.py     # Nmap version, platform, data paths, capabilities
│   └── tests/                     # Pytest suite
├── frontend/
│   ├── src/App.tsx                # Active application shell and state orchestration
│   ├── src/api.ts                 # Typed REST and WebSocket client
│   ├── src/types.ts               # Shared frontend types
│   ├── src/components/            # Toolbar, command line, options drawer, results tabs, dialogs
│   ├── src/hooks/useScanSocket.ts # Reconnecting scan-event WebSocket
│   ├── src/lib/                   # Profiles, defaults, formatting, service families
│   └── vite.config.ts             # Vite dev proxy and production build
├── docs/                          # Screenshots and optional capture placeholders
├── scripts/generate_icon.py       # Icon generation helper
└── .github/workflows/release.yml  # Windows/Linux build, smoke tests, GitHub Release
```

At runtime the desktop process starts Uvicorn in a daemon thread and gives pywebview the GUI main loop. The React frontend calls the backend over localhost HTTP and a per-scan WebSocket. The backend validates a `ScanConfig`, builds an Nmap argument vector with `command_builder.py`, and hands it to `scanner.py`. `scanner.py` launches Nmap without a shell, streams stdout/stderr, persists progress, and parses XML through `nmap_xml.py`. `scan_store.py` writes normalized hosts, ports, and NSE results to SQLite; `export.py` renders reports. NSE metadata is indexed separately by `nse_catalog.py` and `nse_parser.py`.

## Screenshots

The current workspace screenshot is shown at the top of this README:

```markdown
![NmapForge workspace](docs/workspace.png)
```

Additional capture slots are reserved in `docs/screenshots/`. Add the files, then uncomment the matching image lines in this section:

```markdown
<!--
![Main Dashboard](docs/screenshots/dashboard.png)
![Scan Results](docs/screenshots/scan-results.png)
![NSE Explorer](docs/screenshots/nse-explorer.png)
![Scan History and Compare](docs/screenshots/history-compare.png)
-->
```

Suggested captures:

| File | What to show |
| --- | --- |
| `docs/screenshots/dashboard.png` | Target bar, profile selector, live command, workspace tabs |
| `docs/screenshots/scan-results.png` | Ports / Hosts table with service versions and host sidebar |
| `docs/screenshots/nse-explorer.png` | NSE search, category filters, argument editor, custom script modal |
| `docs/screenshots/history-compare.png` | Scan history and a two-scan comparison |

## Development and Testing

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
pytest -q
```

The suite covers API routes, command construction and round-tripping, XML parsing, NSE metadata parsing, and cross-platform runtime paths. It does not require a live Nmap for most tests; one custom-script validation test uses the local Nmap.

### Frontend

```bash
cd frontend
npm ci
npm run typecheck
npm run build
```

### Source-run data

A source checkout keeps runtime data in `backend/data/` (SQLite database, custom NSE scripts, and logs) so your local history is not mixed with packaged-app data. Packaged builds use the per-user locations below.

## API and WebSocket Interface

The backend exposes a FastAPI app and interactive OpenAPI docs at `/docs` when the server is running. Principal routes:

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Liveness and version |
| `GET` | `/api/system/info` | Platform, Nmap version, elevation, paths, capabilities |
| `GET` | `/api/command/options` | Supported techniques, discovery flags, timing, defaults |
| `POST` | `/api/command/preview` | Build the canonical command from a `ScanConfig` |
| `POST` | `/api/command/parse` | Parse an edited command back into a `ScanConfig` |
| `GET` | `/api/nse/scripts` | Search and filter indexed NSE scripts |
| `GET` | `/api/nse/scripts/{id}` | Script metadata, arguments, and source |
| `POST` | `/api/nse/refresh` | Re-index scripts from disk |
| `GET/POST` | `/api/nse/custom` | List and save custom `.nse` files |
| `DELETE` | `/api/nse/custom/{filename}` | Delete a custom `.nse` file |
| `POST` | `/api/nse/custom/validate` | Validate script metadata with `nmap --script-help` |
| `POST` | `/api/nse/custom/probe` | Run a local `-sT` probe with a custom script |
| `GET/POST` | `/api/scans` | List history / start a scan |
| `GET` | `/api/scans/{id}` | Full scan detail with hosts, ports, and scripts |
| `POST` | `/api/scans/{id}/pause` | Pause an active scan |
| `POST` | `/api/scans/{id}/resume` | Resume a paused scan |
| `POST` | `/api/scans/{id}/stop` | Stop an active scan |
| `DELETE` | `/api/scans/{id}` | Delete a completed scan |
| `GET` | `/api/scans/{id}/logs` | Raw terminal/log trace |
| `GET` | `/api/scans/{id}/xml` | Raw XML, optionally by `stage` |
| `GET` | `/api/scans/{id}/raw` | Raw XML and logs together |
| `GET` | `/api/scans/{id}/export` | `json`, `markdown`, or `xml` export |
| `GET` | `/api/scans/compare` | Compare two scans (`base_id`, `compare_id`) |
| `GET/POST` | `/api/workspaces` | List / create workspaces |
| `GET/PATCH/DELETE` | `/api/workspaces/{id}` | Read, update, or delete a workspace |
| `WS` | `/api/ws/scans/{id}` | Snapshot, status, log, stats, stage, result events |

## Data Locations and Environment Variables

### Packaged builds

| Platform | Data directory | Logs |
| --- | --- | --- |
| Windows | `%APPDATA%\NmapForge` | `%APPDATA%\NmapForge\logs\desktop.log` |
| Linux | `$XDG_DATA_HOME/nmapforge` (default `~/.local/share/nmapforge`) | `.../logs/desktop.log` |
| macOS | `~/Library/Application Support/NmapForge` | `.../logs/desktop.log` |

The data directory contains `nmapforge.db`, `custom-scripts/`, and `logs/`. Uninstalling the application does not delete scan history.

### Environment overrides

| Variable | Effect |
| --- | --- |
| `NMAPFORGE_DATA_DIR` | Override the per-user data directory |
| `NMAPFORGE_DB` | Override the SQLite database path |
| `NMAPFORGE_LOG_DIR` | Override the log directory |
| `NMAP_BIN` | Explicit Nmap executable path or command name |
| `NMAPFORGE_SCRIPT_DIRS` | Extra NSE directories, separated by the OS path separator |
| `NMAPFORGE_HOST` / `NMAPFORGE_PORT` | Backend bind address/port for `backend/run.py` |
| `NMAPFORGE_RELOAD` | Enable Uvicorn reload for development |
| `NMAPFORGE_CORS_ORIGINS` | Comma-separated allowed dev origins |
| `PKEXEC_BIN` | Override the `pkexec` executable search |

## Troubleshooting

### “Nmap is not installed”

- Install Nmap with the command for your platform, then click **Recheck**. System info performs a fresh executable lookup, so restarting is normally unnecessary.
- If Nmap is installed in a non-standard location, set `NMAP_BIN` or place the portable tree in `bin/` next to the app executable (`bin/nmap.exe` on Windows, `bin/nmap` on Linux/macOS).
- NmapForge checks the bundled `bin/` directory first, then `PATH`, then `NMAP_BIN`, then common install locations.

### “Administrator/root required”

- Restart NmapForge as Administrator (Windows) or with `sudo`/root (Linux/macOS), or
- switch the scan technique to `-sT` in the privilege dialog or scan flags.

On Linux, if `pkexec` is installed, NmapForge can request graphical elevation for supported scans. If elevation is unavailable, the scan is refused before Nmap starts, with an explanation in the UI.

### AppImage does not launch

- Run with `--appimage-extract-and-run` if FUSE 2 is missing.
- Try the Linux tarball; it avoids FUSE entirely.
- Ensure GTK 3 and WebKit2 GTK are installed for your distribution, and check that your glibc is compatible with Ubuntu 22.04 builds.
- Launch from a terminal to see library errors.

### Backend unreachable

- Check `desktop.log` in the data directory.
- Port `8765` may be in use; the desktop launcher falls back to an ephemeral port in both windowed and `--server-only` modes. Ensure 8765 is free (or read the chosen port from the log) when scripted health checks assume that port.
- In development, make sure `backend/run.py` is running on port 8000 and the Vite proxy is pointed at it.

### Scan fails immediately

- Inspect **Nmap Output** for the exact Nmap error.
- Confirm Nmap is available and the target is valid.
- Confirm the selected technique/options do not require privileges you have not granted.
- Nmap XML larger than 512 MiB is rejected by the scanner.

## Limitations and Project Status

NmapForge is a local desktop tool, not a multi-user scanning platform. Current constraints:

- Nmap must be installed separately; it is not bundled by default.
- The API binds to localhost and has no authentication layer. Do not expose it to an untrusted network without adding authentication, TLS, and a reverse proxy.
- Windows and Linux are the release targets. macOS is supported by runtime path logic but is not built by CI.
- Installers and AppImages are unsigned; Windows SmartScreen and Linux distribution policies may warn.
- There is no automatic updater, scheduled scanning, scan queue, or report scheduler.
- SQLite history is stored unencrypted in the per-user data directory.
- AppImage portability depends on the host GTK/WebKit/glibc stack; the tarball (which avoids FUSE) and a source build against the host libraries are the fallbacks.
- The repository does not yet contain a `LICENSE` file; see [License](#license).

## Legal Disclaimer

NmapForge is intended for authorized security testing, network inventory, and education only. Use it only against systems you own or have explicit written permission to test. Unauthorized port scanning, service enumeration, vulnerability probing, or exploitation can violate laws, contracts, and privacy policies. The authors and contributors are not responsible for misuse, damage, or legal consequences arising from use of this software. You are responsible for complying with all applicable laws and obtaining authorization before scanning.

## License

No `LICENSE` file is currently included in this repository. Until a license is added, the source is provided without an explicit license grant. If you intend to redistribute NmapForge or use it commercially, add an appropriate license (for example, MIT) and update the badge above.

---

**Built with** FastAPI, React, TypeScript, Vite, Tailwind CSS, pywebview, PyInstaller, Inno Setup, and Nmap. Nmap is a trademark of Insecure.Com LLC; NmapForge is an independent project and is not affiliated with or endorsed by the Nmap Project.
