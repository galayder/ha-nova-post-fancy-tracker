#!/usr/bin/env python3
"""Draws the tracker's illustrations as RML shapes.

Each picture is modelled as boxes in 3D and drawn in one isometric projection,
seen from above: the roof and two walls show. x runs to the lower right, z to
the upper right, y up. So a box shows its top, its left wall (the z = 0 side,
which runs along x) and its right wall (the far-x side, which runs along z).
The look is matte and soft: flat colour or a gentle gradient per face, the top
lightest, the right wall darkest, a soft shadow on the ground.

    python3 scripts/art-to-rml.py            # prints every picture
    python3 scripts/art-to-rml.py --write    # replaces them in the .rml

A picture is written between its markers in
rives/source/nova-poshta-tracker/nova-poshta-tracker.rml:

    <!-- ART:TRUCK:BEGIN (scripts/art-to-rml.py) -->  ...  <!-- ART:TRUCK:END -->

Pictures:
  TRUCK, CADDY   ride the track: the truck, and the courier's small van
  BRANCH, HOUSE  the end of the track: where the parcel is handed over
  LOCKER, LOCKER_COVER, LOCKER_LEAF, LOCKER_INSIDE, LOCKER_PARCEL
                 the parcel locker, and the parts of the cell that opens for
                 the parcel: its shut door, its open flap, the parcel seen
                 inside, the parcel on its way in
  PARCEL_BACK, PARCEL_FRONT, PARCEL_FLAP_FRONT, PARCEL_FLAP_BACK,
  PARCEL_FLAP_BEHIND, PARCEL_ITEM, PARCEL_TAPE, PARCEL_LABEL
                 the parcel of the Created and Needs attention views, in the
                 parts its packing animation moves (the back flap twice: the
                 item drops in front of it, and is then covered by it)
Besides the pictures it writes three blocks of animation keys: SWAY (the truck
and the van turn a little, to and fro), and PACKING_KEYS and PACKED_KEYS (the
corners of the parcel's flaps and tape while it is packed, and at rest).
Each is drawn around its own origin: the middle of its footprint, on the
ground (the parts of one picture share it; PARCEL_LABEL is drawn around its
own middle, so it can be scaled). Shapes are listed front-most first (siblings
paint first-declared-on-top). The nodes that hold the parts, and the
animations, are written by hand in the .rml.
"""

import math
import re
import sys
from pathlib import Path

RML = Path(__file__).parents[1] / "rives/source/nova-poshta-tracker/nova-poshta-tracker.rml"

# Isometric: a step along x or z is this far across the screen and half as far down or up.
ACROSS, DOWN = math.cos(math.radians(30)), 0.5

RED, RED_TOP, RED_RIGHT, RED_DEEP = "FFDD3A30", "FFEF5247", "FFBE2D24", "FF8F1F18"
WHITE, WALL_TOP, WALL, WALL_LOW, WALL_RIGHT = "FFFFFFFF", "FFF5F5F7", "FFEEEEF1", "FFE4E5E9", "FFD6D8DD"
GRAPHITE, GRAPHITE_LOW, GRAPHITE_GAP, GRAPHITE_IN = "FF353A41", "FF2A2E34", "FF1B1E22", "FF121416"
GLASS_TOP, GLASS_BOTTOM = "FFDDF1EC", "FFB4D6CF"
TYRE, RIM, HUB, DARK = "FF17191C", "FF8D939A", "FFE4E7EA", "FF25282C"
KRAFT_TOP, KRAFT, KRAFT_LOW, KRAFT_RIGHT, KRAFT_DEEP = "FFE6C7A2", "FFD2AE88", "FFC49E78", "FFAC855E", "FF8A6846"
TAPE, TAPE_RIGHT, LAMP = "FFF4E9D8", "FFDCCDB6", "FFFFE9BF"
CREAM, CREAM_LOW, CREAM_RIGHT = "FFF7EFE3", "FFEDE2D2", "FFDACBB6"

Point = tuple[float, float]

# What rides the track turns a little about its upright axis, to and fro, which shows it is a solid thing.
# Such a picture is drawn at rest and at both ends of the turn; the Sway animation moves each corner between the ends.
TURN = 0.0  # degrees, read by View.p while a picture is drawn
SWAY = {"TRUCK": 3.0, "CADDY": 3.0}  # how far a picture turns either way; the others stand still
SWAY_FRAMES = 150  # one way, at 60 fps; the animation plays to and fro
FIRST_VERTEX_ID = 30000


