"""Zip the blocky3d project for Kaggle / Colab (no node_modules, no renders).

    python cloud/pack.py   ->  cloud/blocky3d_project.zip

Upload that zip as a Kaggle Dataset (or to Colab), then run cloud/blocky3d_render.ipynb.
"""
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "cloud" / "blocky3d_project.zip"
FILES = ["package.json", "package-lock.json", "tsconfig.json", "remotion.config.ts"]
DIRS = ["src", "scripts", "public"]

if not (ROOT / "public" / "beat.wav").exists():
    raise SystemExit("public/beat.wav is missing - run `python scripts/make_beat.py` first")

with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
    for f in FILES:
        z.write(ROOT / f, f)
    for d in DIRS:
        for p in sorted((ROOT / d).rglob("*")):
            if p.is_file() and "__pycache__" not in p.parts:
                z.write(p, p.relative_to(ROOT).as_posix())
    names = z.namelist()

print(f"{OUT}  ({OUT.stat().st_size / 1e6:.1f} MB, {len(names)} files)")
