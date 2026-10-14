#!/usr/bin/env bash
# Cross-compile the Windows ptype console and zip it. Works on any OS with Go.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="${VERSION:-dev}"
DIST="$ROOT/dist"
BUILD="$DIST/build-win"

rm -rf "$BUILD"
mkdir -p "$BUILD" "$DIST"

echo "==> building windows/amd64"
(
  cd "$ROOT"
  CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w -X main.version=$VERSION" -o "$BUILD/ptype.exe" .
)

cat > "$BUILD/READ ME.txt" <<'TXT'
ptype console - how to run

1. Run ptype.exe (double-click, or from a terminal).
2. It talks to the ptype box at http://localhost:8787. Start the box first
   (from the ptype project):  npm run api   - and have Ollama running.

Keys: 1-8/tab sections . arrows move . enter act . a add . R run all
      m pick model . ctrl-r clear . q quit
TXT

ZIP="$DIST/ptype-windows-$VERSION.zip"
rm -f "$ZIP"
( cd "$BUILD" && zip -q "$ZIP" ptype.exe "READ ME.txt" )
echo "==> done: $ZIP"
