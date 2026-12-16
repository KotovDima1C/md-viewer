import Foundation
import ImageIO
import UniformTypeIdentifiers
import WebKit

@MainActor
final class ViewerResources: NSObject, WKURLSchemeHandler {
    static let scheme = "mdviewer"
    static let pageURL = URL(string: "mdviewer://viewer/index.html")!

    var directory: URL
    private var requests: [ObjectIdentifier: Task<Void, Never>] = [:]

    let root: URL

    init(document: URL) {
        directory = document.deletingLastPathComponent().resolvingSymlinksInPath()
        root = directory
    }

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        guard let url = task.request.url, (task.request.httpMethod ?? "GET") == "GET" else {
            task.didFailWithError(URLError(.badURL))
            return
        }
        let id = ObjectIdentifier(task as AnyObject)
        let directory = directory
        let root = root
        let read = Task.detached { try Self.resource(at: url, directory: directory, root: root) }
        requests[id] = Task { [weak self] in
            let result = await read.result
            guard self?.requests.removeValue(forKey: id) != nil else { return }
            switch result {
            case let .success((data, mime)):
                let response = URLResponse(
                    url: url,
                    mimeType: mime,
                    expectedContentLength: data.count,
                    textEncodingName: mime.hasPrefix("text/") ? "utf-8" : nil
                )
                task.didReceive(response)
                task.didReceive(data)
                task.didFinish()
            case let .failure(error):
                task.didFailWithError(error)
            }
        }
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {
        requests.removeValue(forKey: ObjectIdentifier(task as AnyObject))?.cancel()
    }

    private nonisolated static func resource(at url: URL, directory: URL, root: URL) throws -> (Data, String) {
        if url.host == "viewer" {
            let name = url.lastPathComponent
            let types = [
                "index.html": "text/html",
                "highlight.css": "text/css",
                "highlight.js": "text/javascript",
                "controls.css": "text/css",
                "controls.js": "text/javascript",
                "style.css": "text/css",
                "preview.css": "text/css",
                "markdown-it.min.js": "text/javascript",
                "reader.js": "text/javascript",
                "footnotes.js": "text/javascript",
                "preview.js": "text/javascript",
                "mermaid.js": "text/javascript"
            ]
            guard url.path == "/\(name)", let type = types[name],
                  let file = Bundle.main.url(forResource: name, withExtension: nil, subdirectory: "Web") else {
                throw URLError(.resourceUnavailable)
            }
            return (try Data(contentsOf: file), type)
        }

        guard url.host == "image",
              let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
              let reference = components.queryItems?.first(where: { $0.name == "path" })?.value,
              let relative = URLComponents(string: reference), relative.scheme == nil, relative.host == nil else {
            throw URLError(.badURL)
        }
        let encodedPath = String(reference.prefix { $0 != "?" && $0 != "#" })
        guard let path = encodedPath.removingPercentEncoding, !path.isEmpty,
              !path.hasPrefix("/"), !path.hasPrefix("\\"), !path.contains("\0") else {
            throw URLError(.badURL)
        }
        let file = directory.appendingPathComponent(path).resolvingSymlinksInPath().standardizedFileURL
        let formats: [String: (type: UTType, mime: String)] = [
            "png": (.png, "image/png"),
            "jpg": (.jpeg, "image/jpeg"),
            "jpeg": (.jpeg, "image/jpeg"),
            "gif": (.gif, "image/gif"),
            "webp": (.webP, "image/webp")
        ]
        guard file.pathComponents.starts(with: root.pathComponents),
              try file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true,
              let format = formats[file.pathExtension.lowercased()] else {
            throw URLError(.noPermissionsToReadFile)
        }
        let data = try Data(contentsOf: file)
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let identifier = CGImageSourceGetType(source), (identifier as String) == format.type.identifier else {
            throw URLError(.cannotDecodeContentData)
        }
        return (data, format.mime)
    }
}
