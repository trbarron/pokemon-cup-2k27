"""Builds assets/sprites: every Pokemon in four grays, like the original Game Boy.

  python3 scripts/build-sprites.py <folder with gen1/, gen2/ and gen3/ PNG files from Pokemon Showdown>

Gen 1 species use the Red and Blue sprites. Gen 2 species use the Game Boy Color sprites. Those have
four tones already, so only the colors change. Gen 3 species never had Game Boy sprites, so their
many colors are grouped into four tones, and they get a black outline. Needs Pillow.
"""
import collections
import pathlib
import sys

from PIL import Image

GRAYS = [0, 85, 170, 255]
SIZE = 64


def light(c):
    return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]


def four_tones(counts):
    """Maps each color to one of four tones: weighted k-means on brightness."""
    colors = sorted(counts, key=light)
    if len(colors) <= 4:
        return {c: GRAYS[round(i * 3 / max(1, len(colors) - 1))] for i, c in enumerate(colors)}
    lo, hi = light(colors[0]), light(colors[-1])
    centers = [lo + (hi - lo) * i / 3 for i in range(4)]
    for _ in range(50):
        groups = collections.defaultdict(list)
        for c in colors:
            groups[min(range(4), key=lambda i: abs(light(c) - centers[i]))].append(c)
        centers = [sum(light(c) * counts[c] for c in groups[i]) / sum(counts[c] for c in groups[i]) if groups[i] else centers[i] for i in range(4)]
    return {c: GRAYS[min(range(4), key=lambda i: abs(light(c) - centers[i]))] for c in colors}


def convert(path, outline=False):
    image = Image.open(path).convert("RGBA")
    image = image.crop(image.getchannel("A").getbbox())
    pixels = [image.getpixel((x, y)) for y in range(image.height) for x in range(image.width)]
    counts = collections.Counter(p[:3] for p in pixels if p[3] > 127)
    # Two colors that are almost the same are one tone.
    merged = {}
    for c in sorted(counts, key=lambda c: -counts[c]):
        merged[c] = next((m for m in set(merged.values()) if abs(light(m) - light(c)) < 14 and counts[c] < 40), c)
    totals = collections.Counter()
    for c, n in counts.items():
        totals[merged[c]] += n
    tones = four_tones(totals)
    out = Image.new("LA", (SIZE, SIZE), (255, 0))
    left, top = (SIZE - image.width) // 2, (SIZE - image.height) // 2
    for i, p in enumerate(pixels):
        if p[3] > 127:
            out.putpixel((left + i % image.width, top + i // image.width), (tones[merged[p[:3]]], 255))
    if outline:  # Game Boy sprites have a black edge; Gen 3 sprites have a colored one
        clear = lambda x, y: not (0 <= x < SIZE and 0 <= y < SIZE) or out.getpixel((x, y))[1] == 0
        edge = [(x, y) for x in range(SIZE) for y in range(SIZE) if not clear(x, y)
                and (clear(x - 1, y) or clear(x + 1, y) or clear(x, y - 1) or clear(x, y + 1))]
        for at in edge:
            out.putpixel(at, (0, 255))
    return out


def main():
    source, target = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parent.parent / "assets" / "sprites"
    for path in sorted(source.glob("gen*/*.png")):
        convert(path, outline=path.parent.name == "gen3").save(target / path.name, optimize=True)


if __name__ == "__main__":
    main()