class View:
    """Projects a model. Its origin, on the ground, lands at the node's origin unless shifted."""

    def __init__(self, shift_x: float = 0.0, shift_y: float = 0.0, pivot: Point = (0.0, 0.0)):
        self.shift_x, self.shift_y = shift_x, shift_y
        self.pivot = pivot  # x, z of the upright axis the picture turns about

    @classmethod
    def centred(cls, x: float, z: float, y: float = 0.0) -> "View":
        """A view that puts the model's point (x, y, z) at the node's origin."""
        return cls(-ACROSS * (x + z), y - DOWN * (x - z), (x, z))

    def p(self, x: float, y: float, z: float = 0.0) -> Point:
        """A point of the model on the screen, the model turned by TURN."""
        return self.turned(x, y, z, TURN)

    def rest(self, x: float, y: float, z: float = 0.0) -> Point:
        """The same point with the model at rest."""
        return self.turned(x, y, z, 0.0)

    def turned(self, x: float, y: float, z: float, degrees: float) -> Point:
        if degrees:
            cos, sin = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
            dx, dz = x - self.pivot[0], z - self.pivot[1]
            x, z = self.pivot[0] + dx * cos - dz * sin, self.pivot[1] + dx * sin + dz * cos
        return (self.shift_x + ACROSS * (x + z), self.shift_y - y + DOWN * (x - z))

    def left(self, x0: float, y0: float, x1: float, y1: float, z: float = 0.0) -> list[Point]:
        """A rectangle on a left wall (a plane of constant z): top-left, top-right, bottom-right, bottom-left."""
        return [self.p(x0, y1, z), self.p(x1, y1, z), self.p(x1, y0, z), self.p(x0, y0, z)]

    def right(self, x: float, y0: float, y1: float, z0: float, z1: float) -> list[Point]:
        """A rectangle on a right wall (a plane of constant x), in the same order."""
        return [self.p(x, y1, z0), self.p(x, y1, z1), self.p(x, y0, z1), self.p(x, y0, z0)]

    def top(self, x0: float, x1: float, y: float, z0: float, z1: float) -> list[Point]:
        """A level rectangle, clockwise from its far corner."""
        return [self.p(x0, y, z1), self.p(x1, y, z1), self.p(x1, y, z0), self.p(x0, y, z0)]

    def wheel(self, x: float, y: float, radius: float, z: float = 0.0) -> list[Point]:
        """A circle on a left wall."""
        return [self.p(x + radius * math.cos(math.radians(a)), y + radius * math.sin(math.radians(a)), z) for a in range(0, 360, 20)]

    def box(self, name: str, x0: float, x1: float, y0: float, y1: float, z0: float, z1: float, top: str, left: str, right: str) -> list["Shape"]:
        """A plain box: its three visible faces."""
        return [
            polygon(f"{name} Top", self.top(x0, x1, y1, z0, z1), solid(top)),
            polygon(f"{name} Left", self.left(x0, y0, x1, y1, z0), solid(left)),
            polygon(f"{name} Right", self.right(x1, y0, y1, z0, z1), solid(right)),
        ]

    def mark(self, size: float, color: str, at: tuple[float, float, float], wall: str = "left") -> list["Shape"]:
        """Nova Poshta's mark, four arrows pointing out of a middle, on a wall; `at` is its middle."""
        cx, cy, cz = at

        def on(u: float, v: float) -> Point:
            return self.p(cx + u * size, cy + v * size, cz) if wall == "left" else self.p(cx, cy + v * size, cz + u * size)

        arrows = {
            "Up": [(0, 1), (0.56, 0.44), (0.22, 0.44), (0.22, 0.14), (-0.22, 0.14), (-0.22, 0.44), (-0.56, 0.44)],
            "Down": [(0, -1), (-0.56, -0.44), (-0.22, -0.44), (-0.22, -0.14), (0.22, -0.14), (0.22, -0.44), (0.56, -0.44)],
            "Left": [(-1, 0), (-0.48, 0.5), (-0.48, -0.5)],
            "Right": [(1, 0), (0.48, -0.5), (0.48, 0.5)],
        }
        return [polygon(f"Mark {name}", [on(u, v) for u, v in points], solid(color)) for name, points in arrows.items()]

    def shadow(self, x0: float, x1: float, z0: float, z1: float, grow: float = 1.5, color: str = "8C000000", feather: float = 6) -> "Shape":
        """A soft shadow under a footprint."""
        points = [(x, y + 1.5) for x, y in self.top(x0 - grow, x1 + grow, 0, z0 - grow, z1 + grow)]
        paint = (
            f'<Fill fillRule="clockwise" name="Fill"><SolidColor colorValue="{color}" name="Color"/>'
            f'<Feather strength="{feather:g}" name="Feather"/></Fill>'
        )
        return Shape("Ground Shadow", points, paint)


class Shape:
    """A filled polygon."""

    def __init__(self, name: str, points: list[Point], paint: str, radius: float = 0.0):
        self.name, self.points, self.paint, self.radius = name, points, paint, radius


def solid(color: str, color_id: str = "") -> str:
    keyed = f' id="{color_id}"' if color_id else ""
    return f'<Fill name="Fill"><SolidColor colorValue="{color}" name="Color"{keyed}/></Fill>'


def blend(start: str, end: str, t: float) -> str:
    """A colour between two AARRGGBB colours."""
    parts = [round(int(start[i : i + 2], 16) * (1 - t) + int(end[i : i + 2], 16) * t) for i in range(0, 8, 2)]
    return "".join(f"{part:02X}" for part in parts)


def gradient(start: Point, end: Point, top: str, bottom: str) -> str:
    return (
        f'<Fill name="Fill"><LinearGradient startX="{start[0]:.2f}" startY="{start[1]:.2f}" '
        f'endX="{end[0]:.2f}" endY="{end[1]:.2f}" name="Shade">'
        f'<GradientStop colorValue="{top}" position="0"/><GradientStop colorValue="{bottom}" position="1"/>'
        "</LinearGradient></Fill>"
    )


def shaded(points: list[Point], top: str, bottom: str) -> str:
    """A gradient down a rectangle listed top-left, top-right, bottom-right, bottom-left."""
    return gradient(points[0], points[3], top, bottom)


def glowing(color: str, glow: str, strength: float) -> str:
    return (
        f'<Fill fillRule="clockwise" name="Glow"><SolidColor colorValue="{glow}" name="Color"/>'
        f'<Feather strength="{strength:g}" name="Feather"/></Fill>\n  ' + solid(color)
    )


def polygon(name: str, points: list[Point], paint: str, radius: float = 0.0) -> Shape:
    return Shape(name, points, paint, radius)


# ---- What rides the track ----------------------------------------------------
# Both drive along x, to the lower right: the long side is the left wall, the front the right wall.


