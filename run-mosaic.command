#!/bin/bash
# Double-click this in Finder to build + launch Mosaic the RELIABLE way.
# (Xcode's Run button sometimes launches a stale/blank copy — this never does.)
set -e
cd "$(dirname "$0")/app"

echo "Quitting any running Mosaic…"
osascript -e 'quit app "Mosaic"' 2>/dev/null || true

echo "Building (Debug)…"
xcodebuild -project Mosaic.xcodeproj -scheme Mosaic -configuration Debug \
  -derivedDataPath DerivedData CODE_SIGNING_ALLOWED=NO build \
  | tail -3

APP="DerivedData/Build/Products/Debug/Mosaic.app"
echo "Installing to /Applications…"
rm -rf /Applications/Mosaic.app && cp -R "$APP" /Applications/Mosaic.app
echo "Launching Mosaic…"
open /Applications/Mosaic.app
echo "Done — Mosaic is in your Applications folder. You can close this window."
