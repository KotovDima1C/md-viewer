import AppKit
import WebKit
import OSLog
import UniformTypeIdentifiers

@main
@MainActor
enum MDViewerApp {
    static func main() {
        let application = NSApplication.shared
        let delegate = AppDelegate()
        application.delegate = delegate
        application.setActivationPolicy(.regular)
        withExtendedLifetime(delegate) {
            application.run()
        }
    }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, WKScriptMessageHandler {
    private var viewers: [UUID: ViewerWindow] = [:]
    private var openPanel: NSOpenPanel?

    enum Theme: String {
        case dark, light, system

        var appearance: NSAppearance? {
            switch self {
            case .dark: return NSAppearance(named: .darkAqua)
            case .light: return NSAppearance(named: .aqua)
            case .system: return nil
            }
        }
    }

    private(set) var theme = Theme(rawValue: UserDefaults.standard.string(forKey: "themeMode") ?? "") ?? .system

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == ViewerResources.scheme,
              message.frameInfo.securityOrigin.host == "viewer" else { return }
        if message.name == "position", let place = message.body as? [String: Any],
           let viewer = viewers.values.first(where: { $0.window === message.webView?.window }) {
            viewer.rememberPosition(place)
            return
        }
        if message.name == "readerError", let detail = message.body as? String {
            Logger(subsystem: "local.mdviewer.macos", category: "WebKit").error("\(detail.prefix(2000), privacy: .private)")
            return
        }
        if message.name == "copy", let text = message.body as? String {
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(text, forType: .string)
            return
        }
        if message.name == "pageZoom", let direction = message.body as? Int,
           let viewer = viewers.values.first(where: { $0.window === message.webView?.window }) {
            viewer.adjustZoom(direction)
            return
        }
        guard message.name == "theme",
              let value = message.body as? String, let selected = Theme(rawValue: value) else { return }
        theme = selected
        UserDefaults.standard.set(value, forKey: "themeMode")
        NSApp.appearance = selected.appearance
        viewers.values.forEach { $0.updateThemeIndicator(selected) }
    }

    func applicationWillFinishLaunching(_ notification: Notification) {
        NSApp.appearance = theme.appearance
        let mainMenu = NSMenu()
        NSApp.mainMenu = mainMenu

        func menu(_ title: String, items: [NSMenuItem]) {
            let root = NSMenuItem()
            mainMenu.addItem(root)
            let submenu = NSMenu(title: title)
            root.submenu = submenu
            items.forEach(submenu.addItem)
        }

        menu("MD Viewer", items: [
            NSMenuItem(title: "Завершить MD Viewer", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        ])
        let open = NSMenuItem(title: "Открыть…", action: #selector(chooseDocument), keyEquivalent: "o")
        open.target = self
        menu("Файл", items: [
            open,
            NSMenuItem(title: "Закрыть", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        ])
        menu("Документ", items: [
            NSMenuItem(title: "Перечитать", action: #selector(ViewerWindow.refresh), keyEquivalent: "r"),
            NSMenuItem(title: "Открыть в TextEdit", action: #selector(ViewerWindow.editDocument), keyEquivalent: "e"),
            NSMenuItem(title: "Найти…", action: #selector(ViewerWindow.search), keyEquivalent: "f"),
            NSMenuItem(title: "Найти далее", action: #selector(ViewerWindow.findNext), keyEquivalent: "g"),
            NSMenuItem(title: "Назад", action: #selector(ViewerWindow.back), keyEquivalent: "["),
            NSMenuItem(title: "Вперёд", action: #selector(ViewerWindow.forward), keyEquivalent: "]"),
            NSMenuItem(title: "Увеличить", action: #selector(ViewerWindow.zoomIn), keyEquivalent: "="),
            NSMenuItem(title: "Уменьшить", action: #selector(ViewerWindow.zoomOut), keyEquivalent: "-"),
            NSMenuItem(title: "Исходный масштаб", action: #selector(ViewerWindow.resetZoom), keyEquivalent: "0"),
            NSMenuItem(title: "Печать…", action: #selector(ViewerWindow.printDocument), keyEquivalent: "p")
        ])
        menu("Правка", items: [
            NSMenuItem(title: "Копировать", action: #selector(NSText.copy(_:)), keyEquivalent: "c"),
            NSMenuItem(title: "Выбрать всё", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        ])
    }

    func application(_ application: NSApplication, open urls: [URL]) {
        urls.forEach(openDocument)
    }

    func applicationOpenUntitledFile(_ sender: NSApplication) -> Bool {
        chooseDocument()
        return true
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        if !hasVisibleWindows { chooseDocument() }
        return true
    }

    @objc private func chooseDocument() {
        guard openPanel == nil else { return }
        let panel = NSOpenPanel()
        panel.title = "Открыть Markdown"
        panel.allowedContentTypes = MarkdownFile.extensions.compactMap { UTType(filenameExtension: $0) }
        panel.allowsMultipleSelection = true
        openPanel = panel
        panel.begin { [weak self] result in
            self?.openPanel = nil
            if result == .OK { panel.urls.forEach { self?.openDocument($0) } }
        }
        NSApp.activate()
    }

    private func openDocument(_ url: URL) {
        guard MarkdownFile.supports(url) else {
            let alert = NSAlert()
            alert.messageText = "Файл не является документом Markdown"
            alert.informativeText = url.lastPathComponent
            alert.runModal()
            return
        }
        let id = UUID()
        let viewer = ViewerWindow(document: url, app: self) { [weak self] in
            self?.viewers.removeValue(forKey: id)
        }
        viewers[id] = viewer
        viewer.showWindow(nil)
        NSApp.activate()
    }
}
