#!/usr/bin/env bash
set -euo pipefail

ROOT="/home/antigravity/atmosphere"
TOOLCHAIN="/home/antigravity/.cache/ios-toolchain"
SDK="$TOOLCHAIN/iPhoneOS16.5.sdk"
LDID="$TOOLCHAIN/ldid"
BUILD_DIR="$ROOT/build"
APP_BUNDLE="$BUILD_DIR/Payload/Atmosphere.app"
DIST_DIR="$ROOT/dist"

rm -rf "$BUILD_DIR"
mkdir -p "$APP_BUNDLE/www" "$BUILD_DIR/icons" "$DIST_DIR"

echo "[1/6] Generating iOS App Icons..."
python3 "$ROOT/scripts/generate_icons.py" "$BUILD_DIR/icons"

echo "[2/6] Assembling self-contained offline-capable www/index.html..."
python3 - << 'PY'
import base64, pathlib

root = pathlib.Path("/home/antigravity/atmosphere")
icon_b64 = base64.b64encode((root / "build/icons/AppIcon60x60@3x.png").read_bytes()).decode("ascii")

leaflet_css = (root / "node_modules/leaflet/dist/leaflet.css").read_text(encoding="utf-8")
app_css = (root / "src/ui/styles.css").read_text(encoding="utf-8")

js_files = [
    "node_modules/leaflet/dist/leaflet.js",
    "src/core/config.js",
    "src/core/storage.js",
    "src/core/http.js",
    "src/science/bzip2.js",
    "src/science/nexrad_level3.js",
    "src/science/thermodynamics.js",
    "src/science/astronomy.js",
    "src/data/sources.js",
    "src/ui/components.js",
    "src/modules/workspace_observe.js",
    "src/modules/workspace_radar.js",
    "src/modules/workspace_severe.js",
    "src/modules/workspace_science.js",
    "src/modules/workspace_domain.js",
    "src/modules/workspace_research.js",
    "src/ui/app.js",
]

js_blocks = []
for rel in js_files:
    code = (root / rel).read_text(encoding="utf-8")
    # Escape closing script tags if any exist inside string literals
    code = code.replace("</script>", "<\\/script>")
    js_blocks.append(f"/* === {rel} === */\n{code}")

combined_js = "\n\n".join(js_blocks)

html = f"""<!DOCTYPE html>
<html lang="en" data-theme="dark" data-accent="cyan">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="apple-mobile-web-app-title" content="Atmosphere" />
  <title>ATMOSPHERE ULTIMATE — Meteorological Monitoring, Radar &amp; Analysis Workstation</title>
  <meta name="description" content="Professional meteorological workstation featuring live binary NEXRAD Level-3 radar decoding, Flat Rock & Downriver Michigan severe weather desk, Skew-T sounding laboratory, NWP multi-model analysis, hydrology, marine, aviation, space weather, and offline research vault." />
  <link rel="icon" type="image/png" href="data:image/png;base64,{icon_b64}" />
  <link rel="apple-touch-icon" href="data:image/png;base64,{icon_b64}" />
  <style>
{leaflet_css}
{app_css}
  </style>
</head>
<body>
  <div id="app"></div>
  <script>
{combined_js}
  </script>
</body>
</html>
"""

(root / "build/Payload/Atmosphere.app/www/index.html").write_text(html, encoding="utf-8")
(root / "dist/Atmosphere-web.html").write_text(html, encoding="utf-8")
print(f"Assembled standalone index.html ({len(html):,} bytes)")
PY

echo "[3/6] Compiling native arm64 iOS Mach-O executable (UIKit + WebKit + URLSession + UserNotifications + CoreLocation + BackgroundTasks)..."
PATH="$TOOLCHAIN:$PATH" clang \
  -target arm64-apple-ios15.0 \
  -isysroot "$SDK" \
  -fuse-ld=lld \
  -fobjc-arc \
  -O2 \
  -Wl,-rpath,@executable_path/Frameworks \
  -framework Foundation \
  -framework UIKit \
  -framework WebKit \
  -framework CoreGraphics \
  -framework UserNotifications \
  -framework CoreLocation \
  -framework BackgroundTasks \
  "$ROOT/src/ios/main.m" \
  -o "$APP_BUNDLE/Atmosphere"

if command -v llvm-strip-18 >/dev/null 2>&1; then
  llvm-strip-18 "$APP_BUNDLE/Atmosphere" || true
fi

chmod 0755 "$APP_BUNDLE/Atmosphere"
"$LDID" -S"$ROOT/src/ios/Entitlements.plist" "$APP_BUNDLE/Atmosphere"

echo "[4/6] Populating Atmosphere.app bundle & validating Info.plist..."
cp "$ROOT/src/ios/Info.plist" "$APP_BUNDLE/Info.plist"
plistutil -i "$APP_BUNDLE/Info.plist" >/dev/null
printf "APPL????" > "$APP_BUNDLE/PkgInfo"
cp "$BUILD_DIR/icons/AppIcon"*.png "$APP_BUNDLE/"

echo "[5/6] Generating OTA installation manifest template & packaging Atmosphere.ipa..."
cat > "$DIST_DIR/manifest.plist" << 'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>items</key>
  <array>
    <dict>
      <key>assets</key>
      <array>
        <dict>
          <key>kind</key>
          <string>software-package</string>
          <key>url</key>
          <string>https://github.com/relatablestuff526-beep/ATMOSPHERE-ULTIMATE/releases/latest/download/Atmosphere.ipa</string>
        </dict>
      </array>
      <key>metadata</key>
      <dict>
        <key>bundle-identifier</key>
        <string>com.atmosphere.ultimate</string>
        <key>bundle-version</key>
        <string>1.0.0</string>
        <key>kind</key>
        <string>software</string>
        <key>title</key>
        <string>ATMOSPHERE ULTIMATE</string>
      </dict>
    </dict>
  </array>
</dict>
</plist>
PLIST
plistutil -i "$DIST_DIR/manifest.plist" >/dev/null

(
  cd "$BUILD_DIR"
  rm -f "$DIST_DIR/Atmosphere.ipa"
  zip -qr -9 "$DIST_DIR/Atmosphere.ipa" Payload
)

echo "[6/6] Verifying Mach-O arm64 binary, entitlements & IPA archive integrity..."
file "$APP_BUNDLE/Atmosphere"
"$LDID" -e "$APP_BUNDLE/Atmosphere"
unzip -t "$DIST_DIR/Atmosphere.ipa"
unzip -l "$DIST_DIR/Atmosphere.ipa"
ls -lh "$DIST_DIR/Atmosphere.ipa" "$DIST_DIR/Atmosphere-web.html"
sha256sum "$DIST_DIR/Atmosphere.ipa" "$DIST_DIR/Atmosphere-web.html"
