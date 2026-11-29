import Foundation

enum MarkdownFile {
    static let extensions = ["md", "markdown", "mdown", "mkd", "mkdn", "mdwn"]

    static func supports(_ url: URL) -> Bool {
        url.isFileURL && extensions.contains(url.pathExtension.lowercased())
    }

    static func read(_ url: URL) throws -> String {
        let data = try Data(contentsOf: url)
        guard var text = String(data: data, encoding: .utf8) else {
            throw CocoaError(.fileReadInapplicableStringEncoding, userInfo: [NSURLErrorKey: url])
        }
        if text.unicodeScalars.first?.value == 0xFEFF { text.unicodeScalars.removeFirst() }
        return text
    }
}
