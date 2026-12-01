#!/usr/bin/env python3
"""Generate the Mosaic app icon: frosted mosaic tiles on a brand-blue squircle.
Renders at 2x then downscales for crisp edges. Run from app/icon/."""
from PIL import Image, ImageDraw

S = 2048  # supersample, downscaled to 1024 at the end

img = Image.new("RGBA", (S, S), (0, 0, 0, 0))

# --- brand-blue vertical gradient ---
grad = Image.new("RGB", (S, S))
gd = ImageDraw.Draw(grad)
top = (0x4F, 0x7A, 0xF7)   # lighter blue
bot = (0x22, 0x40, 0xB6)   # deeper blue
for y in range(S):
    t = y / (S - 1)
    gd.line([(0, y), (S, y)], fill=(
        int(top[0] + (bot[0] - top[0]) * t),
        int(top[1] + (bot[1] - top[1]) * t),
        int(top[2] + (bot[2] - top[2]) * t),
    ))

# --- rounded-rect (macOS squircle-ish) mask with a small transparent margin ---
margin = int(S * 0.07)
radius = int(S * 0.225)
mask = Image.new("L", (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle(
    [margin, margin, S - margin, S - margin], radius=radius, fill=255)
img.paste(grad, (0, 0), mask)

# --- 3x3 frosted mosaic tiles, brighter toward the center ---
d = ImageDraw.Draw(img)
area = int(S * 0.21)
gap = int(S * 0.035)
x0, y0, x1 = area, area, S - area
cell = ((x1 - x0) - 2 * gap) / 3
trad = int(cell * 0.18)

W   = (255, 255, 255, 255)
W2  = (255, 255, 255, 150)
W3  = (255, 255, 255, 95)
pattern = [
    [W3, W2, W3],
    [W2, W,  W2],
    [W3, W2, W3],
]
for r in range(3):
    for c in range(3):
        cx0 = x0 + c * (cell + gap)
        cy0 = y0 + r * (cell + gap)
        d.rounded_rectangle([cx0, cy0, cx0 + cell, cy0 + cell], radius=trad, fill=pattern[r][c])

img.resize((1024, 1024), Image.LANCZOS).save("icon_1024.png")
print("wrote icon_1024.png")
