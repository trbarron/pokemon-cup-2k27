"""Builds assets/sprites: every Pokemon in four grays, like the original Game Boy.

  python3 scripts/build-sprites.py <folder>

The folder has two parts:
  gen1/  the Red and Blue sprites from Pokemon Showdown (sprites/gen1rb)
  fan/   56 by 56 sprites in the same style for the Gen 2 and Gen 3 species, already in four grays

Needs Pillow.
"""
import collections
import pathlib
import sys

from PIL import Image

GRAYS = [0, 85, 170, 255]
SIZE = 64


def light(c):
    return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]


def recolor(image):
    """Changes the Super Game Boy colors to grays. A sprite has four colors, and sometimes a stray fifth."""
    image = image.convert("RGBA")
    pixels = [image.getpixel((x, y)) for y in range(image.height) for x in range(image.width)]
    counts = collections.Counter(p[:3] for p in pixels if p[3] > 127)
    main = sorted((c for c, _ in counts.most_common(4)), key=light)
    gray = {c: GRAYS[main.index(min(main, key=lambda m: abs(light(m) - light(c))))] for c in counts}
    out = Image.new("LA", image.size)
    out.putdata([(gray[p[:3]], 255) if p[3] > 127 else (255, 0) for p in pixels])
    return out


def main():
    source, target = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parent.parent / "assets" / "sprites"
    for path in sorted([*source.glob("gen1/*.png"), *source.glob("fan/*.png")]):
        image = Image.open(path)
        image = recolor(image) if path.parent.name == "gen1" else image.convert("LA")
        image = image.crop(image.getchannel("A").getbbox())
        out = Image.new("LA", (SIZE, SIZE), (255, 0))
        out.paste(image, ((SIZE - image.width) // 2, (SIZE - image.height) // 2))
        out.save(target / path.name, optimize=True)


if __name__ == "__main__":
    main()
