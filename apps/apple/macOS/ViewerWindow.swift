import AppKit
import WebKit

@MainActor
final class ViewerWindow: NSWindowController, NSWindowDelegate, WKNavigationDelegate {
    private weak var app: AppDelegate?
    private let webView: WKWebView
    private struct Entry {
        let url: URL
        var position: Double = 0
        var heading = ""
        var offset: Double = 0
        var anchor: String?
        private var preferenceKey: String { "readingPosition:" + url.standardizedFileURL.resolvingSymlinksInPath().path }

        init(url: URL, anchor: String? = nil) {
            self.url = url
            self.anchor = anchor
            if let saved = UserDefaults.standard.dictionary(forKey: preferenceKey) {
                position = saved["y"] as? Double ?? 0
                heading = saved["heading"] as? String ?? ""
                offset = saved["offset"] as? Double ?? 0
            }
        }

        mutating func remember(_ place: [String: Any]) {
            guard let y = place["y"] as? Double, let h = place["heading"] as? String,
                  let dy = place["offset"] as? Double, y.isFinite, dy.isFinite else { return }
            position = y
            heading = h
            offset = dy
            UserDefaults.standard.set(["y": y, "heading": h, "offset": dy], forKey: preferenceKey)
        }
    }
    private var history: [Entry]
    private var index = 0
    private var currentURL: URL { history[index].url }
    private let resources: ViewerResources
    private var navigation: WKNavigation?
    private var watchers: [DispatchSourceFileSystemObject] = []
    private var pendingReload: DispatchWorkItem?
    private var signature: String?
    private var query = ""
    private var transition = 0
    private var pageID = UUID().uuidString
    private let onClose: () -> Void
    private var renderTask: Task<Void, Never>?