def wheels(view: View, xs: tuple[float, float], radius: float) -> list[Shape]:
    shapes = []
    for name, x in zip(("Rear", "Front"), xs):
        shapes.append(polygon(f"{name} Hub", view.wheel(x, radius, radius * 0.24), solid(HUB)))
        shapes.append(polygon(f"{name} Rim", view.wheel(x, radius, radius * 0.58), solid(RIM)))
        shapes.append(polygon(f"{name} Tyre", view.wheel(x, radius, radius), solid(TYRE)))
    for name, x in zip(("Rear", "Front"), xs):
        arch = [view.p(x + (radius + 1.4) * math.cos(math.radians(a)), radius + (radius + 1.4) * math.sin(math.radians(a))) for a in range(0, 181, 15)]
        shapes.append(polygon(f"{name} Arch", arch, solid(RED_DEEP)))
    return shapes


def nose(view: View, x: float, floor: float, depth: float, lamps_y: float) -> list[Shape]:
    """What a front carries: lamps, a grille, a bumper that stands out."""
    shapes = []
    for name, z0 in (("Near", 1.2), ("Far", depth - 3.6)):
        shapes.append(polygon(f"{name} Headlight", view.right(x, lamps_y, lamps_y + 2.0, z0, z0 + 2.4), glowing(LAMP, "99FFE2A6", 3), 0.5))
    shapes.append(polygon("Grille", view.right(x, lamps_y + 0.2, lamps_y + 1.8, 4.6, depth - 4.6), solid(RED_DEEP), 0.4))
    shapes += view.box("Bumper", x - 0.4, x + 1.0, floor - 0.3, floor + 2.0, 0, depth, "FF4A4F56", "FF34383D", DARK)
    return shapes


def truck() -> list[Shape]:
    depth = 13.0  # the truck's width
    floor = 3.0  # the body's underside above the ground
    cargo_back, cargo_front, cargo_top = -19.0, 4.0, 23.0
    cab_back, cab_front, roof = 4.6, 16.5, 16.5
    hood = 10.0  # where the windscreen starts on the front
    slope = 2.8  # how far the windscreen leans back
    wheel = 4.2
    view = View.centred((cargo_back + cab_front) / 2, depth / 2)
    p, left, top, right = view.p, view.left, view.top, view.right

    def screen(t0: float, t1: float, z0: float, z1: float) -> list[Point]:
        """Part of the leaning windscreen: t runs from the hood (0) to the roof (1)."""
        at = lambda t, z: p(cab_front - slope * t, hood + (roof - hood) * t, z)  # noqa: E731
        return [at(t1, z0), at(t1, z1), at(t0, z1), at(t0, z0)]

    shapes = wheels(view, (-11.5, 10.0), wheel)
    add = shapes.append
    shapes += nose(view, cab_front, floor, depth, 6.0)
    glass = screen(0.12, 0.9, 1.2, depth - 1.2)
    add(polygon("Windscreen", glass, shaded(glass, GLASS_TOP, GLASS_BOTTOM), 0.6))
    add(polygon("Screen Frame", screen(0, 1, 0, depth), solid(RED_RIGHT)))
    add(polygon("Cab Front", right(cab_front, floor, hood, 0, depth), solid(RED_RIGHT)))

    # The long side: the cab's door and window, the mark on the cargo box.
    add(polygon("Door Handle", left(7.0, 8.8, 9.2, 9.5), solid(RED_DEEP)))
    window = [p(7.4, 15.0), p(cab_front - slope * 0.85 - 0.3, 15.0), p(cab_front - slope * 0.2 - 0.3, 10.8), p(7.4, 10.8)]
    add(polygon("Side Window", window, shaded(window, GLASS_TOP, GLASS_BOTTOM), 0.6))
    shapes += view.mark(4.6, WHITE, (-7.5, 14.0, 0))
    add(polygon("Side Stripe", left(cargo_back, 5.6, cargo_front, 6.8), solid(WHITE)))

    cab_side = [p(cab_back, roof), p(cab_front - slope, roof), p(cab_front, hood), p(cab_front, floor), p(cab_back, floor)]
    add(polygon("Cab Side", cab_side, gradient(p(cab_back, roof), p(cab_back, floor), RED, "FFD23329")))
    add(polygon("Cab Roof", top(cab_back, cab_front - slope, roof, 0, depth), solid(RED_TOP)))
    add(polygon("Cargo Front", right(cargo_front, roof - 0.2, cargo_top, 0, depth), solid(RED_RIGHT)))
    cargo_side = left(cargo_back, floor, cargo_front, cargo_top)
    add(polygon("Cargo Side", cargo_side, shaded(cargo_side, RED, "FFD23329"), 0.6))
    add(polygon("Cargo Roof", top(cargo_back, cargo_front, cargo_top, 0, depth), solid(RED_TOP), 0.6))
    # What is seen between the cargo box and the cab, and under the body.
    add(polygon("Chassis", left(cargo_back + 1.0, floor - 1.0, cab_front - 0.6, roof - 1.0), solid(DARK)))
    add(view.shadow(cargo_back, cab_front, 0, depth))
    return shapes


