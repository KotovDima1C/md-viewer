// swift-tools-version:5.9
// MD Viewer для macOS. Собирается без Xcode-проекта: apps/apple/build.sh
// (на GitHub — .github/workflows/macos.yml). Позже сюда же добавится iOS.
import PackageDescription

let package = Package(
    name: "MDViewer",
    platforms: [.macOS(.v14)],
    targets: [
        .executableTarget(
            name: "MDViewer",
            path: "macOS",
            exclude: ["Info.plist"]
        )
    ]
)
