# Mosaic — macOS app shell

A native SwiftUI/AppKit app that hosts the Mosaic web engine in a `WKWebView`.
The app **is** a real macOS app (native window, menus, file panels, sandbox,
notarizable); the engine inside it is the exact same HTML/CSS/JS as the browser
build — so "build as you see it" holds, and there's one engine to maintain.

## Architecture

- `Sources/MosaicApp.swift` — `@main` SwiftUI app; native File menu (New / Open… /
  Save… / Export SCORM…) wired to the bridge.
- `Sources/WebCanvas.swift` — `NSViewRepresentable` wrapping `WKWebView`; loads the
  bundled `engine/index.html`.
- `Sources/MosaicBridge.swift` — moves bytes between native panels and the engine:
  Open/Save `.mosaic` and Export SCORM go through `window.MosaicNative.*` (defined
  in `engine/index.html`).
- The web engine (`../engine`) is bundled verbatim as a folder reference →
  `Mosaic.app/Contents/Resources/engine/`.

## Build & run

The Xcode project is generated from `project.yml` with [XcodeGen]
(already installed via Homebrew), so the `.xcodeproj` is **not** committed.

```bash
cd app
xcodegen generate          # creates Mosaic.xcodeproj from project.yml
open Mosaic.xcodeproj       # then set your Signing team and Run (⌘R)
```

Or build from the command line:

```bash
cd app
xcodegen generate
xcodebuild -project Mosaic.xcodeproj -scheme Mosaic -configuration Debug \
  -destination 'platform=macOS' CODE_SIGNING_ALLOWED=NO build
```

To run in Xcode you'll set **Signing & Capabilities → Team** to your Apple ID
(automatic / "Sign to Run Locally" is fine for development).

## Notes / next

- `WKWebViewConfiguration` enables file-URL fetch so the SCORM exporter can read
  its runtime assets from sibling bundled files. (If we later prefer not to use
  those flags, switch to an embedded local HTTP server or inline the assets.)
- Edits to `../engine` are picked up on the next build (folder reference).
- Entitlements: App Sandbox + user-selected file read/write (`Sources/Mosaic.entitlements`).
- Phase 5 will add code-signing + notarization for direct distribution.

[XcodeGen]: https://github.com/yonaskolb/XcodeGen