def caddy() -> list[Shape]:
    """The courier's small panel van in Nova Poshta's red: a short bonnet, the mark on its cargo side."""
    depth, floor, wheel = 12.5, 2.8, 4.0
    back, front = -18.0, 18.0
    roof, belt, hood = 17.5, 11.4, 9.8  # heights: the roof, the window line, the bonnet's front
    screen_top, screen_low = 4.5, 11.0  # x where the windscreen starts and ends
    view = View.centred(0, depth / 2)
    p, left, top, right = view.p, view.left, view.top, view.right

    def across(x0: float, y0: float, x1: float, y1: float, z0: float = 0.0, z1: float = depth) -> list[Point]:
        """A face that runs across the car from one point of its profile to the next."""
        return [p(x0, y0, z0), p(x0, y0, z1), p(x1, y1, z1), p(x1, y1, z0)]

    shapes = wheels(view, (-10.5, 11.0), wheel)
    add = shapes.append
    shapes += nose(view, front, floor, depth, 6.2)
    add(polygon("Nose", right(front, floor, hood, 0, depth), solid(RED_RIGHT)))
    glass = across(screen_top + 0.6, roof - 0.6, screen_low - 0.5, belt + 0.5, 1.2, depth - 1.2)
    add(polygon("Windscreen", glass, gradient(glass[0], glass[3], GLASS_TOP, GLASS_BOTTOM), 0.6))
    add(polygon("Screen Frame", across(screen_top, roof, screen_low, belt), solid(RED_RIGHT)))
    add(polygon("Bonnet", across(screen_low, belt, front, hood), solid(RED_TOP)))

    add(polygon("Door Handle", left(0.6, belt - 2.3, 2.6, belt - 1.7), solid(RED_DEEP)))
    window = [p(-1.2, roof - 1.5), p(screen_top - 0.2, roof - 1.5), p(screen_low - 1.5, belt + 0.4), p(-1.2, belt + 0.4)]
    add(polygon("Side Window", window, gradient(window[0], window[3], GLASS_TOP, GLASS_BOTTOM), 0.6))
    add(polygon("Door Line", left(-2.4, floor + 1.0, -2.0, roof - 0.8), solid("FFC02D24")))
    shapes += view.mark(4.2, WHITE, (-10.0, 11.6, 0))
    add(polygon("Side Stripe", left(back, 5.2, front - 0.4, 6.3), solid(WHITE)))

    side = [p(back + 0.6, roof), p(screen_top, roof), p(screen_low, belt), p(front, hood), p(front, floor), p(back, floor), p(back, roof - 1.5)]
    add(polygon("Side", side, gradient(p(back, roof), p(back, floor), RED, "FFD23329"), 0.8))
    add(polygon("Roof", top(back + 0.6, screen_top, roof, 0, depth), solid(RED_TOP), 0.6))
    add(polygon("Chassis", left(back + 1.0, floor - 1.0, front - 0.6, floor + 3.0), solid(DARK)))
    add(view.shadow(back, front, 0, depth))
    return shapes


# ---- Where the parcel is handed over -----------------------------------------


def branch() -> list[Shape]:
    """A Nova Poshta branch: a white cube with a red band under its flat roof, the mark on one wall, the door in the other."""
    half, depth, height = 12.0, 24.0, 21.0
    view = View.centred(0, depth / 2)
    p, left, top, right = view.p, view.left, view.top, view.right
    shapes: list[Shape] = []
    add = shapes.append

    # The roof: a rim round a shallow tray, of which the two far inner walls show.
    rim, sunk = 2.4, 1.3
    add(polygon("Tray Wall Far", left(-half + rim, height - sunk, half - rim, height, depth - rim), solid(WALL_LOW)))
    add(polygon("Tray Wall Back", right(-half + rim, height - sunk, height, rim, depth - rim), solid(WALL_RIGHT)))
    add(polygon("Tray", top(-half + rim, half - rim, height, rim, depth - rim), solid("FFE9EAED")))
    add(polygon("Roof", top(-half, half, height, 0, depth), solid(WALL_TOP)))

    # The door wall: a canopy, two glass leaves in a cream frame, a step.
    door_z0, door_z1, door_top = 7.0, 17.0, 12.6
    shapes += view.box("Canopy", half, half + 3.0, door_top + 0.9, door_top + 1.8, door_z0 - 1.2, door_z1 + 1.2, WALL_TOP, WALL, WALL_RIGHT)
    add(polygon("Handle", right(half, 5.4, 7.4, 12.5, 13.0), solid(DARK)))
    for name, z0, z1 in (("Leaf 1", door_z0 + 0.9, 11.6), ("Leaf 2", 12.4, door_z1 - 0.9)):
        leaf = right(half, 1.6, door_top - 0.9, z0, z1)
        add(polygon(name, leaf, shaded(leaf, GLASS_TOP, GLASS_BOTTOM), 0.4))
    add(polygon("Door Frame", right(half, 0.9, door_top, door_z0, door_z1), solid(CREAM), 0.4))
    shapes += view.box("Step", half, half + 3.4, 0, 0.9, door_z0 - 1.6, door_z1 + 1.6, WALL_TOP, WALL, WALL_RIGHT)

    # The red band runs round both walls; the mark is on the left one.
    band_low, band_high = 16.4, 18.0
    add(polygon("Band Left", left(-half, band_low, half, band_high), solid(RED)))
    add(polygon("Band Right", right(half, band_low, band_high, 0, depth), solid(RED_RIGHT)))
    shapes += view.mark(5.6, RED, (-0.5, 8.4, 0))

    wall = left(-half, 0, half, height)
    add(polygon("Wall Left", wall, shaded(wall, WALL, WALL_LOW)))
    add(polygon("Wall Right", right(half, 0, height, 0, depth), solid(WALL_RIGHT)))
    add(view.shadow(-half, half + 2, 0, depth))
    return shapes


