#!/usr/bin/env bash
# Build the NmapForge onedir Linux bundle and package it as a portable AppImage.
#
#   ./build_linux.sh
#
# Environment:
#   NMAPFORGE_BUILD_VENV   build virtualenv path (default: .build-venv)
#   APPIMAGETOOL           path to an appimagetool AppImage
#   NO_APPIMAGE=1          build only dist/NmapForge and the tar.gz
#   NMAPFORGE_VERSION      version used in artifact names (default: 1.0.0)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

BUILD_VENV="${NMAPFORGE_BUILD_VENV:-$ROOT/.build-venv}"
PY="$BUILD_VENV/bin/python"
VERSION="${NMAPFORGE_VERSION:-1.0.0}"
ARCH_RAW="$(uname -m)"
case "$ARCH_RAW" in
  x86_64|amd64) APPIMAGE_ARCH="x86_64" ;;
  aarch64|arm64) APPIMAGE_ARCH="aarch64" ;;
  *) APPIMAGE_ARCH="$ARCH_RAW" ;;
esac

info() { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33mWARN:\033[0m %s\n' "$*" >&2; }
fail() { printf '\033[1;31mERROR:\033[0m %s\n' "$*" >&2; exit 1; }

command -v npm >/dev/null 2>&1 || fail "npm is required to build the React frontend."
[ -f "$ROOT/frontend/package.json" ] || fail "frontend/package.json not found."
[ -f "$ROOT/desktop.py" ] || fail "desktop.py not found."
[ -f "$ROOT/assets/nmapforge.png" ] || fail "assets/nmapforge.png not found."

# 1. React production build -------------------------------------------------
info "Building React frontend"
if [ ! -d "$ROOT/frontend/node_modules" ]; then
  (cd "$ROOT/frontend" && npm ci)
fi
(cd "$ROOT/frontend" && npm run build)

# 2. Python build environment ----------------------------------------------
# A system-site-packages venv lets PyInstaller see the distro's PyGObject/GTK
# bindings (python3-gi) while still installing pywebview and PyInstaller.
if [ ! -x "$PY" ]; then
  info "Creating build virtualenv with system GTK bindings: $BUILD_VENV"
  python3 -m venv --system-site-packages "$BUILD_VENV"
fi

if ! "$PY" -c "import webview" >/dev/null 2>&1 || ! "$PY" -c "import PyInstaller" >/dev/null 2>&1; then
  info "Installing Python build dependencies"
  "$BUILD_VENV/bin/pip" install --upgrade pip
  "$BUILD_VENV/bin/pip" install -r "$ROOT/backend/requirements-build.txt"
fi

if ! "$PY" -c "import gi" >/dev/null 2>&1; then
  fail "PyGObject (gi) is unavailable. Install: sudo apt install python3-gi python3-gi-cairo gir1.2-gtk-3.0 gir1.2-webkit2-4.1"
fi
if ! "$PY" - <<'PY' >/dev/null 2>&1
import gi
gi.require_version('Gtk', '3.0')
try:
    gi.require_version('WebKit2', '4.1')
    gi.require_version('Soup', '3.0')
except ValueError:
    gi.require_version('WebKit2', '4.0')
    gi.require_version('Soup', '2.4')
from gi.repository import Gtk, WebKit2
PY
then
  fail "GTK 3 / WebKit2 typelibs are unavailable. Install: sudo apt install gir1.2-gtk-3.0 gir1.2-webkit2-4.1 (older releases: gir1.2-webkit2-4.0)"
fi

# 3. Onedir bundle ----------------------------------------------------------
info "Bundling NmapForge with PyInstaller (onedir)"
rm -rf "$ROOT/dist/NmapForge" "$ROOT/build/NmapForge"
"$PY" -m PyInstaller --noconfirm --clean "$ROOT/nmapforge.spec"

[ -x "$ROOT/dist/NmapForge/NmapForge" ] || fail "PyInstaller did not produce dist/NmapForge/NmapForge."

# Preserve the executable bit for an optional bundled Nmap tree.
for candidate in "$ROOT/dist/NmapForge/_internal/bin/nmap" "$ROOT/dist/NmapForge/bin/nmap"; do
  [ -f "$candidate" ] && chmod +x "$candidate" || true
done

info "Portable bundle: $ROOT/dist/NmapForge"

info "Creating portable tarball"
tar -C "$ROOT/dist" -czf "$ROOT/dist/NmapForge-${VERSION}-linux-${APPIMAGE_ARCH}.tar.gz" NmapForge

if [ "${NO_APPIMAGE:-0}" = "1" ]; then
  info "NO_APPIMAGE=1 set; skipping AppImage packaging"
  exit 0
fi

# 4. AppImage packaging -----------------------------------------------------
APPDIR="$ROOT/build/NmapForge.AppDir"
rm -rf "$APPDIR"
mkdir -p "$APPDIR/usr/lib/nmapforge" "$APPDIR/usr/share/icons/hicolor/256x256/apps"
cp -a "$ROOT/dist/NmapForge/." "$APPDIR/usr/lib/nmapforge/"

install -Dm644 "$ROOT/assets/nmapforge.png" "$APPDIR/nmapforge.png"
install -Dm644 "$ROOT/assets/nmapforge.png" \
  "$APPDIR/usr/share/icons/hicolor/256x256/apps/nmapforge.png"

cat > "$APPDIR/AppRun" <<'EOF'
#!/bin/sh
HERE="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
exec "$HERE/usr/lib/nmapforge/NmapForge" "$@"
EOF
chmod +x "$APPDIR/AppRun"

cat > "$APPDIR/nmapforge.desktop" <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=NmapForge
GenericName=Nmap Enumeration Studio
Comment=Advanced Nmap-only enumeration, NSE orchestration, and scan history
Exec=NmapForge
Icon=nmapforge
Terminal=false
Categories=Network;Security;
Keywords=nmap;network;security;scanner;enumeration;nse;
StartupNotify=true
StartupWMClass=NmapForge
X-AppImage-Version=${VERSION}
EOF
chmod +x "$APPDIR/nmapforge.desktop"

APPIMAGETOOL="${APPIMAGETOOL:-$ROOT/build/appimagetool-${APPIMAGE_ARCH}.AppImage}"
if [ ! -x "$APPIMAGETOOL" ]; then
  info "Downloading appimagetool"
  mkdir -p "$ROOT/build"
  URLS=(
    "https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-${APPIMAGE_ARCH}.AppImage"
    "https://github.com/AppImage/AppImageKit/releases/download/continuous/appimagetool-${APPIMAGE_ARCH}.AppImage"
  )
  downloaded=0
  for url in "${URLS[@]}"; do
    if command -v curl >/dev/null 2>&1 && curl -fL --retry 3 -o "$APPIMAGETOOL" "$url"; then
      downloaded=1
      break
    fi
    if command -v wget >/dev/null 2>&1 && wget -q -O "$APPIMAGETOOL" "$url"; then
      downloaded=1
      break
    fi
  done
  [ "$downloaded" = "1" ] || fail "Could not download appimagetool. Set APPIMAGETOOL=/path/to/appimagetool."
  chmod +x "$APPIMAGETOOL"
fi

OUTPUT="$ROOT/dist/NmapForge-${VERSION}-${APPIMAGE_ARCH}.AppImage"
rm -f "$OUTPUT"
info "Packaging AppImage: $OUTPUT"
ARCH="$APPIMAGE_ARCH" APPIMAGE_EXTRACT_AND_RUN=1 \
  "$APPIMAGETOOL" --no-appstream "$APPDIR" "$OUTPUT"

[ -f "$OUTPUT" ] || fail "AppImage packaging failed."
info "Built artifacts"
printf '  Bundle:   %s\n' "$ROOT/dist/NmapForge"
printf '  Tarball:  %s\n' "$ROOT/dist/NmapForge-${VERSION}-linux-${APPIMAGE_ARCH}.tar.gz"
printf '  AppImage: %s\n' "$OUTPUT"
printf '\nMake it executable and run: chmod +x "%s" && "%s"\n' "$OUTPUT" "$OUTPUT"
