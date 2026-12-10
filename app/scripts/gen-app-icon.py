# The app icon: a critter so close it fills the whole canvas, so only its dots and eyes show.
# Same dot drawing as src/ui/dot-critter.ts (bead highlights, top-left gloss, a catchlight per eye).
# Run: python3 scripts/gen-app-icon.py [tint] [out.png]
import sys
from PIL import Image, ImageDraw

TINT = sys.argv[1] if len(sys.argv) > 1 else '#5aa9ff'  # sky
OUT = sys.argv[2] if len(sys.argv) > 2 else 'ios/NitroUI/Assets.xcassets/AppIcon.appiconset/icon-1024.png'
SIZE, SS = 1024, 4
N = 10
BG = (24, 25, 28)
# Two 2 × 2 eyes, two dots apart, a little above the middle: the critters' own proportions.
EYES = [(2, 3), (6, 3)]
EW = EH = 2

def tone(hex_, i):
    n = int(hex_[1:7], 16)
    k = min(i, 1)
    w = min(0.55, (i - 1) * 1.4) if i > 1 else 0
    return tuple(round(v * k + (255 - v * k) * w) for v in ((n >> 16) & 255, (n >> 8) & 255, n & 255))

def eye(gx, gy):
    for ex, ey in EYES:
        if ex <= gx < ex + EW and ey <= gy < ey + EH:
            return 2 if (gx, gy) == (ex, ey) else 1
    return 0

W = SIZE * SS
cell = W / N
rad = cell * 0.42
img = Image.new('RGB', (W, W), BG)
d = ImageDraw.Draw(img)
def dot(x, y, r, c):
    d.ellipse((x - r, y - r, x + r, y + r), fill=c)

for gy in range(N):
    for gx in range(N):
        x, y = (gx + 0.5) * cell, (gy + 0.5) * cell
        e = eye(gx, gy)
        if e == 2:
            dot(x, y, rad * 0.62, tone(TINT, 1.7))
        if e:
            continue
        i = 1.08 - 0.22 * (gx + gy) / (2 * N)
        dot(x, y, rad, tone(TINT, i))
        dot(x - rad * 0.32, y - rad * 0.32, rad * 0.38, tone(TINT, max(i, 0.9) * 1.32))

img.resize((SIZE, SIZE), Image.LANCZOS).save(OUT)