class Locker:
    """A parcel locker: a red cabinet, dark doors in two columns on its right wall. One cell opens for the parcel."""

    half, width, height = 7.0, 21.0, 31.0  # half its depth (along x), the door wall's width (along z)
    inset, low, high, gap = 1.3, 2.2, 27.4, 0.5  # the door panel on that wall
    columns, rows = 2, 4
    open_cell = (0, 1)  # column, row from the bottom

    def __init__(self) -> None:
        self.view = View.centred(0, self.width / 2)

    def cells(self):
        """Every door as (column, row, z0, y0, z1, y1)."""
        wide = (self.width - 2 * self.inset) / self.columns
        tall = (self.high - self.low) / self.rows
        for column in range(self.columns):
            for row in range(self.rows):
                z0, y0 = self.inset + column * wide, self.low + row * tall
                yield column, row, z0 + self.gap / 2, y0 + self.gap / 2, z0 + wide - self.gap / 2, y0 + tall - self.gap / 2

    def cell(self) -> tuple[float, float, float, float]:
        return next(box[2:] for box in self.cells() if box[:2] == self.open_cell)

    def door(self, z0: float, y0: float, z1: float, y1: float) -> str:
        face = self.view.right(self.half, y0, y1, z0, z1)
        return polygon("Door", face, shaded(face, GRAPHITE, GRAPHITE_LOW), 0.5)

    def body(self) -> list[Shape]:
        view, half, width, height = self.view, self.half, self.width, self.height
        shapes: list[Shape] = []
        add = shapes.append
        for column, row, z0, y0, z1, y1 in self.cells():
            if (column, row) == self.open_cell:
                # Looking into the cell: its floor catches some light.
                add(polygon("Cell Floor", [view.p(half, y0, z0), view.p(half, y0, z1), view.p(half - 2.2, y0, z1), view.p(half - 2.2, y0, z0 + 1.2)], solid("FF2B3036")))
                add(polygon("Cell", view.right(half, y0, y1, z0, z1), solid(GRAPHITE_IN), 0.4))
                continue
            if row == self.rows - 1:
                middle = ((z0 + z1) / 2, (y0 + y1) / 2)
                if column == 0:
                    shapes += view.mark(1.9, WHITE, (half, middle[1], middle[0]), wall="right")
                else:
                    add(polygon("Screen", view.right(half, middle[1] - 1.0, middle[1] + 1.0, z0 + 1.6, z1 - 1.6), glowing("FFBFE6FF", "8058C4FF", 2), 0.4))
            add(self.door(z0, y0, z1, y1))
        add(polygon("Door Panel", view.right(half, self.low, self.high, self.inset, width - self.inset), solid(GRAPHITE_GAP), 0.6))
        add(polygon("Top", view.top(-half, half, height, 0, width), solid(RED_TOP), 0.6))
        front = view.right(half, 0, height, 0, width)
        add(polygon("Front", front, solid(RED_RIGHT)))
        side = view.left(-half, 0, half, height)
        add(polygon("Side", side, shaded(side, RED, "FFD23329")))
        add(view.shadow(-half, half + 1, 0, width))
        return shapes

    def cover(self) -> list[Shape]:
        """The cell's door, shut."""
        return [self.door(*self.cell())]

    def leaf(self) -> list[Shape]:
        """The cell's door as a flap, hinged on its lower edge and let down towards the viewer."""
        z0, y0, z1, y1 = self.cell()
        p, half = self.view.p, self.half
        out, up = (y1 - y0) * math.sin(math.radians(62)), (y1 - y0) * math.cos(math.radians(62))
        flap = [p(half, y0, z0), p(half, y0, z1), p(half + out, y0 + up, z1), p(half + out, y0 + up, z0)]
        return [polygon("Flap", flap, gradient(flap[0], flap[3], "FF4A5058", "FF3A3F46"))]

    def parcel_box(self) -> tuple[float, float, float, float]:
        """The parcel's width and height in the cell: z0, y0, z1, y1."""
        z0, y0, z1, _ = self.cell()
        return z0 + 1.5, y0 + 0.3, z1 - 1.5, y0 + 4.0

    def inside(self) -> list[Shape]:
        """The parcel in the cell: only its end shows in the opening."""
        z0, y0, z1, y1 = self.parcel_box()
        end = self.view.right(self.half - 0.4, y0, y1, z0, z1)
        middle = (z0 + z1) / 2
        return [
            polygon("Tape", self.view.right(self.half - 0.4, y1 - 1.5, y1, middle - 0.6, middle + 0.6), solid(TAPE_RIGHT)),
            polygon("End", end, solid(KRAFT_RIGHT), 0.3),
        ]

    def parcel(self) -> list[Shape]:
        """The parcel just outside the cell, on its way in: its node slides it there along x and fades it out."""
        z0, y0, z1, y1 = self.parcel_box()
        x0, x1 = self.half + 0.3, self.half + 5.2
        middle = (z0 + z1) / 2
        view = self.view
        return [
            polygon("Tape Top", view.top(x0, x1, y1, middle - 0.6, middle + 0.6), solid(TAPE)),
            polygon("Tape", view.right(x1, y1 - 1.5, y1, middle - 0.6, middle + 0.6), solid(TAPE_RIGHT)),
            *view.box("Parcel", x0, x1, y0, y1, z0, z1, KRAFT_TOP, KRAFT, KRAFT_RIGHT),
        ]

    def slide(self, distance: float) -> Point:
        """How far, on the screen, `distance` along x is: where the parcel's node starts."""
        return (ACROSS * distance, DOWN * distance)


