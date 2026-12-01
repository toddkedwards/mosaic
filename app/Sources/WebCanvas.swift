import SwiftUI
import WebKit

/// WKWebView that can opt into background window-dragging. On the splash the
/// whole card should drag the window (Pixelmator-style); in the editor it must
/// NOT, or canvas drags would move the window. The bridge flips the flag in
/// enterSplash/exitSplash.
final class DraggableWebView: WKWebView {
    var allowsBackgroundDrag = false
    override var mouseDownCanMoveWindow: Bool { allowsBackgroundDrag }
}

/// Hosts the Mosaic web engine in a WKWebView. The engine bundle (the same
/// HTML/CSS/JS as the browser build) ships inside the app under `engine/`.
struct WebCanvas: NSViewRepresentable {
    let bridge: MosaicBridge

    func makeNSView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.userContentController.add(bridge, name: "mosaic")

        // Allow fetch() between bundled file:// resources — the SCORM exporter
        // reads the runtime assets from sibling files at export time.
        config.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")
        config.setValue(true, forKey: "allowUniversalAccessFromFileURLs")

        let webView = DraggableWebView(frame: .zero, configuration: config)
        webView.uiDelegate = bridge  // enables JS dialogs (confirm/alert) + file pickers
        if #available(macOS 13.3, *) { webView.isInspectable = true } // allow Web Inspector for debugging
        bridge.webView = webView
        bridge.installEscapeMonitor()  // route Escape to the web app (see MosaicBridge)
        bridge.enterSplash()           // launch as a floating splash card; grows on first pick

        if let indexURL = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "engine") {
            webView.loadFileURL(indexURL, allowingReadAccessTo: indexURL.deletingLastPathComponent())
        }
        return webView
    }

    func updateNSView(_ nsView: WKWebView, context: Context) {}
}
