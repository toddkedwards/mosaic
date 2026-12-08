import AppKit
import WebKit
import UniformTypeIdentifiers
import AVFoundation
import PDFKit
import Speech

/// Bridges native menu actions and the web engine.
///
/// The engine (a WKWebView running the same HTML/JS as the browser build) owns
/// the document; the native side just moves bytes in and out through panels:
///   - New / Open / Save           → drive the editor via `MosaicNative.*`
///   - Export SCORM (async build)  → web posts the zip bytes back to us
final class MosaicBridge: NSObject, ObservableObject, WKScriptMessageHandler {
    weak var webView: WKWebView?
    private var escapeMonitor: Any?


    private static let mosaicType = UTType(filenameExtension: "mosaic") ?? .json
    /// The file this course is linked to (after Open or Save). Edits auto-save here.
    private var documentURL: URL?

    // MARK: - Launch splash window

    private var splashActive = false

    private func withWindow(_ work: @escaping (NSWindow) -> Void) {
        if let w = webView?.window { work(w); return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { [weak self] in self?.withWindow(work) }
    }

    /// Launch state: a compact, transparent, chrome-less window so ONLY the
    /// splash card floats on the desktop (Pixelmator-style) — nothing behind it.
    func enterSplash() {
        splashActive = true
        webView?.setValue(true, forKey: "drawsBackground")
        (webView as? DraggableWebView)?.allowsBackgroundDrag = true // drag the card anywhere to move the window
        withWindow { win in
            guard self.splashActive else { return }
            win.appearance = NSAppearance(named: .darkAqua) // dark titlebar over the dark splash (no white bar)
            win.titleVisibility = .hidden
            win.titlebarAppearsTransparent = true
            win.titlebarSeparatorStyle = .none
            win.styleMask.insert(.fullSizeContentView)
            win.isMovableByWindowBackground = true
            win.isOpaque = true
            win.backgroundColor = NSColor(calibratedRed: 0.106, green: 0.106, blue: 0.118, alpha: 1) // ~#1b1b1e
            win.hasShadow = true
            [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton].forEach {
                win.standardWindowButton($0)?.isHidden = true
            }
            win.isRestorable = false // don't let a remembered frame override the splash size
            self.claimWindowDelegate(win)
            let applySplashFrame = { [weak win] in
                guard self.splashActive, let win else { return }
                win.setContentSize(NSSize(width: 800, height: 480)) // snug to the welcome card — no dead bar above it
                win.center()
            }
            applySplashFrame()
            // SwiftUI scene restoration re-applies the remembered (editor-sized,
            // off-center) frame a beat AFTER launch — re-assert the splash frame
            // so it wins the race. Guarded by splashActive, so opening a course
            // immediately isn't fought.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.25, execute: applySplashFrame)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.7, execute: applySplashFrame)
            // Keep Mosaic frontmost so the menu bar stays Mosaic's — otherwise File ▸ New
            // right after "Close Course" hits whatever app is in front instead.
            win.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
    }

    /// A course was chosen — grow into the full, opaque editor window.
    func exitSplash() {
        splashActive = false
        webView?.setValue(true, forKey: "drawsBackground")
        (webView as? DraggableWebView)?.allowsBackgroundDrag = false // editor: canvas drags must not move the window
        withWindow { win in
            // Restore a NORMAL title bar so the toolbar sits cleanly below it —
            // without this the traffic lights + window title overlap the toolbar.
            win.styleMask.remove(.fullSizeContentView)
            win.titleVisibility = .hidden // the toolbar shows the course title; keep the bar clean
            win.titlebarAppearsTransparent = false
            win.titlebarSeparatorStyle = .automatic
            win.appearance = nil // follow the system again
            win.isOpaque = true
            win.backgroundColor = .windowBackgroundColor
            win.hasShadow = true
            win.isRestorable = true
            [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton].forEach {
                win.standardWindowButton($0)?.isHidden = false
            }
            self.claimWindowDelegate(win)
            win.setContentSize(NSSize(width: 1320, height: 860))
            win.center()
            win.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
    }

    // MARK: - Escape forwarding

    /// WKWebView swallows the Escape key at the document level (the page's own
    /// keydown never sees it unless an editable field is first responder), so
    /// modals/popovers wouldn't close and selection wouldn't clear. A local key
    /// monitor catches Escape app-side and forwards it to the web app, which
    /// re-dispatches a real Escape keydown. We only act when our web window is
    /// key — so native panels (save dialog, color sampler) keep their own
    /// Escape-to-cancel behaviour.
    func installEscapeMonitor() {
        guard escapeMonitor == nil else { return }
        escapeMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
            guard let self = self, event.keyCode == 53, // 53 = Escape
                  let webView = self.webView else { return event }
            // Only act when our web window is the one in front, so native panels
            // (save dialog, color sampler) keep their own Escape-to-cancel.
            let key = NSApp.keyWindow
            if key != nil && key !== webView.window { return event }
            webView.evaluateJavaScript("window.MosaicNative && MosaicNative.onEscape && MosaicNative.onEscape()", completionHandler: nil)
            return nil // consume so macOS doesn't beep
        }
    }

    // MARK: - Menu actions (native -> web)

    func newCourse() {
        webView?.evaluateJavaScript("MosaicNative.newCourse()")
        linkDocument(nil)
    }

    /// Link the editor to a file (or unlink with nil) and tell the web side, which
    /// shows "Saved" and starts sending auto-save writes.
    private func linkDocument(_ url: URL?) {
        documentURL = url
        let b64 = url.map { Data($0.lastPathComponent.utf8).base64EncodedString() } ?? ""
        webView?.evaluateJavaScript("MosaicNative.setDocumentName && MosaicNative.setDocumentName('\(b64)')")
        withWindow { win in
            win.representedURL = url
            if let url { NSDocumentController.shared.noteNewRecentDocumentURL(url) }
        }
    }

    /// Write course JSON to the linked file, atomically, and report back to the editor.
    private func writeLinked(_ data: Data) {
        guard let url = documentURL else { return }
        do {
            try data.write(to: url, options: .atomic)
            webView?.evaluateJavaScript("MosaicNative.fileWritten && MosaicNative.fileWritten(true)")
        } catch {
            let msg = Data(error.localizedDescription.utf8).base64EncodedString()
            webView?.evaluateJavaScript("MosaicNative.fileWritten && MosaicNative.fileWritten(false, decodeURIComponent(escape(atob('\(msg)'))))")
        }
    }

    func openDocument() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [Self.mosaicType, .json]
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = false
        panel.message = "Open a .mosaic course"
        guard panel.runModal() == .OK, let url = panel.url else { return }
        do {
            let b64 = try Data(contentsOf: url).base64EncodedString()
            webView?.evaluateJavaScript("MosaicNative.loadCourseB64('\(b64)')")
            linkDocument(url)
        } catch {
            presentError("Couldn’t read \(url.lastPathComponent): \(error.localizedDescription)")
        }
    }

    /// Door 2 doc-input: pick source material (.txt/.md/.pdf), extract its text
    /// natively (PDFKit for PDFs), and hand it to the generate modal.
    func pickSourceDocument() {
        let panel = NSOpenPanel()
        var types: [UTType] = [.plainText, .pdf]
        if let md = UTType(filenameExtension: "md") { types.append(md) }
        panel.allowedContentTypes = types
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = false
        panel.message = "Choose source material (.txt, .md, .pdf)"
        guard panel.runModal() == .OK, let url = panel.url else { return }
        let text: String
        if url.pathExtension.lowercased() == "pdf" {
            guard let doc = PDFDocument(url: url), let s = doc.string else {
                presentError("Couldn’t extract text from \(url.lastPathComponent). If it’s a scanned PDF, there may be no text layer.")
                return
            }
            text = s
        } else {
            text = (try? String(contentsOf: url, encoding: .utf8)) ?? ""
        }
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            presentError("No readable text found in \(url.lastPathComponent).")
            return
        }
        let nameB64 = Data(url.lastPathComponent.utf8).base64EncodedString()
        let textB64 = Data(text.utf8).base64EncodedString()
        webView?.evaluateJavaScript("MosaicNative.sourcePicked('\(nameB64)','\(textB64)')")
    }

