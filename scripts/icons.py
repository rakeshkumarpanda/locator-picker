"""Generate the extension's PNG icons: a crosshair over a rounded square."""
import sys
from PIL import Image, ImageDraw

out = sys.argv[1]
for size in (16, 32, 48, 128):
    s = size * 8
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, s - 1, s - 1), radius=s // 5, fill=(37, 99, 235, 255))
    c = s // 2
    r = int(s * 0.28)
    w = max(8, s // 14)
    d.ellipse((c - r, c - r, c + r, c + r), outline=(255, 255, 255, 255), width=w)
    arm = int(s * 0.40)
    gap = int(s * 0.12)
    for x0, y0, x1, y1 in (
        (c - arm, c, c - gap, c), (c + gap, c, c + arm, c),
        (c, c - arm, c, c - gap), (c, c + gap, c, c + arm),
    ):
        d.line((x0, y0, x1, y1), fill=(255, 255, 255, 255), width=w)
    dot = max(6, s // 20)
    d.ellipse((c - dot, c - dot, c + dot, c + dot), fill=(255, 255, 255, 255))
    img.resize((size, size), Image.LANCZOS).save(f"{out}/icon{size}.png")