def house() -> list[Shape]:
    """Delivery to an address: a small house, its gable and door to the right, a window to the left."""
    half, depth, wall, ridge = 11.0, 22.0, 13.0, 23.0
    over = 1.6  # how far the roof overhangs the walls
    view = View.centred(0, depth / 2)
    p, left, right = view.p, view.left, view.right
    shapes: list[Shape] = []
    add = shapes.append

    rise = (ridge - wall) / (depth / 2)  # the roof's slope
    eave = wall - rise * over
    end = half + over
    # The roof: the slope facing the viewer, and its end over the gable.
    thick = 1.5
    add(polygon("Roof End", [p(end, eave, -over), p(end, ridge, depth / 2), p(end, eave, depth + over), p(end, eave - thick, depth + over), p(end, ridge - thick, depth / 2), p(end, eave - thick, -over)], solid(RED_RIGHT)))
    add(polygon("Roof Edge", [p(-end, eave, -over), p(end, eave, -over), p(end, eave - thick, -over), p(-end, eave - thick, -over)], solid(RED_DEEP)))
    slope = [p(-end, ridge, depth / 2), p(end, ridge, depth / 2), p(end, eave, -over), p(-end, eave, -over)]
    add(polygon("Roof", slope, gradient(slope[0], slope[3], RED_TOP, RED)))

    # The gable wall: the door, a round vent, a step.
    add(polygon("Door Knob", right(half, 3.8, 4.8, 12.6, 13.2), solid(LAMP)))
    add(polygon("Door", right(half, 0.8, 9.0, 8.0, 14.0), solid(RED_DEEP), 0.5))
    add(polygon("Vent", [p(half, wall + 3.2 + 1.5 * math.sin(math.radians(a)), depth / 2 + 1.5 * math.cos(math.radians(a))) for a in range(0, 360, 20)], solid(CREAM_RIGHT)))
    shapes += view.box("Step", half, half + 2.6, 0, 0.8, 7.0, 15.0, CREAM, CREAM_LOW, CREAM_RIGHT)
    # The long wall: a lit window.
    add(polygon("Window Bar", left(-0.3, 4.6, 0.3, 9.6), solid(CREAM)))
    add(polygon("Window Glass", left(-3.4, 4.6, 3.4, 9.6), glowing(LAMP, "66FFE2A6", 3), 0.4))
    add(polygon("Window Frame", left(-4.2, 3.8, 4.2, 10.4), solid(KRAFT_DEEP), 0.5))

    gable = [p(half, wall, 0), p(half, ridge, depth / 2), p(half, wall, depth), p(half, 0, depth), p(half, 0, 0)]
    add(polygon("Gable", gable, solid(CREAM_RIGHT)))
    long_wall = left(-half, 0, half, wall)
    add(polygon("Wall", long_wall, shaded(long_wall, CREAM, CREAM_LOW)))
    add(view.shadow(-half, half + 1.5, 0, depth))
    return shapes


# ---- The parcel of the Created and Needs attention views ---------------------


class Parcel:
    """A kraft box in the parts its packing moves: open or shut, taped, labelled, and what goes into it."""

    half, depth, height = 12.0, 20.0, 16.0
    open_degrees = 112.0  # how far the lid flaps stand open, from lying shut
    # A flap's colour lying shut, and standing: (the front one's outside, the back one's inside).
    flap_colours = {"front": (KRAFT_TOP, KRAFT_RIGHT), "back": (KRAFT_TOP, "FFBF9A72")}
    flap_colour_ids = {"PARCEL_FLAP_FRONT": "0:2230", "PARCEL_FLAP_BACK": "0:2231", "PARCEL_FLAP_BEHIND": "0:2232"}
    label = (0.5, 2.6, 9.5, 11.2)  # on the left wall: x0, y0, x1, y1

    def __init__(self) -> None:
        self.view = View.centred(0, self.depth / 2)

    def back(self) -> list[Shape]:
        """What is seen through the open top, and the shadow."""
        view, half, height, depth = self.view, self.half, self.height, self.depth
        return [
            polygon("Inside Far", view.left(-half, height - 6, half, height, depth), solid("FF8B6A48")),
            polygon("Inside Back", view.right(-half, height - 6, height, 0, depth), solid("FF7A5B3C")),
            polygon("Inside", view.top(-half, half, height, 0, depth), solid("FF5E452C")),
            view.shadow(-half, half, 0, depth),
        ]

    def item(self) -> list[Shape]:
        """What is packed: a small white box with a red band, drawn over the open top. Its node drops it in."""
        view = self.view
        x0, x1, low, high, z0, z1 = -5.0, 5.0, self.height - 2.0, self.height + 5.0, 5.0, 15.0
        return [
            polygon("Band Left", view.left(x0, low + 2.4, x1, low + 4.4, z0), solid(RED)),
            polygon("Band Right", view.right(x1, low + 2.4, low + 4.4, z0, z1), solid(RED_RIGHT)),
            *view.box("Item", x0, x1, low, high, z0, z1, WHITE, WALL, WALL_RIGHT),
        ]

    def front(self) -> list[Shape]:
        """The two walls that show."""
        view, half, height, depth = self.view, self.half, self.height, self.depth
        shapes: list[Shape] = []
        # "This way up", low on the left wall.
        for x in (-9.2, -6.0):
            points = [(x, 6.2), (x + 1.4, 4.4), (x + 0.5, 4.4), (x + 0.5, 2.6), (x - 0.5, 2.6), (x - 0.5, 4.4), (x - 1.4, 4.4)]
            shapes.append(polygon("Arrow", [view.p(u, v) for u, v in points], solid(KRAFT_DEEP)))
        wall = view.left(-half, 0, half, height)
        shapes.append(polygon("Left", wall, shaded(wall, KRAFT, KRAFT_LOW), 0.5))
        shapes.append(polygon("Right", view.right(half, 0, height, 0, depth), solid(KRAFT_RIGHT), 0.5))
        return shapes

    def flap(self, which: str, degrees: float = 0.0, color_id: str = "") -> Shape:
        """A lid flap, hinged on a top edge across the box and reaching the middle, lifted `degrees` from lying shut."""
        p, half, height, depth = self.view.p, self.half, self.height, self.depth
        hinge, inward = (half, -1) if which == "front" else (-half, 1)
        tip_x = hinge + inward * half * math.cos(math.radians(degrees))
        tip_y = height + half * math.sin(math.radians(degrees))
        points = [p(tip_x, tip_y, depth), p(hinge, height, depth), p(hinge, height, 0), p(tip_x, tip_y, 0)]
        return polygon(f"{which.title()} Flap", points, solid(self.flap_colour(which, degrees), color_id))

    def flap_colour(self, which: str, degrees: float) -> str:
        shut, standing = self.flap_colours[which]
        return blend(shut, standing, min(max(degrees, 0.0) / 90, 1.0))

    def tape(self, across: float = 1.0, down: float = 1.0) -> list[Shape]:
        """Over the seam, and a little down the left wall; `across` and `down` are how much of each is stuck on yet."""
        view, height, depth = self.view, self.height, self.depth
        return [
            polygon("Tape Front", view.left(-2.2, height - 5.0 * down, 2.2, height), solid(TAPE_RIGHT)),
            polygon("Tape Top", view.top(-2.2, 2.2, height, depth * (1 - across), depth), solid(TAPE)),
        ]

    def label_centre(self) -> Point:
        """Where the label's node goes, in the parcel's node."""
        x0, y0, x1, y1 = self.label
        return self.view.rest((x0 + x1) / 2, (y0 + y1) / 2)

    def waybill(self) -> list[Shape]:
        """The waybill: a white label with an address block and a barcode, drawn around its resting middle."""
        x0, y0, x1, y1 = self.label
        middle = self.label_centre()

        def left(*box: float) -> list[Point]:
            return [(x - middle[0], y - middle[1]) for x, y in self.view.left(*box)]

        shapes = [
            polygon("Barcode", left(x, y0 + 1.2, x + (0.8 if index % 3 == 0 else 0.45), y0 + 4.2), solid(DARK))
            for index, x in enumerate(x0 + offset for offset in (1.4, 2.5, 3.3, 4.5, 5.3, 6.4, 7.2))
        ]
        shapes.append(polygon("Address 2", left(x0 + 1.4, y0 + 5.4, x0 + 5.4, y0 + 6.1), solid(RIM)))
        shapes.append(polygon("Address 1", left(x0 + 1.4, y0 + 6.8, x0 + 7.6, y0 + 7.5), solid(RIM)))
        shapes.append(polygon("Label", left(x0, y0, x1, y1), solid(WHITE), 0.8))
        return shapes


