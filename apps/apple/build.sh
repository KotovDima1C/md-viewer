#!/bin/bash
# Собирает «MD Viewer.app» для macOS (Apple Silicon + Intel) и архив dist/md-viewer-macos.zip.
# Запускается на Mac или на GitHub (.github/workflows/macos.yml): ./apps/apple/build.sh
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
version="$(tr -d '[:space:]' < "$root/VERSION")"   # один номер версии на все платформы
dist="$root/dist"
app="$dist/MD Viewer.app"

echo "MD Viewer $version for macOS"
cd "$here"
swift build -c release --arch arm64 --arch x86_64
bin="$(swift build -c release --arch arm64 --arch x86_64 --show-bin-path)/MDViewer"

rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources/Web"
cp "$bin" "$app/Contents/MacOS/MDViewer"
cp "$here/Resources/AppIcon.icns" "$app/Contents/Resources/"

# Страница: своя часть для Apple + общие библиотеки из core/vendor
cp "$here"/Web/* "$app/Contents/Resources/Web/"
cp "$root/core/controls.js" "$root/core/controls.css" "$app/Contents/Resources/Web/"
for f in markdown-it.min.js highlight.js highlight.css mermaid.js; do
  cp "$root/core/vendor/$f" "$app/Contents/Resources/Web/"
done
cp "$root/LICENSE" "$root/THIRD-PARTY-NOTICES.txt" "$app/Contents/Resources/"

# Info.plist: подставляем то, что обычно подставляет Xcode
sed -e "s/\$(EXECUTABLE_NAME)/MDViewer/" \
    -e "s/\$(PRODUCT_BUNDLE_IDENTIFIER)/io.github.kotovdima1c.mdviewer/" \
    -e "s/\$(MACOSX_DEPLOYMENT_TARGET)/14.0/" \
    "$here/macOS/Info.plist" > "$app/Contents/Info.plist"
plutil -replace CFBundleShortVersionString -string "$version" "$app/Contents/Info.plist"
plutil -replace CFBundleVersion -string "$version" "$app/Contents/Info.plist"
plutil -lint "$app/Contents/Info.plist"

# Подпись «для себя» (ad-hoc): без неё Apple Silicon не запускает программу вовсе.
# Сертификата Apple нет, поэтому при первом запуске macOS попросит разрешить запуск.
codesign --force --deep --sign - "$app"

mkdir -p "$dist"
rm -f "$dist/md-viewer-macos.zip" "$dist/md-viewer-$version-macos.zip"
ditto -c -k --keepParent "$app" "$dist/md-viewer-$version-macos.zip"
cp "$dist/md-viewer-$version-macos.zip" "$dist/md-viewer-macos.zip"
echo "Release: $dist/md-viewer-$version-macos.zip"
