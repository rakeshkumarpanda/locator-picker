"""Small promo tile (440x280) for the Chrome Web Store."""
import sys
from PIL import Image, ImageDraw, ImageFont

icon_path, out = sys.argv[1], sys.argv[2]
W, H = 440, 280
img = Image.new("RGB", (W, H), (30, 58, 138))
d = ImageDraw.Draw(img)
for y in range(H):  # vertical gradient
    t = y / H
    d.line([(0, y), (W, y)], fill=(int(30 + 7 * t), int(58 + 41 * t), int(138 + 97 * t)))
icon = Image.open(icon_path).convert("RGBA").resize((88, 88), Image.LANCZOS)
img.paste(icon, (32, 40), icon)

def font(size, bold=False):
    for name in (["DejaVuSans-Bold.ttf"] if bold else ["DejaVuSans.ttf"]):
        try:
            return ImageFont.truetype(f"/usr/share/fonts/truetype/dejavu/{name}", size)
        except OSError:
            pass
    return ImageFont.load_default()

d.text((136, 52), "Locator Picker", font=font(30, True), fill="white")
d.text((136, 94), "Selenium + Playwright", font=font(17), fill=(219, 234, 254))
lines = ["Hover any element. Copy a unique locator.", "Java, Python, JS/TS. Free."]
for i, line in enumerate(lines):
    d.text((32, 168 + i * 28), line, font=font(17), fill="white")
d.rounded_rectangle((32, 232, 214, 258), radius=8, fill=(255, 255, 255))
d.text((44, 236), 'page.getByRole(...)', font=font(14), fill=(30, 58, 138))
img.save(out)
