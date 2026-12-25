#!/bin/sh
# Archive a signed Release build and upload it to App Store Connect (TestFlight).
# Uses the Apple account signed in to Xcode. Build number = UTC timestamp, so every upload is unique.
set -eu
cd "$(dirname "$0")/.."
OUT=build
BUILD_NUMBER="${BUILD_NUMBER:-$(date -u +%Y%m%d%H%M)}"
rm -rf "$OUT/GGCoder.xcarchive" "$OUT/export"
mkdir -p "$OUT"
cat > "$OUT/ExportOptions.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key><string>app-store-connect</string>
	<key>destination</key><string>upload</string>
	<key>teamID</key><string>396M7LY29W</string>
	<key>signingStyle</key><string>automatic</string>
	<key>uploadSymbols</key><true/>
	<key>manageAppVersionAndBuildNumber</key><false/>
</dict>
</plist>
PLIST
echo "Archiving build ${BUILD_NUMBER}…"
xcodebuild -project ios/NitroUI.xcodeproj -scheme NitroUI -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$OUT/GGCoder.xcarchive" \
  -allowProvisioningUpdates CURRENT_PROJECT_VERSION="$BUILD_NUMBER" archive > "$OUT/archive.log" 2>&1 \
  || { tail -40 "$OUT/archive.log"; exit 1; }
echo "Uploading to App Store Connect…"
xcodebuild -exportArchive -archivePath "$OUT/GGCoder.xcarchive" \
  -exportOptionsPlist "$OUT/ExportOptions.plist" -exportPath "$OUT/export" -allowProvisioningUpdates
echo "Uploaded build $BUILD_NUMBER. It appears in TestFlight after Apple finishes processing (about 5–15 min)."
