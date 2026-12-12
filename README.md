# NmapForge

A modern, Nmap-only enumeration studio for security engineers. NmapForge wraps the system `nmap` binary in a dark SOC-style desktop UI with a live command editor, a two-stage discovery → deep-enumeration pipeline, NSE exploration, port-triggered automation rules, and persistent workspace history.

![NmapForge workspace](docs/workspace.png)

## Highlights

- **Editable live command preview** — every control compiles to a canonical `nmap` command; edits to the command text are parsed back into the controls (no shell execution, arguments are validated).
- **Two-stage pipeline** — Stage 1 discovers open ports fast (`-p- --min-rate 2000`), Stage 2 runs `-sV --version-intensity 7 -sC` plus selected NSE scripts against the exact ports found on each host.
- **Live XML streaming** — Nmap runs behind a PTY so `--stats-every 2s` progress streams into a live trace while results accumulate from the XML output.
- **NSE explorer** — 600+ built-in scripts with categories, typed `@args` forms that compile to `--script-args`, a boolean category/script expression builder, and a custom `.nse` editor with validation and probe.
- **Conditional auto-enumeration** — default HTTP, SMB, SNMP, and SSH rules add scripts when matching ports are discovered; rules are fully editable.
- **Results that read like a report** — host/port matrix, per-service versions and CPEs, nested NSE output, OS matches, raw XML, logs, and JSON/Markdown/XML export.
- **Workspace history** — scans persist to SQLite, can be reloaded, compared against each other, and organized into workspaces.
- **Cross-platform desktop bundles** — a Windows installer and a portable Linux AppImage, with user data kept outside the application directory.

## Stack

| Layer | Technology |
| --- | --- |
| Backend | Python 3.10+, FastAPI, Uvicorn, SQLite (`sqlite3`), asyncio |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, Lucide icons |
| Desktop | pywebview (GTK/WebKit2 on Linux, WebView2 on Windows), PyInstaller onedir |
| Scanning | System `nmap` only (tested with Nmap 7.95) |

## Requirements

- **Nmap** installed and available on `PATH`, or placed in the application's `bin/` directory. NmapForge never ships a hidden Nmap copy by default.
- **Windows**: Windows 10/11 x64. The installer includes Python, pywebview, and the WebView2 loader. If WebView2 Runtime is missing, install it from Microsoft.
- **Linux**: x86_64 with GTK 3 and WebKit2 GTK. Most Ubuntu/Debian/Kali/Parrot desktops already have them; otherwise:

  ```bash
  sudo apt update
  sudo apt install libgtk-3-0 libwebkit2gtk-4.0-37   # Ubuntu 22.04
  # or: sudo apt install libgtk-3-0 libwebkit2gtk-4.1-0   # Ubuntu 24.04+
  ```

- Optional: run as Administrator/root for SYN scans, UDP, OS detection, and decoys. NmapForge detects privileges and can fall back to TCP connect scans when unprivileged.

## Install (end users)

### Windows

1. Install Nmap (one of):
   ```powershell
   winget install Insecure.Nmap
   ```
   or download the Windows installer from <https://nmap.org/download.html>.
2. Download `NmapForge-Setup.exe` from the project's Releases page.
3. Run the installer. It adds Start Menu and optional Desktop shortcuts.
4. Launch **NmapForge**. If Nmap is missing, the app shows a dialog with the install command and a **Recheck** button.

Runtime data is stored in `%APPDATA%\NmapForge`; logs are in `%APPDATA%\NmapForge\logs\desktop.log`. Uninstalling the app does not delete your scan history.

### Linux (AppImage)

1. Install Nmap:
   ```bash
   sudo apt install nmap
   ```
2. Download `NmapForge-<version>-x86_64.AppImage` from Releases.
3. Make it executable and run it:
   ```bash
   chmod +x NmapForge-*.AppImage
   ./NmapForge-*.AppImage
   ```
4. If your distribution does not have FUSE 2 installed, run:
   ```bash
   ./NmapForge-*.AppImage --appimage-extract-and-run
   ```

Runtime data is stored in `$XDG_DATA_HOME/nmapforge` (usually `~/.local/share/nmapforge`); logs are in `~/.local/share/nmapforge/logs/desktop.log`.

### Missing Nmap or elevation errors

NmapForge checks for a bundled `bin/nmap` (`bin/nmap.exe` on Windows) first, then `nmap` on `PATH`, then standard install locations. If nothing is found, scans are disabled and the UI shows:

- Windows: `winget install Insecure.Nmap`
- Debian/Ubuntu: `sudo apt install nmap`
- macOS: `brew install nmap`

If Nmap rejects a scan with `requires root privileges`, the UI explains that the option needs Administrator/root and offers to switch to a TCP connect scan (`-sT`).

## Quick start (development)

