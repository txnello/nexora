#!/usr/bin/env sh
# Starts NEXORA (Electron). Installs the dependencies the first time. Needs Node.js 20 or later.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20 or later is required: https://nodejs.org/" >&2
  exit 1
fi
if [ ! -d node_modules/electron ]; then
  echo "Installing dependencies (first run only)..."
  npm install || exit 1
fi
exec npx --no-install electron . "$@"