    init(document: URL, app: AppDelegate, onClose: @escaping () -> Void) {
        self.app = app
        self.onClose = onClose
        history = [Entry(url: document)]
        resources = ViewerResources(document: document)

        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(app, name: "theme")
        configuration.websiteDataStore = .nonPersistent()
        configuration.userContentController.add(app, name: "readerError")
        configuration.userContentController.add(app, name: "position")
        configuration.userContentController.add(app, name: "copy")
        configuration.userContentController.add(app, name: "pageZoom")
        configuration.setURLSchemeHandler(resources, forURLScheme: ViewerResources.scheme)
        webView = DocumentWebView(frame: .zero, configuration: configuration)

        let window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 940, height: 720),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        super.init(window: window)
        window.title = document.lastPathComponent
        window.representedURL = document
        window.contentView = webView
        window.minSize = NSSize(width: 360, height: 240)
        window.delegate = self
        if !window.setFrameUsingName("Reader") { window.center() }
        window.setFrameAutosaveName("Reader")
        (webView as? DocumentWebView)?.openDropped = { [weak app] url in app?.application(NSApp, open: [url]) }
        (webView as? DocumentWebView)?.closeDocument = { [weak window] in window?.performClose(nil) }
        webView.registerForDraggedTypes([.fileURL])
        webView.navigationDelegate = self
        loadPage()

    }

    func rememberPosition(_ place: [String: Any]) {
        guard place["page"] as? String == pageID else { return }
        history[index].remember(place)
    }

    func updateThemeIndicator(_ theme: AppDelegate.Theme) {
        webView.callAsyncJavaScript("window.setThemeIndicator?.(mode)", arguments: ["mode": theme.rawValue],
                                    in: nil, in: .page, completionHandler: nil)
    }

    required init?(coder: NSCoder) { nil }

    func windowWillClose(_ notification: Notification) {
        renderTask?.cancel()
        stopWatching()
        transition += 1
        webView.stopLoading()
        onClose()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard navigation === self.navigation else { return }
        if let app { updateThemeIndicator(app.theme) }
        let entry = history[index]
        let page = pageID
        renderTask = Task {
            do {
                let markdown = try await Task.detached { try MarkdownFile.read(entry.url) }.value
                try Task.checkCancellation()
                _ = try await webView.callAsyncJavaScript(
                    "await window.renderMarkdown(markdown); await window.restorePosition(anchor, heading, offset, y, page)",
                    arguments: ["markdown": markdown, "anchor": entry.anchor ?? "", "y": entry.position, "heading": entry.heading, "page": page, "offset": entry.offset],
                    in: nil, contentWorld: .page)
            } catch where !Task.isCancelled {
                showError(error)
            } catch { }
        }
    }

    private func fileSignature() -> String? {
        guard let attributes = try? FileManager.default.attributesOfItem(atPath: currentURL.path),
              let date = attributes[.modificationDate] as? Date else { return nil }
        return "\(date.timeIntervalSinceReferenceDate)/\(attributes[.size] ?? 0)/\(attributes[.systemFileNumber] ?? 0)"
    }

    private func stopWatching() {
        watchers.forEach { $0.cancel() }
        watchers.removeAll()
        pendingReload?.cancel()
    }

    private func watchFile() {
        stopWatching()
        for url in [currentURL, currentURL.deletingLastPathComponent()] {
            let descriptor = Darwin.open(url.path, O_EVTONLY)
            guard descriptor >= 0 else { continue }
            let watcher = DispatchSource.makeFileSystemObjectSource(fileDescriptor: descriptor,
                eventMask: [.write, .extend, .rename, .delete, .attrib], queue: .main)
            watcher.setCancelHandler { Darwin.close(descriptor) }
            watcher.setEventHandler { [weak self] in
                guard let self else { return }
                self.pendingReload?.cancel()
                let update = DispatchWorkItem { [weak self] in
                    guard let self else { return }
                    let current = self.fileSignature()
                    if current != self.signature {
                        self.signature = current
                        if current != nil { self.refresh() }
                    }
                }
                self.pendingReload = update
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.15, execute: update)
            }
            watchers.append(watcher)
            watcher.resume()
        }
    }

    private func loadPage() {
        pageID = UUID().uuidString
        renderTask?.cancel()
        resources.directory = currentURL.deletingLastPathComponent().resolvingSymlinksInPath()
        window?.title = currentURL.lastPathComponent
        window?.representedURL = currentURL
        watchFile()
        signature = fileSignature()
        navigation = webView.load(URLRequest(url: ViewerResources.pageURL))
    }

    private func visit(_ destination: URL? = nil, anchor: String? = nil, offset: Int = 0) {
        guard history.indices.contains(index + offset) else { return }
        transition += 1
        let ticket = transition
        webView.evaluateJavaScript("window.savedReadingPosition?.()") { [weak self] value, _ in
            guard let self, ticket == self.transition else { return }
            if let place = value as? [String: Any] {
                self.rememberPosition(place)
            }
            self.history[self.index].anchor = nil
            if let destination {
                self.history.removeSubrange((self.index + 1)..<self.history.count)
                self.history.append(Entry(url: destination, anchor: anchor))
                self.index += 1
            } else {
                self.index += offset
            }
            self.loadPage()
        }
    }

    @objc func back() { visit(offset: -1) }
    @objc func forward() { visit(offset: 1) }
    @objc func refresh() { visit() }
    @objc func zoomIn() { adjustZoom(1) }
    @objc func zoomOut() { adjustZoom(-1) }
    @objc func resetZoom() { webView.pageZoom = 1 }
    func adjustZoom(_ direction: Int) {
        webView.pageZoom = min(4, max(0.25, webView.pageZoom * (direction > 0 ? 1.2 : 1 / 1.2)))
    }
    @objc func printDocument() {
        guard let window else { return }
        webView.printOperation(with: .shared).runModal(for: window, delegate: nil, didRun: nil, contextInfo: nil)
    }
    @objc func editDocument() {
        guard let editor = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.apple.TextEdit") else { return }
        NSWorkspace.shared.open([currentURL], withApplicationAt: editor, configuration: NSWorkspace.OpenConfiguration(), completionHandler: nil)
    }
    @objc func search() {
        guard let window else { return }
        let alert = NSAlert()
        alert.messageText = "Найти в документе"
        let field = NSSearchField(frame: NSRect(x: 0, y: 0, width: 260, height: 24))
        field.stringValue = query
        alert.accessoryView = field
        alert.addButton(withTitle: "Найти")
        alert.addButton(withTitle: "Отмена")
        alert.window.initialFirstResponder = field
        alert.beginSheetModal(for: window) { response in
            guard response == .alertFirstButtonReturn else { return }
            self.query = field.stringValue
            self.findNext()
        }
    }
    @objc func findNext() {
        guard !query.isEmpty else { search(); return }
        webView.find(query, configuration: WKFindConfiguration()) { if !$0.matchFound { NSSound.beep() } }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { showError(error) }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        if url.scheme == ViewerResources.scheme, url.host == ViewerResources.pageURL.host,
           url.path == ViewerResources.pageURL.path, action.targetFrame?.isMainFrame == true {
            return .allow
        }
        if action.navigationType == .linkActivated, url.scheme == "mdviewer", url.host == "local",
           let raw = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first?.value,
           let target = URL(string: raw, relativeTo: currentURL)?.absoluteURL, target.isFileURL {
            let file = URL(fileURLWithPath: target.path).resolvingSymlinksInPath().standardizedFileURL
            if file.pathComponents.starts(with: resources.root.pathComponents), FileManager.default.isReadableFile(atPath: file.path) {
                if MarkdownFile.supports(file) { visit(file, anchor: target.fragment?.removingPercentEncoding) }
                else if ["pdf", "docx", "txt"].contains(file.pathExtension.lowercased()) { NSWorkspace.shared.open(file) }
            } else { showError(CocoaError(.fileReadNoPermission)) }
            return .cancel
        }
        if action.navigationType == .linkActivated, ["https", "http", "mailto"].contains(url.scheme ?? "") {
            NSWorkspace.shared.open(url)
        }
        return .cancel
    }

    private func showError(_ error: Error) {
        guard let window, window.isVisible else { return }
        let alert = NSAlert()
        alert.messageText = "Не удалось открыть документ"
        alert.informativeText = error.localizedDescription
        alert.beginSheetModal(for: window)
    }
}

private final class DocumentWebView: WKWebView {
    var openDropped: ((URL) -> Void)?
    var closeDocument: (() -> Void)?

    private func files(_ sender: NSDraggingInfo) -> [URL] {
        let urls = sender.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL] ?? []
        return urls.filter(MarkdownFile.supports)
    }
    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        files(sender).isEmpty ? super.draggingEntered(sender) : .copy
    }
    override func prepareForDragOperation(_ sender: NSDraggingInfo) -> Bool {
        !files(sender).isEmpty || super.prepareForDragOperation(sender)
    }
    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        let urls = files(sender)
        guard !urls.isEmpty else { return super.performDragOperation(sender) }
        urls.forEach { openDropped?($0) }
        return true
    }
    override func cancelOperation(_ sender: Any?) { closeDocument?() }
    override func keyDown(with event: NSEvent) {
        if event.keyCode == 53 { closeDocument?() } else { super.keyDown(with: event) }
    }
}