    /// Save: write to the linked file if there is one. Save As (asNew), or a
    /// course that was never saved, asks where, then links to that file.
    func saveDocument(asNew: Bool = false) {
        webView?.evaluateJavaScript("MosaicNative.getCourseJSON()") { [weak self] result, _ in
            guard let self else { return }
            guard let json = result as? String, let data = json.data(using: .utf8) else {
                self.presentError("Couldn’t read the course from the editor.")
                return
            }
            if !asNew, self.documentURL != nil { self.writeLinked(data); return }
            // Name the file after the course title so saves are recognizable
            // (e.g. "phishing-awareness.mosaic", not a generic "course.mosaic").
            if let url = self.saveData(data, suggestedName: Self.courseFileName(fromJSON: json), contentType: Self.mosaicType) {
                self.linkDocument(url)
            }
        }
    }

    /// Derive a friendly filename from the course title in the serialized JSON.
    static func courseFileName(fromJSON json: String) -> String {
        var title = "course"
        if let d = json.data(using: .utf8),
           let obj = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
           let t = (obj["title"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines),
           !t.isEmpty {
            title = t
        }
        let slug = title.lowercased()
            .replacingOccurrences(of: "[^a-z0-9]+", with: "-", options: .regularExpression)
            .trimmingCharacters(in: CharacterSet(charactersIn: "-"))
        return (slug.isEmpty ? "course" : slug) + ".mosaic"
    }

    func exportSCORM() {
        // The web side builds the zip asynchronously and posts it back (see below).
        webView?.evaluateJavaScript("MosaicNative.requestScormExport()")
    }

    func openCourseSettings() {
        webView?.evaluateJavaScript("MosaicNative.openCourseSettings()")
    }

    func openWelcome() {
        webView?.evaluateJavaScript("MosaicNative.openWelcome()")
    }

    func closeWindow() {
        // Don't destroy the window — that orphans the web view and breaks the
        // next File ▸ New / Open. Instead close the course and return to the snug
        // launch splash, keeping everything alive.
        enterSplash()
        // Write any pending change to the linked file before unlinking it.
        webView?.evaluateJavaScript("MosaicNative.flushFile && MosaicNative.flushFile()")
        webView?.evaluateJavaScript("MosaicNative.closeToWelcome()")
        linkDocument(nil)
    }

    // MARK: - Window delegate (intercept the red close button)

    /// A DEDICATED delegate object owns `windowShouldClose`. Critically it is NOT
    /// the bridge itself: the bridge is also the WKWebView's UI/script-message
    /// delegate, and overriding responds(to:)/forwardingTarget(for:) on it (needed
    /// to forward to SwiftUI's window delegate) corrupted WebKit's own delegate
    /// dispatch — the web content rendered blank. Isolating it here keeps WebKit
    /// untouched. Consulted on EVERY close path (red button, performClose:, menu).
    private let windowDelegate = MosaicWindowDelegate()
    private func claimWindowDelegate(_ win: NSWindow) {
        windowDelegate.onCloseRequested = { [weak self] in self?.closeWindow() }
        guard win.delegate !== windowDelegate else { return }
        windowDelegate.priorDelegate = win.delegate
        win.delegate = windowDelegate
    }

    /// Single entry point the Edit/Insert/Arrange/View menus drive. The web side
    /// owns the behaviour (MosaicNative.cmd); native just names the action.
    func cmd(_ name: String) {
        webView?.evaluateJavaScript("MosaicNative.cmd('\(name)')")
    }

    // MARK: - Text-to-speech narration (built-in macOS voices)

    private let speechSynth = AVSpeechSynthesizer()
    private var ttsData = Data()
    private var ttsSampleRate: Double = 22050
    private var ttsChannels = 1
    private var ttsBusy = false

    /// Send the list of installed system voices to the web narration studio.
    private func sendVoices() {
        func genderName(_ v: AVSpeechSynthesisVoice) -> String {
            switch v.gender { case .male: return "Male"; case .female: return "Female"; default: return "" }
        }
        let voices = AVSpeechSynthesisVoice.speechVoices()
            .sorted { ($0.language, $0.name) < ($1.language, $1.name) }
            .map { ["id": $0.identifier, "name": $0.name, "lang": $0.language, "gender": genderName($0)] }
        guard let data = try? JSONSerialization.data(withJSONObject: voices),
              let json = String(data: data, encoding: .utf8) else { return }
        DispatchQueue.main.async { self.webView?.evaluateJavaScript("MosaicNative._onVoices(\(json))") }
    }

    /// Render `text` to a 16-bit WAV with the chosen voice and hand it back to the
    /// web layer as base64 (it becomes an audio element on the timeline).
    private func synthesize(text: String, voiceId: String?) {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !ttsBusy, !trimmed.isEmpty else { return }
        ttsBusy = true
        ttsData = Data()
        let utt = AVSpeechUtterance(string: trimmed)
        if let vid = voiceId, let v = AVSpeechSynthesisVoice(identifier: vid) { utt.voice = v }
        else { utt.voice = AVSpeechSynthesisVoice(language: "en-US") }
        var gotFormat = false
        speechSynth.write(utt) { [weak self] buffer in
            guard let self, let pcm = buffer as? AVAudioPCMBuffer else { return }
            if pcm.frameLength == 0 { self.finishSynthesis(); return }   // sentinel = done
            if !gotFormat {
                self.ttsSampleRate = pcm.format.sampleRate
                self.ttsChannels = Int(pcm.format.channelCount)
                gotFormat = true
            }
            self.appendPCM(pcm)
        }
    }

    private func appendPCM(_ pcm: AVAudioPCMBuffer) {
        let frames = Int(pcm.frameLength), channels = Int(pcm.format.channelCount)
        if let f = pcm.floatChannelData {
            for i in 0..<frames {
                for c in 0..<channels {
                    let s = max(-1.0, min(1.0, f[c][i]))
                    var v = Int16(s * 32767).littleEndian
                    withUnsafeBytes(of: &v) { ttsData.append(contentsOf: $0) }
                }
            }
        } else if let s16 = pcm.int16ChannelData {
            for i in 0..<frames {
                for c in 0..<channels {
                    var v = s16[c][i].littleEndian
                    withUnsafeBytes(of: &v) { ttsData.append(contentsOf: $0) }
                }
            }
        }
    }

    private func finishSynthesis() {
        guard ttsBusy else { return }   // the write callback can fire the 0-length sentinel more than once
        ttsBusy = false
        let wav = Self.wavFile(pcm16: ttsData, sampleRate: Int(ttsSampleRate), channels: ttsChannels)
        // Exact duration from the sample count — authoritative, so the timeline
        // doesn't depend on the audio element's (sometimes wrong) decoded length.
        let durSec = Double(ttsData.count) / Double(max(1, Int(ttsSampleRate) * ttsChannels * 2))
        let b64 = wav.base64EncodedString()
        DispatchQueue.main.async { self.webView?.evaluateJavaScript("MosaicNative._onNarration('\(b64)', \(durSec))") }
    }

    /// Wrap raw little-endian 16-bit PCM in a minimal WAV container.
    static func wavFile(pcm16: Data, sampleRate: Int, channels: Int) -> Data {
        var d = Data()
        func u32(_ v: Int) -> Data { var x = UInt32(v).littleEndian; return Data(bytes: &x, count: 4) }
        func u16(_ v: Int) -> Data { var x = UInt16(v).littleEndian; return Data(bytes: &x, count: 2) }
        let dataLen = pcm16.count
        d.append("RIFF".data(using: .ascii)!); d.append(u32(36 + dataLen)); d.append("WAVE".data(using: .ascii)!)
        d.append("fmt ".data(using: .ascii)!); d.append(u32(16)); d.append(u16(1)); d.append(u16(channels))
        d.append(u32(sampleRate)); d.append(u32(sampleRate * channels * 2)); d.append(u16(channels * 2)); d.append(u16(16))
        d.append("data".data(using: .ascii)!); d.append(u32(dataLen)); d.append(pcm16)
        return d
    }

    // MARK: - Spoken Practice (STT in, TTS out)

    private var sttEngine: AVAudioEngine?
    private var sttTask: SFSpeechRecognitionTask?
    private var sttRequest: SFSpeechAudioBufferRecognitionRequest?
    private var sttLevelFrame = 0
    private let speaker = AVSpeechSynthesizer()

    private func sttPost(_ text: String, final: Bool, error: String? = nil) {
        let t = Data(text.utf8).base64EncodedString()
        let e = Data((error ?? "").utf8).base64EncodedString()
        DispatchQueue.main.async {
            self.webView?.evaluateJavaScript("MosaicNative._onSTT('\(t)', \(final), '\(e)')")
        }
    }

    /// Start on-device speech recognition; partials stream to the web layer.
    func sttStart() {
        sttStop() // never two engines
        SFSpeechRecognizer.requestAuthorization { [weak self] auth in
            guard let self else { return }
            guard auth == .authorized else {
                self.sttPost("", final: true, error: "Speech recognition permission was declined. Enable it in System Settings ▸ Privacy & Security ▸ Speech Recognition.")
                return
            }
            AVCaptureDevice.requestAccess(for: .audio) { granted in
                guard granted else {
                    self.sttPost("", final: true, error: "Microphone permission was declined. Enable it in System Settings ▸ Privacy & Security ▸ Microphone.")
                    return
                }
                DispatchQueue.main.async { self.sttBegin() }
            }
        }
    }

    private func sttBegin() {
        guard let recognizer = SFSpeechRecognizer(), recognizer.isAvailable else {
            sttPost("", final: true, error: "Speech recognition isn’t available on this Mac.")
            return
        }
        let engine = AVAudioEngine()
        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        // NOTE: not forcing requiresOnDeviceRecognition — it silently yields zero
        // results when the on-device model isn't installed for the locale. The
        // regulated/"Private mode" tier can force it once validated + downloaded.
        let input = engine.inputNode
        let format = input.inputFormat(forBus: 0)
        guard format.sampleRate > 0 else {
            sttPost("", final: true, error: "The microphone isn’t available (no input device). Check System Settings ▸ Sound ▸ Input.")
            return
        }
        sttLevelFrame = 0
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self, weak request] buffer, _ in
            request?.append(buffer)
            guard let self else { return }
            // Cheap RMS meter so the UI can show it's actually hearing the mic.
            // This also disambiguates "nothing transcribed": a live meter + empty
            // transcript points at the recognizer/model, a dead meter at the mic.
            guard let ch = buffer.floatChannelData, buffer.frameLength > 0 else { return }
            let frames = Int(buffer.frameLength)
            let p = ch[0]
            var sum: Float = 0, n = 0, i = 0
            while i < frames { let v = p[i]; sum += v * v; n += 1; i += 8 } // every 8th sample
            guard n > 0 else { return }
            let rms = (sum / Float(n)).squareRoot()
            self.sttLevelFrame += 1
            if self.sttLevelFrame % 4 == 0 { // ~10×/sec
                let level = min(1.0, Double(rms) * 6.0)
                DispatchQueue.main.async {
                    self.webView?.evaluateJavaScript("window.MosaicNative && MosaicNative._onSTTLevel && MosaicNative._onSTTLevel(\(level))", completionHandler: nil)
                }
            }
        }
        engine.prepare()
        do { try engine.start() } catch {
            sttPost("", final: true, error: "Couldn’t open the microphone: \(error.localizedDescription)")
            return
        }
        sttEngine = engine
        sttRequest = request
        sttTask = recognizer.recognitionTask(with: request) { [weak self] result, error in
            guard let self else { return }
            if let result {
                self.sttPost(result.bestTranscription.formattedString, final: result.isFinal)
                if result.isFinal { self.sttTeardown() }
            } else if let error = error {
                // No result + error: SURFACE it (was swallowed → the UI hung on the
                // red square with no feedback). A benign post-final cancellation
                // arrives after sttTeardown cleared sttTask, so we skip it.
                if self.sttTask != nil {
                    self.sttPost("", final: true, error: "Voice recognition stopped: \(error.localizedDescription)")
                    self.sttTeardown()
                }
            }
        }
    }

    /// Stop listening; the recognizer then delivers its final transcript.
    func sttStopRequested() {
        sttEngine?.stop()
        sttEngine?.inputNode.removeTap(onBus: 0)
        sttRequest?.endAudio()
    }

    private func sttTeardown() {
        sttEngine?.stop()
        sttEngine?.inputNode.removeTap(onBus: 0)
        sttEngine = nil
        sttRequest = nil
        sttTask = nil
    }

    private func sttStop() {
        sttTask?.cancel()
        sttTeardown()
    }

    /// Speak text aloud (persona replies + verdicts in Spoken Practice).
    func speak(_ text: String, voiceId: String?) {
        if speaker.isSpeaking { speaker.stopSpeaking(at: .immediate) }
        let u = AVSpeechUtterance(string: text)
        if let voiceId, !voiceId.isEmpty, let v = AVSpeechSynthesisVoice(identifier: voiceId) { u.voice = v }
        u.rate = AVSpeechUtteranceDefaultSpeechRate
        speaker.speak(u)
    }

    // MARK: - Web -> native messages

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "mosaic",
              let body = message.body as? [String: Any],
              let type = body["type"] as? String else { return }

        switch type {
        case "scormZip":
            if let b64 = body["base64"] as? String, let data = Data(base64Encoded: b64) {
                let name = (body["filename"] as? String) ?? "course-scorm12.zip"
                saveData(data, suggestedName: name, contentType: .zip)
            }
        case "saveMosaic":
            saveDocument()
        case "autosave":
            if let json = body["json"] as? String, let data = json.data(using: .utf8) { writeLinked(data) }
        case "ttsVoices":
            sendVoices()
        case "ttsSynthesize":
            synthesize(text: (body["text"] as? String) ?? "", voiceId: body["voice"] as? String)
        case "pickColor":
            pickScreenColor()
        case "exitSplash":
            exitSplash()
        case "openDocument":
            openDocument() // splash "Open a course…" → real NSOpenPanel (web file input is flaky in WKWebView)
        case "pickSource":
            pickSourceDocument() // Door 2 doc-input: source material for the generate modal
        case "modalOpen":
            // A web modal is open — pause window-drag so drag-to-select and the
            // textarea resize handle work. WKWebView can't mark no-drag regions
            // (no -webkit-app-region), so AppKit treats the whole web content as
            // draggable background; the real lever is the WINDOW flag, not just
            // the view's. Splash-only: a no-op in the editor where both are off.
            (webView as? DraggableWebView)?.allowsBackgroundDrag = false
            webView?.window?.isMovableByWindowBackground = false
        case "modalClose":
            (webView as? DraggableWebView)?.allowsBackgroundDrag = splashActive
            webView?.window?.isMovableByWindowBackground = splashActive
        case "sttStart":
            sttStart() // Spoken Practice: begin on-device dictation
        case "sttStop":
            sttStopRequested() // finish -> final transcript arrives via _onSTT
        case "speak":
            speak((body["text"] as? String) ?? "", voiceId: body["voice"] as? String)
        case "speakStop":
            if speaker.isSpeaking { speaker.stopSpeaking(at: .immediate) }
        case "saveText":
            // Generic text export (e.g. "Export for audit" markdown) → save panel.
            if let text = body["text"] as? String, let data = text.data(using: .utf8) {
                let name = (body["filename"] as? String) ?? "export.md"
                saveData(data, suggestedName: name, contentType: UTType(filenameExtension: "md") ?? .plainText)
            }
        case "error":
            presentError((body["message"] as? String) ?? "Unknown error")
        case "frictionLog":
            appendFrictionLog(body)
        case "openExternal":
            // Open a URL in the user's default browser (e.g. onboarding "Get a key").
            if let s = body["url"] as? String, let url = URL(string: s),
               url.scheme == "https" || url.scheme == "http" {
                NSWorkspace.shared.open(url)
            }
        default:
            break
        }
    }

    // MARK: - Friction log

    /// Where the friction log lives: ~/Library/Logs/Mosaic/friction.jsonl
    static var frictionLogURL: URL {
        let dir = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Logs/Mosaic", isDirectory: true)
        return dir.appendingPathComponent("friction.jsonl")
    }

    /// Append a batch of instrumentation events (one JSON object per line). The
    /// web side sends only actions + friction signals — never authored content.
    private func appendFrictionLog(_ body: [String: Any]) {
        guard let events = body["events"] as? [[String: Any]] else { return }
        let session = (body["session"] as? String) ?? "?"
        let url = Self.frictionLogURL
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        var out = ""
        for var ev in events {
            ev["session"] = session
            if let d = try? JSONSerialization.data(withJSONObject: ev),
               let s = String(data: d, encoding: .utf8) { out += s + "\n" }
        }
        guard let data = out.data(using: .utf8), !data.isEmpty else { return }
        if let fh = try? FileHandle(forWritingTo: url) {
            defer { try? fh.close() }
            fh.seekToEndOfFile(); fh.write(data)
        } else {
            try? data.write(to: url)
        }
    }

    /// Reveal the friction log in Finder (Help ▸ Reveal Session Log).
    func revealFrictionLog() {
        let url = Self.frictionLogURL
        if !FileManager.default.fileExists(atPath: url.path) {
            try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            FileManager.default.createFile(atPath: url.path, contents: Data())
        }
        NSWorkspace.shared.activateFileViewerSelecting([url])
    }

    // MARK: - Eyedropper

    /// Native screen-pixel sampler (WebKit has no EyeDropper API). Replies to the
    /// web side with the picked color as a #RRGGBB hex string.
    private func pickScreenColor() {
        NSColorSampler().show { [weak self] color in
            guard let self = self, let color = color else { return }
            let hex = MosaicBridge.hexString(from: color)
            DispatchQueue.main.async {
                self.webView?.evaluateJavaScript("MosaicNative._onColorPicked('\(hex)')")
            }
        }
    }

    private static func hexString(from color: NSColor) -> String {
        let c = color.usingColorSpace(.sRGB) ?? color
        let r = Int((c.redComponent * 255).rounded())
        let g = Int((c.greenComponent * 255).rounded())
        let b = Int((c.blueComponent * 255).rounded())
        return String(format: "#%02X%02X%02X", r, g, b)
    }

    // MARK: - Helpers

    @discardableResult
    private func saveData(_ data: Data, suggestedName: String, contentType: UTType) -> URL? {
        let panel = NSSavePanel()
        panel.allowedContentTypes = [contentType]
        panel.nameFieldStringValue = suggestedName
        guard panel.runModal() == .OK, let url = panel.url else { return nil }
        do { try data.write(to: url, options: .atomic); return url }
        catch { presentError("Couldn’t save: \(error.localizedDescription)"); return nil }
    }

    private func presentError(_ message: String) {
        let alert = NSAlert()
        alert.messageText = "Mosaic"
        alert.informativeText = message
        alert.alertStyle = .warning
        alert.runModal()
    }
}

