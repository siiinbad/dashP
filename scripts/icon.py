"""Regenerate the desktop PNG from resources/icon.svg (requires ImageMagick).

The checked-in PNG is used for normal builds; no image tools are needed to package.
"""
from pathlib import Path
import shutil
import subprocess

root = Path(__file__).resolve().parents[1]
magick = shutil.which("magick") or shutil.which("convert")
if not magick:
    raise SystemExit("Install ImageMagick to regenerate the desktop icon.")

subprocess.run([
    magick,
    "-size", "512x512", "xc:none",
    "-fill", "#0a0a0a", "-draw", "roundrectangle 0,0 511,511 28,28",
    "(", "-background", "none", "-density", "192",
    str(root / "resources/icon.svg"),
    "-trim", "+repage", "-resize", "360x360", "-colorspace", "Gray", ")",
    "-gravity", "center", "-composite",
    "-depth", "8", "PNG32:" + str(root / "resources/icon.png"),
], check=True)