```bash
# Debian/Ubuntu/Parrot/Kali: GTK bindings used by the desktop window
sudo apt install python3-gi python3-gi-cairo gir1.2-gtk-3.0 gir1.2-webkit2-4.1

cd backend
# --system-site-packages exposes the distro's PyGObject instead of building it
python3 -m venv --system-site-packages .venv
.venv/bin/pip install -r requirements.txt
```

Start the API from `backend/`:

```bash
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
```

In a second terminal, install and start the frontend:

```bash
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Open <http://127.0.0.1:5173>. Vite proxies `/api` (including the scan WebSocket) to `127.0.0.1:8000`.

You can also use `backend/run.py`:

```bash
cd backend
NMAPFORGE_RELOAD=1 .venv/bin/python run.py
```

You can run the desktop shell from a source checkout with `python desktop.py` after building the frontend. In a source checkout, writable data stays under `backend/data`; the packaged app uses the per-user locations above.

## Production build (single server)

Build the frontend, then let FastAPI serve it:

```bash
cd frontend
npm ci
npm run build

cd ../backend
.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Open <http://127.0.0.1:8000>. If `frontend/dist` exists, FastAPI serves the SPA and `/assets`; otherwise it returns a JSON hint. API docs are always available at `/docs`.

## Desktop builds

### Linux bundle + AppImage

```bash
./build_linux.sh
```

The script:

1. Builds the React frontend.
2. Creates `.build-venv` with system GTK bindings and installs `backend/requirements-build.txt`.
3. Runs `pyinstaller nmapforge.spec` to produce the onedir bundle at `dist/NmapForge/`.
4. Creates `dist/NmapForge-<version>-linux-x86_64.tar.gz`.
5. Uses `appimagetool` to create `dist/NmapForge-<version>-x86_64.AppImage` with `AppRun` and `nmapforge.desktop`.

Useful environment variables:

| Variable | Purpose |
| --- | --- |
| `NMAPFORGE_BUILD_VENV` | Build virtualenv path (default `.build-venv`) |
| `APPIMAGETOOL` | Use an existing `appimagetool` AppImage |
| `NO_APPIMAGE=1` | Build only `dist/NmapForge` and the tarball |
| `NMAPFORGE_VERSION` | Version used in artifact names (default `1.0.0`) |

### Windows installer

On a Windows build machine with Python 3.10+ and Node.js 18+:

```powershell
cd frontend
npm ci
npm run build

cd ..
py -m venv .build-venv
.build-venv\Scripts\pip install -r backend\requirements-build.txt
.build-venv\Scripts\pyinstaller nmapforge.spec --noconfirm --clean
```

