# Sync the native mobile artwork, not the padded macOS tile.
# Run: python3 scripts/gen-app-icon.py /path/to/gg-framework/gg-app/src-tauri/icons
from pathlib import Path
from shutil import copyfile
import sys

app = Path(__file__).resolve().parents[1]
icons = Path(sys.argv[1])
res = app / 'android/app/src/main/res'
files = {icons / 'ios/AppIcon-512@2x.png': app / 'ios/NitroUI/Assets.xcassets/AppIcon.appiconset/icon-1024.png'}
for name in ['mipmap-anydpi-v26/ic_launcher.xml', 'values/ic_launcher_background.xml']:
    files[icons / 'android' / name] = res / name
for density in ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']:
    name = f'mipmap-{density}/ic_launcher_foreground.png'
    files[icons / 'android' / name] = res / name

for src in files:
    if not src.is_file():
        sys.exit(f'Missing desktop asset: {src}')
for src, dst in files.items():
    dst.parent.mkdir(parents=True, exist_ok=True)
    copyfile(src, dst)
