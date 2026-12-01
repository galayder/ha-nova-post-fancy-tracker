#!/usr/bin/env python3
"""Turns the Nova Poshta logo's SVG paths into RML `PointsPath` elements.

    python3 scripts/svg-path-to-rml.py mark 26      # the arrow mark, 26 units tall
    python3 scripts/svg-path-to-rml.py wordmark 12  # "НОВА ПОШТА", 12 units tall

The output is pasted into rives/source/nova-poshta-tracker/nova-poshta-tracker.rml,
so the logo is drawn as vector geometry rather than shipped as an image. Paths
are centred on (0, 0). Only the commands the logo uses are read: m, l, c, z
(relative, as Inkscape wrote them).
"""
import math
import re
import sys
from pathlib import Path

SVG = Path(__file__).parent.parent / "src/assets/Nova_Poshta_2014_logo.svg"
# In the file, the last four paths are the mark; the first fourteen are the letters.
GROUPS = {"mark": range(14, 18), "wordmark": range(0, 14)}


def parse(d):
    """One closed contour as a list of [point, in_handle, out_handle] (absolute)."""
    tokens = re.findall(r"[mclzMCLZ]|-?\d*\.?\d+(?:e-?\d+)?", d)
    nodes, i, cmd, cur = [], 0, None, (0.0, 0.0)
    while i < len(tokens):
        if tokens[i].isalpha():
            cmd = tokens[i]
            i += 1
            if cmd in "zZ":
                continue
        if cmd == "m":
            cur = (cur[0] + float(tokens[i]), cur[1] + float(tokens[i + 1]))
            nodes.append([cur, cur, cur])
            i += 2
            cmd = "l"
        elif cmd == "l":
            cur = (cur[0] + float(tokens[i]), cur[1] + float(tokens[i + 1]))
            nodes.append([cur, cur, cur])
            i += 2
        elif cmd == "c":
            n = [float(t) for t in tokens[i : i + 6]]
            nodes[-1][2] = (cur[0] + n[0], cur[1] + n[1])
            end = (cur[0] + n[4], cur[1] + n[5])
            nodes.append([end, (cur[0] + n[2], cur[1] + n[3]), end])
            cur = end
            i += 6
        else:
            raise SystemExit(f"unsupported path command {cmd!r}")
    # A contour that returns to its start: fold the last node into the first.
    if len(nodes) > 1 and math.dist(nodes[0][0], nodes[-1][0]) < 1e-6:
        nodes[0][1] = nodes[-1][1]
        nodes.pop()
    # Drop repeated points (the file is full of zero-length segments).
    kept = []
    for node in nodes:
        if kept and math.dist(kept[-1][0], node[0]) < 1e-6:
            kept[-1][2] = node[2]
        else:
            kept.append(node)
    return kept


def area(nodes):
    points = [n[0] for n in nodes]
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(points, points[1:] + points[:1])) / 2


def main():
    group, height = sys.argv[1], float(sys.argv[2])
    svg = SVG.read_text()
    paths = re.findall(r'<path[^>]*?\sd="([^"]+)"', svg, flags=re.S)
    contours = [parse(paths[i]) for i in GROUPS[group]]
    xs = [p[0] for c in contours for n in c for p in n]
    ys = [p[1] for c in contours for n in c for p in n]
    scale = height / (max(ys) - min(ys))
    cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    fit = lambda p: ((p[0] - cx) * scale, (p[1] - cy) * scale)
    print(f"<!-- {group}: {(max(xs) - min(xs)) * scale:.2f} x {height:g}, centred on 0,0 -->")
    for index, contour in enumerate(contours):
        # y grows downward, so a positive shoelace area is clockwise on screen.
        clockwise = "true" if area(contour) > 0 else "false"
        print(f'<PointsPath isClosed="true" isClockwise="{clockwise}" name="{group.title()} {index + 1}">')
        for point, handle_in, handle_out in contour:
            (x, y), (ix, iy), (ox, oy) = fit(point), fit(handle_in), fit(handle_out)
            d_in, d_out = math.dist((x, y), (ix, iy)), math.dist((x, y), (ox, oy))
            if d_in < 0.01 and d_out < 0.01:
                print(f'    <StraightVertex x="{x:.2f}" y="{y:.2f}"/>')
            else:
                r_in = math.atan2(iy - y, ix - x) if d_in >= 0.01 else 0
                r_out = math.atan2(oy - y, ox - x) if d_out >= 0.01 else 0
                print(
                    f'    <CubicDetachedVertex x="{x:.2f}" y="{y:.2f}" inRotation="{r_in:.4f}" '
                    f'inDistance="{d_in:.2f}" outRotation="{r_out:.4f}" outDistance="{d_out:.2f}"/>'
                )
        print("</PointsPath>")


main()
