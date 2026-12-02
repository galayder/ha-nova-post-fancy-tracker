#!/usr/bin/env python3
"""Draws the integration's icon: Nova Poshta's mark, four arrows that leave a
Cyrillic Н between them, each arrow a solid red block, seen from the camera of
the tracker's pictures (scripts/art-to-rml.py). The mark stands, face to the left, as
on the truck's side; its thickness runs away to the upper right, lit from
above, no shadow. The blocks are thinner than the gaps are wide, so the Н stays open.
(LYING = True lays the mark face up instead: the Н is then upright and
symmetric, but the view is not the pictures' own.)

    python3 scripts/brand-icon.py    # writes custom_components/nova_post_fancy_tracker/brand/

The arrows are the logo's own paths (src/assets/Nova_Poshta_2014_logo.svg).
Home Assistant shows brand/icon.png (256) and brand/icon@2x.png (512) for a
custom integration; logo.png is the same picture.
"""

import math
import re
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).parents[1]
SVG = ROOT / "src/assets/Nova_Poshta_2014_logo.svg"
BRAND = ROOT / "custom_components/nova_post_fancy_tracker/brand"
MARK_PATHS = range(14, 18)  # in the file, the last four paths are the mark
ACROSS, DOWN = math.cos(math.radians(30)), 0.5
FACE, FACE_LOW, TOP, SIDE = (0xE2, 0x3D, 0x32), (0xCB, 0x30, 0x27), (0xF4, 0x76, 0x6B), (0x9A, 0x22, 0x1A)
THICK = 0.17  # the blocks' thickness; the mark is 2 tall
GAPS = 0.91  # how far from the middle the arrows sit, against the logo's 1
LYING = False  # the mark lies on the ground, face up; False: it stands, face to the left
SIZE, OVERSAMPLE = 512, 4

Point = tuple[float, float]


def contour(d: str) -> list[Point]:
    """One closed path (relative m, l, c, z, as Inkscape wrote them) as a polygon, its curves in short steps."""
    tokens = re.findall(r"[mclzMCLZ]|-?\d*\.?\d+(?:e-?\d+)?", d)
    points: list[Point] = []
    index, command, at = 0, "", (0.0, 0.0)
    while index < len(tokens):
        if tokens[index].isalpha():
            command = tokens[index]
            index += 1
            if command in "zZ":
                continue
        if command in "ml":
            at = (at[0] + float(tokens[index]), at[1] + float(tokens[index + 1]))
            points.append(at)
            index, command = index + 2, "l"
        elif command == "c":
            n = [float(token) for token in tokens[index : index + 6]]
            one, two, end = (at[0] + n[0], at[1] + n[1]), (at[0] + n[2], at[1] + n[3]), (at[0] + n[4], at[1] + n[5])
            for step in range(1, 9):
                t = step / 8
                points.append(tuple(
                    (1 - t) ** 3 * at[i] + 3 * (1 - t) ** 2 * t * one[i] + 3 * (1 - t) * t**2 * two[i] + t**3 * end[i] for i in range(2)
                ))
            at, index = end, index + 6
        else:
            raise SystemExit(f"unsupported path command {command!r}")
    kept: list[Point] = []
    for point in points:
        if not kept or math.dist(kept[-1], point) > 1e-6:
            kept.append(point)
    if math.dist(kept[0], kept[-1]) < 1e-6:
        kept.pop()
    return kept