LOCKER, PARCEL = Locker(), Parcel()

PICTURES = {
    "TRUCK": truck,
    "CADDY": caddy,
    "BRANCH": branch,
    "HOUSE": house,
    "LOCKER": LOCKER.body,
    "LOCKER_COVER": LOCKER.cover,
    "LOCKER_LEAF": LOCKER.leaf,
    "LOCKER_INSIDE": LOCKER.inside,
    "LOCKER_PARCEL": LOCKER.parcel,
    "PARCEL_BACK": PARCEL.back,
    "PARCEL_FRONT": PARCEL.front,
    "PARCEL_FLAP_FRONT": lambda: [PARCEL.flap("front", color_id=PARCEL.flap_colour_ids["PARCEL_FLAP_FRONT"])],
    "PARCEL_FLAP_BACK": lambda: [PARCEL.flap("back", color_id=PARCEL.flap_colour_ids["PARCEL_FLAP_BACK"])],
    "PARCEL_FLAP_BEHIND": lambda: [PARCEL.flap("back", color_id=PARCEL.flap_colour_ids["PARCEL_FLAP_BEHIND"])],
    "PARCEL_ITEM": PARCEL.item,
    "PARCEL_TAPE": PARCEL.tape,
    "PARCEL_LABEL": PARCEL.waybill,
}

def swing(start: int, end: int, from_degrees: float, to_degrees: float, steps: int = 8) -> list[tuple[int, float]]:
    """A flap's way from one angle to another, eased, as frames and angles."""
    eased = [(1 - math.cos(math.pi * step / steps)) / 2 for step in range(steps + 1)]
    return [(round(start + (end - start) * step / steps), from_degrees + (to_degrees - from_degrees) * t) for step, t in enumerate(eased)]


# The Packing animation, played once (the other keys of it are written by hand in the .rml): the flaps stand
# open while the item drops in, the back one folds shut, then the front one, the tape is stuck on across the
# top and down the wall.
OPEN = Parcel.open_degrees
PACKING_FLAPS = {
    "back": [(0, OPEN), *swing(62, 90, OPEN, 0)],
    "front": [(0, OPEN), *swing(76, 104, OPEN, 0)],
}
PACKING_TAPE = [(0, 0.0, 0.0), (110, 0.0, 0.0), (126, 1.0, 0.0), (132, 1.0, 1.0)]


def markers(name: str) -> tuple[str, str]:
    return f"<!-- ART:{name}:BEGIN (scripts/art-to-rml.py) -->", f"<!-- ART:{name}:END -->"


def drawn(name: str, degrees: float) -> list[Shape]:
    global TURN
    TURN = degrees
    try:
        return PICTURES[name]()
    finally:
        TURN = 0.0


