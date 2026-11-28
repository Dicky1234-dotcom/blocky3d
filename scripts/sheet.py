"""Tile out/stills/*.jpg into one labelled contact sheet: python scripts/sheet.py [out/sheet.jpg]"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw
root = Path(__file__).resolve().parent.parent
files = sorted((root / "out" / "stills").glob("[fd]*.jpg"))
W, H, cols = 360, 640, 5
rows = (len(files) + cols - 1) // cols
sheet = Image.new("RGB", (cols * W, rows * H), "black")
d = ImageDraw.Draw(sheet)
for i, f in enumerate(files):
    im = Image.open(f).resize((W, H))
    x, y = (i % cols) * W, (i // cols) * H
    sheet.paste(im, (x, y))
    fr = int(f.stem[1:])
    d.rectangle([x, y, x + 150, y + 28], fill="black")
    d.text((x + 6, y + 6), f"f{fr}  t={fr/60:.2f}s", fill="yellow")
out = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "out" / "sheet.jpg"
sheet.save(out, quality=88)
print(out)
