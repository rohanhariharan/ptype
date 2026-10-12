#!/usr/bin/env bash
# Build a macOS .app + .dmg for the ptype console. Run from anywhere.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="${VERSION:-dev}"
APP="ptype"
DIST="$ROOT/dist"
BUILD="$DIST/build"

rm -rf "$BUILD"
mkdir -p "$BUILD" "$DIST"

echo "==> building universal binary (arm64 + amd64)"
(
  cd "$ROOT"
  CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 go build -trimpath -ldflags "-s -w -X main.version=$VERSION" -o "$BUILD/ptype-arm64" .
  CGO_ENABLED=0 GOOS=darwin GOARCH=amd64 go build -trimpath -ldflags "-s -w -X main.version=$VERSION" -o "$BUILD/ptype-amd64" .
)
lipo -create "$BUILD/ptype-arm64" "$BUILD/ptype-amd64" -output "$BUILD/ptype"
chmod +x "$BUILD/ptype"

echo "==> assembling $APP.app"
APP_DIR="$BUILD/$APP.app"
mkdir -p "$APP_DIR/Contents/MacOS" "$APP_DIR/Contents/Resources"
cp "$BUILD/ptype" "$APP_DIR/Contents/Resources/ptype"
cat > "$APP_DIR/Contents/MacOS/$APP" <<'LAUNCH'
#!/bin/bash
DIR="$(cd "$(dirname "$0")/../Resources" && pwd)"
open -a Terminal "$DIR/ptype"
LAUNCH
chmod +x "$APP_DIR/Contents/MacOS/$APP"

cat > "$APP_DIR/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>ptype</string>
  <key>CFBundleDisplayName</key><string>ptype</string>
  <key>CFBundleIdentifier</key><string>com.ptype.console</string>
  <key>CFBundleExecutable</key><string>$APP</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
</dict></plist>
PLIST

echo "==> staging dmg"
STAGE="$BUILD/dmg"
rm -rf "$STAGE" && mkdir -p "$STAGE"
cp -R "$APP_DIR" "$STAGE/"
ln -s /Applications "$STAGE/Applications"
cat > "$STAGE/READ ME.txt" <<'TXT'
ptype console — how to run

1. Drag "ptype" into your Applications folder.
2. Launch ptype. It opens a Terminal running the console.
3. It talks to the ptype box at http://localhost:8787. Start the box first
   (from the ptype project):  npm run api   — and have Ollama running.

Keys: 1-8/tab sections · arrows move · enter act · a add · R run all
      m pick model · ctrl-r clear · q quit
TXT

DMG="$DIST/ptype-$VERSION.dmg"
rm -f "$DMG"
hdiutil create -volname "ptype $VERSION" -srcfolder "$STAGE" -ov -format UDZO "$DMG" >/dev/null
echo "==> done: $DMG"
