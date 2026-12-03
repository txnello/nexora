#!/usr/bin/env bash
# Install-Linux.sh - builds NEXORA from this folder, installs it in ~/.local/opt/NEXORA, adds it to the applications menu and puts an icon on the Desktop.
# Usage (from the project folder):   bash Install-Linux.sh          install or update
#                                    bash Install-Linux.sh --remove  remove the app and the icons (your data is NOT touched)
# Needs: Linux x64/arm64, Node.js 20+ (https://nodejs.org/), an internet connection the first time (npm downloads Electron). No root.
set -euo pipefail

OPT_DIR="$HOME/.local/opt/NEXORA"
APPS_DIR="$HOME/.local/share/applications"
ICON_DIR="$HOME/.local/share/icons/hicolor/512x512/apps"
DESKTOP_DIR="$( (command -v xdg-user-dir >/dev/null 2>&1 && xdg-user-dir DESKTOP) || echo "$HOME/Desktop")"
ENTRY="$APPS_DIR/nexora.desktop"

if [ "$(uname -s)" != "Linux" ]; then echo "This script is for Linux only." >&2; exit 1; fi
cd "$(dirname "$0")"

if [ "${1:-}" = "--remove" ]; then
  pkill -x NEXORA >/dev/null 2>&1 || true
  rm -rf "$OPT_DIR" "$ENTRY" "$DESKTOP_DIR/NEXORA.desktop" "$ICON_DIR/nexora.png"
  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
  echo "NEXORA removed. Your data folder was left untouched."
  exit 0
fi

if ! command -v node >/dev/null 2>&1; then echo "Node.js 20 or later is required: https://nodejs.org/" >&2; exit 1; fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then echo "Node.js 20 or later is required (found $(node -v))." >&2; exit 1; fi

echo "==> Installing dependencies"
npm install

echo "==> Building NEXORA (a few minutes the first time)"
rm -rf dist
npx electron-builder --linux dir
BUILT="$(find dist -maxdepth 1 -type d -name 'linux*unpacked' | head -n 1)"
if [ -z "$BUILT" ] || [ ! -x "$BUILT/nexora" -a ! -x "$BUILT/NEXORA" ]; then echo "Build finished but the app was not found in dist/." >&2; exit 1; fi
EXE="$( [ -x "$BUILT/nexora" ] && echo nexora || echo NEXORA )"

echo "==> Installing in $OPT_DIR"
pkill -x "$EXE" >/dev/null 2>&1 || true
rm -rf "$OPT_DIR"
mkdir -p "$(dirname "$OPT_DIR")" "$APPS_DIR" "$ICON_DIR"
cp -R "$BUILT" "$OPT_DIR"
cp renderer/assets/branding/nexora-icon.png "$ICON_DIR/nexora.png"

cat > "$ENTRY" <<EOF
[Desktop Entry]
Type=Application
Name=NEXORA
Comment=A smarter way to decide what to work on next
Exec="$OPT_DIR/$EXE" %U
Icon=$ICON_DIR/nexora.png
Terminal=false
Categories=Office;ProjectManagement;
StartupWMClass=NEXORA
EOF
chmod +x "$ENTRY"
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true

echo "==> Creating the Desktop icon"
if [ -d "$DESKTOP_DIR" ]; then
  cp "$ENTRY" "$DESKTOP_DIR/NEXORA.desktop"
  chmod +x "$DESKTOP_DIR/NEXORA.desktop"
  # GNOME asks once to trust the launcher
  command -v gio >/dev/null 2>&1 && gio set "$DESKTOP_DIR/NEXORA.desktop" metadata::trusted true >/dev/null 2>&1 || true
fi

rm -rf dist
echo
echo "Done. NEXORA is in the applications menu and on your Desktop."
echo "If the Desktop icon shows a warning, right-click it and choose 'Allow Launching'."
echo "If NEXORA does not start on a recent Ubuntu (user namespaces restricted by AppArmor), see the README, section Linux."
echo "To remove it:  bash Install-Linux.sh --remove"
