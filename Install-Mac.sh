#!/usr/bin/env bash
# Install-Mac.sh - builds NEXORA from this folder, installs it in ~/Applications and puts an icon (alias) on the Desktop.
# Usage (from the project folder):   bash Install-Mac.sh          install or update
#                                    bash Install-Mac.sh --remove  remove the app and the Desktop icon (your data is NOT touched)
# Needs: macOS, Node.js 20+ (https://nodejs.org/), an internet connection the first time (npm downloads Electron).
# No administrator rights: everything goes in your home folder. The app is not signed (it is built on this Mac, so Gatekeeper does not block it).
set -euo pipefail

APP_NAME="NEXORA"
DEST_DIR="$HOME/Applications"
DEST_APP="$DEST_DIR/$APP_NAME.app"
DESKTOP_ALIAS="$HOME/Desktop/$APP_NAME"

if [ "$(uname -s)" != "Darwin" ]; then echo "This script is for macOS only." >&2; exit 1; fi
cd "$(dirname "$0")"

if [ "${1:-}" = "--remove" ]; then
  osascript -e "tell application \"$APP_NAME\" to quit" >/dev/null 2>&1 || true
  rm -rf "$DEST_APP"
  rm -f "$DESKTOP_ALIAS" "$DESKTOP_ALIAS alias"
  echo "$APP_NAME removed. Your data folder was left untouched."
  exit 0
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20 or later is required. Install it from https://nodejs.org/ and run this script again." >&2
  exit 1
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then echo "Node.js 20 or later is required (found $(node -v))." >&2; exit 1; fi

echo "==> Installing dependencies"
npm install

echo "==> Building $APP_NAME (this takes a few minutes the first time)"
rm -rf dist
# --dir: only the .app, no dmg. identity=null: no code signing.
npx electron-builder --mac --dir -c.mac.identity=null

BUILT_APP="$(find dist -maxdepth 2 -name "$APP_NAME.app" -type d | head -n 1)"
if [ -z "$BUILT_APP" ]; then echo "Build finished but $APP_NAME.app was not found in dist/." >&2; exit 1; fi

echo "==> Installing in $DEST_DIR"
mkdir -p "$DEST_DIR"
osascript -e "tell application \"$APP_NAME\" to quit" >/dev/null 2>&1 || true
rm -rf "$DEST_APP"
cp -R "$BUILT_APP" "$DEST_APP"
# an app built locally is not quarantined, but clear the flag in case the folder came from a download
xattr -dr com.apple.quarantine "$DEST_APP" 2>/dev/null || true

echo "==> Creating the Desktop icon"
rm -f "$DESKTOP_ALIAS" "$DESKTOP_ALIAS alias"
if ! osascript <<EOF >/dev/null 2>&1
tell application "Finder"
  set a to make new alias file to (POSIX file "$DEST_APP") at (POSIX file "$HOME/Desktop")
  set name of a to "$APP_NAME"
end tell
EOF
then
  # Finder automation may be denied: a symbolic link works too
  ln -sf "$DEST_APP" "$DESKTOP_ALIAS"
fi

rm -rf dist
echo
echo "Done. $APP_NAME is in $DEST_APP and on your Desktop."
echo "If macOS asks, allow Terminal to control Finder (only needed for the Desktop icon)."
echo "To remove it:  bash Install-Mac.sh --remove"