/// Standalone window delegate: vetoes the red-button/close so the course returns
/// to the splash instead of tearing the window (and web view) down — which is what
/// broke File ▸ New/Open afterward. Kept separate from MosaicBridge so its
/// responds(to:)/forwardingTarget(for:) overrides can safely forward to SwiftUI's
/// original delegate WITHOUT touching WebKit's delegate dispatch on the bridge.
final class MosaicWindowDelegate: NSObject, NSWindowDelegate {
    var onCloseRequested: () -> Void = {}
    weak var priorDelegate: NSWindowDelegate?

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        onCloseRequested()  // close the course to the splash; keep the window + web view alive
        return false        // veto the real teardown
    }

    // Forward every other delegate call to SwiftUI's original delegate so its
    // lifecycle/state handling is untouched.
    override func responds(to aSelector: Selector!) -> Bool {
        if super.responds(to: aSelector) { return true }
        return priorDelegate?.responds(to: aSelector) ?? false
    }
    override func forwardingTarget(for aSelector: Selector!) -> Any? {
        if let d = priorDelegate, d.responds(to: aSelector) { return d }
        return super.forwardingTarget(for: aSelector)
    }
}

// WKWebView ignores JS dialogs and file inputs unless the host provides these.
extension MosaicBridge: WKUIDelegate {
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = NSAlert(); a.messageText = "Mosaic"; a.informativeText = message
        a.addButton(withTitle: "OK"); a.runModal(); completionHandler()
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert(); a.messageText = "Mosaic"; a.informativeText = message
        a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
        completionHandler(a.runModal() == .alertFirstButtonReturn)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
                 defaultText: String?, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (String?) -> Void) {
        let a = NSAlert(); a.messageText = prompt
        a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 240, height: 24))
        field.stringValue = defaultText ?? ""
        a.accessoryView = field
        completionHandler(a.runModal() == .alertFirstButtonReturn ? field.stringValue : nil)
    }

    // Grant the engine's getUserMedia() request so narration recording works
    // (the mic entitlement + usage string gate the actual system permission).
    func webView(_ webView: WKWebView,
                 requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo,
                 type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(.grant)
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.begin { resp in completionHandler(resp == .OK ? panel.urls : nil) }
    }
}
