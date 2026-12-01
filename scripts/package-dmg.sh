#!/usr/bin/env bash
#
# Package Mosaic as a NOTARIZED Developer ID .dmg for direct distribution
# (send the file to a tester — they double-click, Gatekeeper approves, it opens).
#
# Needs an Apple Developer ID certificate in your keychain and a notarytool
# credential profile (xcrun notarytool store-credentials <profile> ...).
#
#   MOSAIC_SIGN_ID="Developer ID Application: Your Name (TEAMID)" \
#     ./scripts/package-dmg.sh <notary-profile>
#
# Produces dist/Mosaic.dmg, signed, notarized and stapled.
#
set -euo pipefail

REPO="$(cd "$(dirname "$0")/.." && pwd)"
PROFILE="${1:?usage: package-dmg.sh <notary-profile>}"
DEVID="${MOSAIC_SIGN_ID:?set MOSAIC_SIGN_ID to your Developer ID Application identity}"
OUT="$REPO/dist"
DERIVED="$OUT/DerivedData"
APP="$DERIVED/Build/Products/Release/Mosaic.app"

rm -rf "$OUT"; mkdir -p "$OUT"

echo "▸ Building Release (outside iCloud)…"
xattr -cr "$REPO/engine" 2>/dev/null || true
xcodebuild -project "$REPO/app/Mosaic.xcodeproj" -scheme Mosaic \
  -configuration Release -derivedDataPath "$DERIVED" ARCHS="arm64 x86_64" ONLY_ACTIVE_ARCH=NO build >/dev/null

echo "▸ Signing (Developer ID + hardened runtime, no sandbox/get-task-allow)…"
find "$APP" -depth -exec xattr -c {} \; 2>/dev/null || true
codesign --force --deep --options runtime --timestamp \
  --sign "$DEVID" --entitlements "$REPO/app/Sources/Mosaic.entitlements" "$APP"
codesign --verify --deep --strict "$APP"

echo "▸ Notarizing the app (waits for Apple — usually 1-5 min)…"
# Submit a zip of the app (notarytool needs a container), then staple the ticket
# to the .app itself so it validates OFFLINE — before it goes into the DMG.
ZIP="$OUT/Mosaic-submit.zip"
ditto -c -k --keepParent "$APP" "$ZIP"
xcrun notarytool submit "$ZIP" --keychain-profile "$PROFILE" --wait

echo "▸ Stapling the ticket to the app…"
xcrun stapler staple "$APP"
xcrun stapler validate "$APP"

echo "▸ Building DMG from the stapled app…"
STAGE="$OUT/dmgroot"; mkdir -p "$STAGE"
ditto "$APP" "$STAGE/Mosaic.app"
ln -s /Applications "$STAGE/Applications"          # drag-to-install target
DMG="$OUT/Mosaic.dmg"
hdiutil create -volname "Mosaic" -srcfolder "$STAGE" -ov -format UDZO "$DMG" >/dev/null

# Sign → notarize → staple the DMG container too, so the *downloaded* file opens
# clean from quarantine (an unsigned DMG fails Gatekeeper's -t open even when the
# app inside is notarized). Order matters: sign first, THEN notarize that signature.
echo "▸ Signing + notarizing the DMG container…"
codesign --force --sign "$DEVID" --timestamp "$DMG"
xcrun notarytool submit "$DMG" --keychain-profile "$PROFILE" --wait
xcrun stapler staple "$DMG"
xcrun stapler validate "$DMG"
spctl -a -vv -t open --context context:primary-signature "$DMG" || true

echo ""
echo "✓ Done →  $DMG"
echo "  Needs macOS 14 (Sonoma) or newer."