class Drawing:
    """Every picture at rest and at both ends of its turn, each corner with an id the Sway animation can key."""

    def __init__(self) -> None:
        self.pictures: dict[str, list[tuple[Shape, Shape, Shape, int]]] = {}
        next_id = FIRST_VERTEX_ID
        for name in PICTURES:
            turn = SWAY.get(name, 0.0)
            rows = []
            for rest, one, other in zip(drawn(name, 0), drawn(name, -turn), drawn(name, turn), strict=True):
                rows.append((rest, one, other, next_id))
                next_id += len(rest.points)
            self.pictures[name] = rows

    def picture(self, name: str) -> list[str]:
        lines = []
        for shape, _, _, first in self.pictures[name]:
            corner = f' radius="{shape.radius:g}"' if shape.radius else ""
            lines.append(f'<Shape name="{shape.name}">')
            lines.append('  <PointsPath isClosed="true" name="Path">')
            lines += [f'    <StraightVertex x="{x:.2f}" y="{y:.2f}"{corner} id="0:{first + n}"/>' for n, (x, y) in enumerate(shape.points)]
            lines.append("  </PointsPath>")
            lines += ["  " + line for line in shape.paint.split("\n")]
            lines.append("</Shape>")
        return lines

    def sway(self) -> list[str]:
        """The animation: every corner from one end of the turn to the other, eased; it plays to and fro."""
        ease = '<CubicEaseInterpolator x1="0.42" y1="0" x2="0.58" y2="1"/>'

        def keyed(prop: str, start: float, end: float) -> str:
            return (
                f'<KeyedProperty property="{prop}"><KeyFrameDouble value="{start:.2f}" frame="0" interpolationType="cubic">{ease}</KeyFrameDouble>'
                f'<KeyFrameDouble value="{end:.2f}" frame="{SWAY_FRAMES}" interpolationType="hold"/></KeyedProperty>'
            )

        lines = [f'<LinearAnimation loopValue="pingPong" duration="{SWAY_FRAMES}" name="Sway" id="0:2300">']
        for rows in self.pictures.values():
            for _, one, other, first in rows:
                for n, (start, end) in enumerate(zip(one.points, other.points)):
                    moves = [keyed(prop, a, b) for prop, a, b in (("x", start[0], end[0]), ("y", start[1], end[1])) if f"{a:.2f}" != f"{b:.2f}"]
                    if moves:
                        lines.append(f'    <KeyedObject objectId="0:{first + n}">{"".join(moves)}</KeyedObject>')
        lines.append("</LinearAnimation>")
        return lines

    def packing(self) -> list[str]:
        """The moving corners of the Packing animation: the flaps fold shut, the tape is stuck on."""
        lines: list[str] = []

        def keys(kind: str, values: list[tuple[int, str]]) -> str:
            last = len(values) - 1
            return "".join(
                f'<KeyFrame{kind} value="{value}" frame="{frame}" interpolationType="{"hold" if n == last else "linear"}"/>'
                for n, (frame, value) in enumerate(values)
            )

        def corners(name: str, poses: list[tuple[int, list[Shape]]]) -> None:
            for index, (_, _, _, first) in enumerate(self.pictures[name]):
                for n in range(len(poses[0][1][index].points)):
                    xs = keys("Double", [(frame, f"{shapes[index].points[n][0]:.2f}") for frame, shapes in poses])
                    ys = keys("Double", [(frame, f"{shapes[index].points[n][1]:.2f}") for frame, shapes in poses])
                    lines.append(f'<KeyedObject objectId="0:{first + n}"><KeyedProperty property="x">{xs}</KeyedProperty><KeyedProperty property="y">{ys}</KeyedProperty></KeyedObject>')

        for name, which in (("PARCEL_FLAP_FRONT", "front"), ("PARCEL_FLAP_BACK", "back"), ("PARCEL_FLAP_BEHIND", "back")):
            angles = PACKING_FLAPS[which]
            corners(name, [(frame, [PARCEL.flap(which, degrees)]) for frame, degrees in angles])
            colours = keys("Color", [(frame, PARCEL.flap_colour(which, degrees)) for frame, degrees in angles])
            lines.append(f'<KeyedObject objectId="{PARCEL.flap_colour_ids[name]}"><KeyedProperty property="colorValue">{colours}</KeyedProperty></KeyedObject>')
        corners("PARCEL_TAPE", [(frame, PARCEL.tape(across, down)) for frame, across, down in PACKING_TAPE])
        return lines

    def packed(self) -> list[str]:
        """The same corners at rest, for the state that follows the loop."""
        lines = []
        for name in ("PARCEL_FLAP_FRONT", "PARCEL_FLAP_BACK", "PARCEL_FLAP_BEHIND", "PARCEL_TAPE"):
            for shape, _, _, first in self.pictures[name]:
                for n, (x, y) in enumerate(shape.points):
                    lines.append(
                        f'<KeyedObject objectId="0:{first + n}"><KeyedProperty property="x"><KeyFrameDouble value="{x:.2f}" frame="0" interpolationType="linear"/></KeyedProperty>'
                        f'<KeyedProperty property="y"><KeyFrameDouble value="{y:.2f}" frame="0" interpolationType="linear"/></KeyedProperty></KeyedObject>'
                    )
        for name, which in (("PARCEL_FLAP_FRONT", "front"), ("PARCEL_FLAP_BACK", "back"), ("PARCEL_FLAP_BEHIND", "back")):
            lines.append(
                f'<KeyedObject objectId="{PARCEL.flap_colour_ids[name]}"><KeyedProperty property="colorValue">'
                f'<KeyFrameColor value="{PARCEL.flap_colour(which, 0)}" frame="0" interpolationType="linear"/></KeyedProperty></KeyedObject>'
            )
        return lines

    def blocks(self) -> dict[str, list[str]]:
        return {**{name: self.picture(name) for name in PICTURES}, "SWAY": self.sway(), "PACKING_KEYS": self.packing(), "PACKED_KEYS": self.packed()}


def render(name: str, lines: list[str], indent: str = "") -> str:
    begin, end = markers(name)
    return "\n".join([indent + begin, *(indent + line for line in lines), indent + end])


def write() -> None:
    source = RML.read_text(encoding="utf-8")
    blocks = Drawing().blocks()
    for name, lines in blocks.items():
        begin, end = markers(name)
        block = re.compile(r"^([ \t]*)" + re.escape(begin) + r".*?" + re.escape(end), re.S | re.M)
        if not block.search(source):
            sys.exit(f"{RML.name}: no {begin} ... {end} block")
        source = block.sub(lambda found: render(name, lines, found.group(1)), source, count=1)
    RML.write_text(source, encoding="utf-8")
    print(f"{RML.name}: {len(PICTURES)} pictures redrawn, {len(blocks['SWAY']) - 2} corners sway")
    print(f"  the parcel's label node sits at {PARCEL.label_centre()}")
    print(f"  the locker's parcel node slides from {LOCKER.slide(11)} to {LOCKER.slide(-3)}")


if __name__ == "__main__":
    if "--write" in sys.argv:
        write()
    else:
        print("\n\n".join(render(name, lines) for name, lines in Drawing().blocks().items()))