Then compile the Inno Setup script with [Inno Setup 6](https://jrsoftware.org/isinfo.php):

```powershell
iscc installer_windows.iss
```

Output: `dist/NmapForge-Setup.exe`, with Start Menu and optional Desktop shortcuts. The installer does not overwrite `%APPDATA%\NmapForge`, so scan history survives upgrades and uninstalls.

### Optional bundled Nmap

Place a portable Nmap distribution in `bin/` before running PyInstaller. The build includes the whole directory, and `find_nmap()` prefers:

- `bin/nmap.exe` / `bin/nmap`
- `nmap` on `PATH`
- an explicit `NMAP_BIN` override
- standard Windows/Linux/macOS install locations

Keep `bin/` out of source control unless you have verified the redistribution license for your Nmap build.

### Automated releases

`.github/workflows/release.yml` runs on `v*` tags (and manually via `workflow_dispatch`). It builds:

- Windows: onedir bundle + `NmapForge-Setup.exe`
- Ubuntu 22.04: onedir bundle + AppImage + portable tarball

Tagged builds publish the artifacts to a GitHub Release.

## Tests

```bash
cd backend
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m pytest tests -q

cd ../frontend
npm run typecheck
npm run build
```

The backend suite uses an isolated temporary SQLite database and custom-script directory; it does not touch your real scans.

## Configuration

Environment variables are read at startup:

| Variable | Default | Purpose |
| --- | --- | --- |
| `NMAPFORGE_DATA_DIR` | per-user data dir (packaged) or `backend/data` (source) | Runtime data (SQLite DB, custom scripts, logs) |
| `NMAPFORGE_DB` | `<data>/nmapforge.db` | SQLite database path |
| `NMAPFORGE_LOG_DIR` | `<data>/logs` | Desktop/server log directory |
| `NMAP_BIN` | auto-detected | Explicit path to the `nmap` binary |
| `NMAPFORGE_SCRIPT_DIRS` | system default | Extra NSE script directories (`os.pathsep`-separated) |
| `NMAPFORGE_CORS_ORIGINS` | localhost dev origins | Comma-separated allowed CORS origins |
| `NMAPFORGE_HOST` / `NMAPFORGE_PORT` | `127.0.0.1` / `8000` | Bind address used by `run.py` |
| `NMAPFORGE_RELOAD` | off | Set to `1` for Uvicorn auto-reload |
| `NMAPFORGE_LOG_LEVEL` | `info` | Uvicorn log level |

Default data locations:

| Platform | Directory |
| --- | --- |
| Windows | `%APPDATA%\NmapForge` |
| Linux | `$XDG_DATA_HOME/nmapforge` or `~/.local/share/nmapforge` |
| macOS | `~/Library/Application Support/NmapForge` |

Custom NSE scripts are stored in `<data>/custom-scripts` and exposed as `custom:<name>` IDs. Custom scripts must belong to the current user and contain a `portrule`, `hostrule`, `prerule`, or `postrule` — required for Nmap to load them.

## How scanning works

- **Single-stage** builds one command from the scan, host-discovery, port, service/OS, timing, performance, evasion, and script sections.
- **Two-stage** runs discovery first (TCP SYN when elevated, otherwise TCP connect; optional UDP discovery on rule ports), then one deep scan per discovered host with the exact open port list. XML documents are merged into a single, valid aggregate result.
- **Conditional rules** apply during Stage 2: if a host exposes a rule's ports, that rule's scripts are added to that host's command.
- **Pause/Stop** are enforced through process-group signals (`SIGSTOP`/`SIGCONT` and `SIGINT`/`SIGTERM`), with Windows fallbacks.
- Nmap is always launched via `asyncio.create_subprocess_exec` with an argument list — never a shell. The backend forces `-oX -` and `--stats-every 2s`; user-supplied extra args cannot override managed output flags.
- Every launch re-resolves `find_nmap()` and uses `CREATE_NO_WINDOW` on Windows, so no console flashes appear.
- Generated XML files use the system temporary directory and are removed after parsing.

## Project layout

```
backend/
  main.py           # ASGI compatibility entrypoint (main:app)
  app/
    api/            # FastAPI routers: system, command, nse, scans, workspaces
    services/       # command builder, scanner, XML parser, NSE catalog/runner, store, exports
    config.py       # runtime paths, data directories, Nmap/pkexec discovery
    constants.py    # Nmap vocabulary and default enumeration rules
    db.py           # SQLite schema and connection helpers
    runtime_paths.py# resource_path, get_user_data_dir, find_nmap, install guidance
    schemas.py      # Pydantic validation models
  tests/            # pytest suite (API, command builder, XML, NSE)
  data/             # source-checkout runtime DB and custom scripts (gitignored)
frontend/
  src/
    components/     # workspace panes, drawers, modal, command bar, notices, toasts
    hooks/          # scan WebSocket + app state hooks
    lib/            # API client, constants, formatting
    types.ts        # shared API types
desktop.py          # pywebview + embedded Uvicorn desktop launcher
nmapforge.spec      # cross-platform PyInstaller onedir definition
build_linux.sh      # React build → onedir bundle → AppImage
installer_windows.iss # Inno Setup installer for dist/NmapForge
assets/             # application icon (PNG + ICO)
scripts/            # icon generator and maintenance helpers
docs/               # screenshots
.github/workflows/  # tagged release builds
```

## API overview

All endpoints live under `/api`:

- `GET /api/health`, `GET /api/system/info`
- `GET /api/command/options`, `POST /api/command/preview`, `POST /api/command/parse`
- `GET /api/nse/scripts`, `GET /api/nse/scripts/{id}`, `POST /api/nse/refresh`
- `GET|POST|DELETE /api/nse/custom`, `POST /api/nse/custom/validate`, `POST /api/nse/custom/probe`
- `GET|POST /api/scans`, `GET|DELETE /api/scans/{id}`, `POST /api/scans/{id}/pause|resume|stop`
- `GET /api/scans/{id}/logs|raw|xml|export`, `GET /api/scans/compare`
- `WS /api/ws/scans/{id}` — snapshot + progress/state/log/notice events, with ping/pong keepalive
- `GET|POST /api/workspaces`, `GET|PATCH|DELETE /api/workspaces/{id}`

Interactive schema: <http://127.0.0.1:8000/docs>.

## Notes and limitations

- NmapForge intentionally supports **Nmap only**; it does not wrap other scanners.
- Without Administrator/root, SYN scans, UDP scans, OS detection, and raw-packet evasion require elevation. On Linux, pkexec can request it graphically; on Windows, restart the app as Administrator. If elevation is unavailable, use `-sT` where supported.
- The Linux AppImage bundles Python, FastAPI, the React build, the GTK/WebKit typelibs used by this build, and the optional `bin/` directory. It still expects a compatible system desktop GTK/WebKit stack and a system **Nmap** unless you supply a portable copy. It is not a container.
- Scans are stored locally in SQLite; there is no authentication layer. The desktop app and default server bind only to `127.0.0.1`; put the server behind your own access control before exposing it.
- Scan only systems you own or are explicitly authorized to test.
