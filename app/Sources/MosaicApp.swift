import SwiftUI

@main
struct MosaicApp: App {
    @StateObject private var bridge = MosaicBridge()


    var body: some Scene {
        WindowGroup {
            WebCanvas(bridge: bridge)
                .frame(minWidth: 800, minHeight: 480) // low floor so the splash can shrink to the card (enterSplash sizes it)
                .ignoresSafeArea()
                .preferredColorScheme(.dark) // dark window chrome (titlebar) — no white bar over the dark UI
        }
        .windowStyle(.hiddenTitleBar) // no title bar — the web content fills to the top (kills the dark bar above the splash)
        .defaultSize(width: 800, height: 480) // opens as the splash card; grows to the editor on first pick
        .commands {
            // Mosaic ▸ Settings… (⌘,) — the app-level Settings panel (theme,
            // welcome, AI key). Course-level settings stay under Course.
            CommandGroup(replacing: .appSettings) {
                Button("Settings…") { bridge.cmd("openSettings") }
                    .keyboardShortcut(",", modifiers: .command)
            }
            // Native File menu drives the web engine through the bridge.
            CommandGroup(replacing: .newItem) {
                Button("New") { bridge.newCourse() }
                    .keyboardShortcut("n", modifiers: .command)
                Button("Open…") { bridge.openDocument() }
                    .keyboardShortcut("o", modifiers: .command)
                Divider()
                Button("Close Course") { bridge.closeWindow() }
                    .keyboardShortcut("w", modifiers: .command)
            }
            CommandGroup(replacing: .saveItem) {
                Button("Save") { bridge.saveDocument() }
                    .keyboardShortcut("s", modifiers: .command)
                Button("Save As…") { bridge.saveDocument(asNew: true) }
                    .keyboardShortcut("s", modifiers: [.command, .shift])
                Button("Export SCORM…") { bridge.exportSCORM() }
                    .keyboardShortcut("e", modifiers: [.command, .shift])
            }
            // Edit → Undo/Redo route to the engine; the web side defers to the
            // focused text field when one is active, so ⌘Z behaves either way.
            CommandGroup(replacing: .undoRedo) {
                Button("Undo") { bridge.cmd("undo") }
                    .keyboardShortcut("z", modifiers: .command)
                Button("Redo") { bridge.cmd("redo") }
                    .keyboardShortcut("z", modifiers: [.command, .shift])
            }
            CommandMenu("Insert") {
                Button("Text") { bridge.cmd("insertText") }
                    .keyboardShortcut("t", modifiers: [.command, .shift])
                Menu("Shape") {
                    Button("Rectangle") { bridge.cmd("insertRect") }
                    Button("Ellipse") { bridge.cmd("insertEllipse") }
                    Button("Line") { bridge.cmd("insertLine") }
                }
                Button("Image…") { bridge.cmd("insertImage") }
                Button("Video…") { bridge.cmd("insertVideo") }
                Button("Button") { bridge.cmd("insertButton") }
                Button("Icon…") { bridge.cmd("insertIcon") }
                Button("Question") { bridge.cmd("insertQuestion") }
                Button("Quiz Result") { bridge.cmd("insertResult") }
                Button("Audio…") { bridge.cmd("insertAudio") }
                Button("Narration from Script…") { bridge.cmd("narrationScript") }
                Button("Record Narration…") { bridge.cmd("recordNarration") }
                Divider()
                Button("Slide…") { bridge.cmd("addSlide") }
                    .keyboardShortcut("n", modifiers: [.command, .shift])
            }
            CommandMenu("Arrange") {
                Button("Bring to Front") { bridge.cmd("arrangeFront") }
                    .keyboardShortcut("]", modifiers: [.command, .shift])
                Button("Bring Forward") { bridge.cmd("arrangeForward") }
                    .keyboardShortcut("]", modifiers: .command)
                Button("Send Backward") { bridge.cmd("arrangeBackward") }
                    .keyboardShortcut("[", modifiers: .command)
                Button("Send to Back") { bridge.cmd("arrangeBack") }
                    .keyboardShortcut("[", modifiers: [.command, .shift])
                Divider()
                Menu("Align") {
                    Button("Left") { bridge.cmd("alignLeft") }
                    Button("Center") { bridge.cmd("alignHCenter") }
                    Button("Right") { bridge.cmd("alignRight") }
                    Divider()
                    Button("Top") { bridge.cmd("alignTop") }
                    Button("Middle") { bridge.cmd("alignVMiddle") }
                    Button("Bottom") { bridge.cmd("alignBottom") }
                    Divider()
                    Button("Distribute Horizontally") { bridge.cmd("distributeH") }
                    Button("Distribute Vertically") { bridge.cmd("distributeV") }
                }
                Button("Group") { bridge.cmd("group") }
                    .keyboardShortcut("g", modifiers: .command)
                Button("Ungroup") { bridge.cmd("ungroup") }
                    .keyboardShortcut("g", modifiers: [.command, .shift])
                Button("Lock / Unlock") { bridge.cmd("toggleLock") }
                    .keyboardShortcut("l", modifiers: .command)
                Divider()
                Button("Duplicate") { bridge.cmd("duplicate") }
                    .keyboardShortcut("d", modifiers: .command)
                // No key equivalent — the engine's keydown handler owns the bare
                // Delete key so it can defer to whatever text field is focused.
                Button("Delete Selected") { bridge.cmd("delete") }
            }
            CommandMenu("Course") {
                Button("Course Settings…") { bridge.openCourseSettings() }
                    .keyboardShortcut(",", modifiers: [.command, .shift])
                Button("Variables…") { bridge.cmd("openVariables") }
                Button("AI Settings…") { bridge.cmd("aiSettings") }
                Button("Welcome Screen…") { bridge.openWelcome() }
            }
            CommandGroup(after: .toolbar) {
                Button("Zoom In") { bridge.cmd("zoomIn") }
                    .keyboardShortcut("=", modifiers: [.command])
                Button("Zoom Out") { bridge.cmd("zoomOut") }
                    .keyboardShortcut("-", modifiers: [.command])
                Button("Zoom to Fit") { bridge.cmd("zoomFit") }
                    .keyboardShortcut("0", modifiers: [.command])
                Divider()
                Button("Toggle Slides Panel") { bridge.cmd("toggleRail") }
                Button("Toggle Properties Panel") { bridge.cmd("toggleInspector") }
                Button("Dark Theme") { bridge.cmd("toggleCanvasDark") }
                Divider()
                Button("Preview / Edit") { bridge.cmd("togglePreview") }
                    .keyboardShortcut("p", modifiers: [.command, .shift])
                Button("Accessibility Check") { bridge.cmd("runAudit") }
                Button("Fit Timeline to Content") { bridge.cmd("fitTimeline") }
            }
            CommandGroup(replacing: .help) {
                Button("Keyboard Shortcuts") { bridge.cmd("showShortcuts") }
                    .keyboardShortcut("/", modifiers: .command)
                Button("Show Onboarding") { bridge.cmd("showOnboarding") }
                Divider()
                Button("Report a Problem or Idea…") {
                    // Mosaic is open source: issues and ideas live on GitHub.
                    if let url = URL(string: "https://github.com/toddkedwards/mosaic/issues/new/choose") { NSWorkspace.shared.open(url) }
                }
                Button("Reveal Session Log") { bridge.revealFrictionLog() }
            }
        }
    }
}