def arrows() -> list[list[Point]]:
    """The mark's four arrows, centred, 2 tall, y up."""
    paths = re.findall(r'<path[^>]*?\sd="([^"]+)"', SVG.read_text(), flags=re.S)
    contours = [contour(paths[index]) for index in MARK_PATHS]
    xs = [x for points in contours for x, _ in points]
    ys = [y for points in contours for _, y in points]
    scale = 2 / (max(ys) - min(ys))
    middle = ((max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2)
    centred = [[((x - middle[0]) * scale, (middle[1] - y) * scale) for x, y in points] for points in contours]
    # Each arrow a little nearer the middle than in the logo: solid blocks want narrower gaps than flat shapes.
    closer = []
    for points in centred:
        cx, cy = sum(x for x, _ in points) / len(points), sum(y for _, y in points) / len(points)
        closer.append([(x - cx * (1 - GAPS), y - cy * (1 - GAPS)) for x, y in points])
    return closer


def project(x: float, y: float, z: float) -> Point:
    """A point of the mark: x and y on its face, z how deep under the face."""
    if LYING:
        # The mark lies on the ground, turned so that its own upright points away from the viewer:
        # its face is seen from above, its thickness below the edges that face the viewer.
        return (ACROSS * math.sqrt(2) * x, -DOWN * math.sqrt(2) * y + z)
    return (ACROSS * (x + z), -y + DOWN * (x - z))


def draw() -> Image.Image:
    mark = arrows()
    corners = [project(x, y, z) for arrow in mark for x, y in arrow for z in (0, THICK)]
    low_x, high_x = min(x for x, _ in corners), max(x for x, _ in corners)
    low_y, high_y = min(y for _, y in corners), max(y for _, y in corners)
    canvas = SIZE * OVERSAMPLE
    scale = canvas * 0.92 / max(high_x - low_x, high_y - low_y)
    shift_x = canvas / 2 - scale * (low_x + high_x) / 2
    shift_y = canvas * 0.5 - scale * (low_y + high_y) / 2

    def on(x: float, y: float, z: float) -> Point:
        px, py = project(x, y, z)
        return (shift_x + scale * px, shift_y + scale * py)

    image = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))

    # The edges that show the thickness: those facing up or to the right. Far ones first.
    pen = ImageDraw.Draw(image)
    edges = []
    for arrow in mark:
        closed = list(zip(arrow, arrow[1:] + arrow[:1]))
        clockwise = sum((bx - ax) * (by + ay) for (ax, ay), (bx, by) in closed) > 0
        for (ax, ay), (bx, by) in closed:
            nx, ny = (by - ay, ax - bx) if not clockwise else (ay - by, bx - ax)  # the edge's outward normal
            length = math.hypot(nx, ny) or 1.0
            nx, ny = nx / length, ny / length
            if LYING:
                if ny >= 0:  # turned away from the viewer
                    continue
                light = min(max(0.45 - 0.55 * nx, 0.0), 1.0) * 0.6  # walls: the left ones lighter
            else:
                if nx + ny * 0.577 <= 0:
                    continue
                light = min(max(0.5 + 0.5 * ny - 0.35 * nx, 0.0), 1.0)
            colour = tuple(round(SIDE[i] * (1 - light) + TOP[i] * light) for i in range(3))
            quad = [on(ax, ay, 0), on(bx, by, 0), on(bx, by, THICK), on(ax, ay, THICK)]
            edges.append(((ax + bx) / 2 if not LYING else -(ay + by) / 2, quad, colour))
    for _, quad, colour in sorted(edges, key=lambda edge: edge[0]):
        pen.polygon(quad, fill=colour)

    # The faces, a little darker towards the ground.
    mask = Image.new("L", (canvas, canvas), 0)
    for arrow in mark:
        ImageDraw.Draw(mask).polygon([on(x, y, 0) for x, y in arrow], fill=255)
    top_y, bottom_y = on(0, 1, 0)[1], on(0, -1, 0)[1]
    shade = Image.new("RGBA", (1, canvas))
    for y in range(canvas):
        t = min(max((y - top_y) / (bottom_y - top_y), 0.0), 1.0)
        shade.putpixel((0, y), tuple(round(FACE[i] * (1 - t) + FACE_LOW[i] * t) for i in range(3)) + (255,))
    face = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    face.paste(shade.resize((canvas, canvas)), (0, 0), mask)
    image.alpha_composite(face)
    return image.resize((SIZE, SIZE), Image.LANCZOS)


if __name__ == "__main__":
    BRAND.mkdir(parents=True, exist_ok=True)
    icon = draw()
    for name in ("icon", "logo"):
        icon.save(BRAND / f"{name}@2x.png")
        icon.resize((256, 256), Image.LANCZOS).save(BRAND / f"{name}.png")
    print(f"{BRAND}: icon.png, icon@2x.png, logo.png, logo@2x.png")
