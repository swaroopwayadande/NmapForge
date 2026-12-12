# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller onedir build for NmapForge.

Build from the repository root after ``npm run build``::

    pyinstaller nmapforge.spec --noconfirm --clean

The optional ``bin/`` directory may contain a portable Nmap distribution. It is
bundled next to the executable and preferred by ``runtime_paths.find_nmap()``.
"""

from pathlib import Path

from PyInstaller.utils.hooks import collect_all, collect_submodules

try:
    ROOT = Path(SPECPATH).resolve()  # type: ignore[name-defined]
except NameError:  # pragma: no cover - defensive for unusual invocations
    ROOT = Path.cwd().resolve()

IS_WINDOWS = __import__("sys").platform.startswith("win")
IS_LINUX = __import__("sys").platform.startswith("linux")
IS_MACOS = __import__("sys").platform == "darwin"

frontend_dist = ROOT / "frontend" / "dist"
if not (frontend_dist / "index.html").is_file():
    raise SystemExit(
        "frontend/dist is missing. Run `npm ci && npm run build` in frontend/ first."
    )

datas = [
    (str(frontend_dist), "frontend/dist"),
    (str(ROOT / "assets"), "assets"),
]
binaries = []
hiddenimports = []

# Optional portable Nmap tree. The app prefers this copy over PATH lookups.
bundled_nmap = ROOT / "bin"
if bundled_nmap.is_dir():
    datas.append((str(bundled_nmap), "bin"))

# Backend package and Uvicorn's optional protocol implementations.
hiddenimports += collect_submodules("app")
hiddenimports += collect_submodules("uvicorn")
if not IS_WINDOWS:
    hiddenimports += ["uvloop"]
hiddenimports += ["httptools", "websockets"]

# pywebview ships a PyInstaller hook and platform-specific backends.
webview_data, webview_binaries, webview_hidden = collect_all("webview")
datas += webview_data
binaries += webview_binaries
hiddenimports += webview_hidden

if IS_LINUX:
    hiddenimports += [
        "gi.repository.Gtk",
        "gi.repository.Gdk",
        "gi.repository.GdkPixbuf",
        "gi.repository.GLib",
        "gi.repository.GObject",
        "gi.repository.Gio",
        "gi.repository.WebKit2",
        "webview.platforms.gtk",
    ]
    # WebKit2 has no PyInstaller hook of its own; collect its typelib (and the
    # matching Soup typelib) explicitly. Try the 4.1/Soup3 pair first, then the
    # 4.0/Soup2 pair used by older distributions.
    from PyInstaller.utils.hooks.gi import get_gi_typelibs

    seen_typelibs: set[str] = set()
    for gi_module, gi_version in (
        ("WebKit2", "4.1"),
        ("Soup", "3.0"),
        ("WebKit2", "4.0"),
        ("Soup", "2.4"),
    ):
        try:
            gi_binaries, gi_datas, gi_hidden = get_gi_typelibs(gi_module, gi_version)
        except Exception:
            continue
        for entry in gi_datas:
            key = Path(entry[0]).name
            if key not in seen_typelibs:
                seen_typelibs.add(key)
                datas.append(entry)
        binaries += gi_binaries
        hiddenimports += gi_hidden
elif IS_WINDOWS:
    hiddenimports += [
        "webview.platforms.edgechromium",
        "webview.platforms.winforms",
        "webview.platforms.mshtml",
        "clr_loader",
        "pythonnet",
    ]
    try:
        net_data, net_binaries, net_hidden = collect_all("pythonnet")
        datas += net_data
        binaries += net_binaries
        hiddenimports += net_hidden
    except Exception:
        pass
elif IS_MACOS:
    hiddenimports += ["webview.platforms.cocoa"]

icon_name = "nmapforge.ico" if IS_WINDOWS else "nmapforge.png"
icon_path = ROOT / "assets" / icon_name
icon = str(icon_path) if icon_path.is_file() else None

a = Analysis(
    [str(ROOT / "desktop.py")],
    pathex=[str(ROOT / "backend")],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    # GTK's PyInstaller hook otherwise bundles every icon theme on the build
    # machine (often >700 MB). Adwaita + hicolor cover the bundled UI.
    hooksconfig={
        "gi": {
            "icons": ["Adwaita", "hicolor"],
            "themes": ["Adwaita", "Adwaita-dark", "Default"],
        }
    }
    if IS_LINUX
    else {},
    runtime_hooks=[],
    excludes=[
        "tkinter",
        "pytest",
        "PyQt5",
        "PyQt6",
        "PySide2",
        "PySide6",
        "cefpython3",
        "numpy",
        "yt_dlp",
    ],
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="NmapForge",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    icon=icon,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="NmapForge",
)
