"""The models of Heart Rush, the homework shooter (web/src/components/homework/
rush_view.js): the distractions that come down the road, their bosses, and the
things along the way. Each is put together from rounded solids, joined, and
shaded into its vertex colours (a gradient, and how much of the sky each spot
sees), so nothing needs unwrapping.

    blender.exe -b --factory-startup --python tools/homework/build_rush.py -- \
        <repo root> [--preview <dir>]

Writes web/src/components/homework/assets/rush.glb: one mesh a model, with up
to two materials the app swaps for its own - `body` (lit) and `glow` (its own
light). Modelled in metres, feet at the origin, facing the player: -Y here,
+Z once exported.
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ARGS = sys.argv[sys.argv.index("--") + 1:]
REPO = ARGS[0]
PREVIEW = ARGS[ARGS.index("--preview") + 1] if "--preview" in ARGS else None
OUT = os.path.join(REPO, "web", "src", "components", "homework", "assets", "rush.glb")

INK = "#1b1026"
WHITE = "#fdf6ff"
GOLD = "#ffc23d"
MODELS = {}


def model(fn):
    MODELS[fn.__name__] = fn
    return fn


def rgb(value):
    v = int(value.lstrip("#"), 16)
    c = [((v >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


# ── parts ────────────────────────────────────────────────────────────────

PARTS = []
# The ones that come in swarms are built with this share of the detail.
SWARM = {"bell": 0.62, "mail": 0.62, "phone": 0.8, "glove": 0.8, "ad": 0.55, "popup": 0.65, "drone": 0.6, "mug": 0.6, "guard": 0.7,
         "ghost": 0.65, "moth": 0.6, "block": 0.8, "wall": 0.7, "coin": 0.7, "helper": 0.7, "crown": 0.7, "obelisk": 0.7}
detail_now = 1.0


def _n(count, least=6):
    return max(least, round(count * detail_now))


def _add(name, build, color, at=(0, 0, 0), turn=(0, 0, 0), size=(1, 1, 1), glow=False, bevel=0.0, seg=3):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    build(bm)
    bm.to_mesh(mesh)
    bm.free()
    o = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(o)
    rot = Matrix.Identity(4)
    for axis, deg in zip("XYZ", turn):
        rot = Matrix.Rotation(math.radians(deg), 4, axis) @ rot
    mesh.transform(Matrix.Translation(at) @ rot @ Matrix.Diagonal((*size, 1)))
    if bevel:
        m = o.modifiers.new("b", "BEVEL")
        m.width, m.segments, m.limit_method, m.angle_limit = bevel, _n(seg, 1), "ANGLE", math.radians(40)
    o["color"] = rgb(color)
    o["glow"] = glow
    PARTS.append(o)
    return o


def box(size, at, color, bevel=0.03, **k):
    return _add("box", lambda bm: bmesh.ops.create_cube(bm, size=1), color, at, k.pop("turn", (0, 0, 0)), size,
                bevel=bevel, **k)


def ball(r, at, color, squash=(1, 1, 1), detail=(20, 12), **k):
    return _add("ball", lambda bm: bmesh.ops.create_uvsphere(bm, u_segments=_n(detail[0]), v_segments=_n(detail[1], 5), radius=1),
                color, at, k.pop("turn", (0, 0, 0)), tuple(r * s for s in squash), **k)


def rod(r0, r1, length, at, color, bevel=0.0, sides=20, **k):
    """Along +Z from `at`."""
    def build(bm):
        bmesh.ops.create_cone(bm, cap_ends=True, segments=_n(sides), radius1=r0, radius2=r1, depth=length)
        bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, length / 2))
    return _add("rod", build, color, at, k.pop("turn", (0, 0, 0)), bevel=bevel, **k)


def disc(r, depth, at, color, bevel=0.0, sides=36, **k):
    """A coin facing the player, its face at `at`."""
    return rod(r, r, depth, at, color, bevel, sides, turn=(-90, 0, 0), **k)


def ring(r, thick, at, color, turn=(90, 0, 0), **k):
    def build(bm):
        n, m = _n(36), _n(10)
        rows = [[bm.verts.new(((r + thick * math.cos(b)) * math.cos(a), (r + thick * math.cos(b)) * math.sin(a),
                               thick * math.sin(b)))
                 for b in (2 * math.pi * j / m for j in range(m))] for a in (2 * math.pi * i / n for i in range(n))]
        for i in range(n):
            for j in range(m):
                bm.faces.new((rows[i][j], rows[(i + 1) % n][j], rows[(i + 1) % n][(j + 1) % m], rows[i][(j + 1) % m]))
    return _add("ring", build, color, at, turn, **k)


def lathe(profile, at, color, sides=32, **k):
    """`profile`: (radius, height) from the bottom up."""
    sides = _n(sides)

    def build(bm):
        rows = [[bm.verts.new((r * math.cos(a), r * math.sin(a), z))
                 for a in (2 * math.pi * i / sides for i in range(sides))] for r, z in profile]
        for lo, hi in zip(rows, rows[1:]):
            for i in range(sides):
                bm.faces.new((lo[i], lo[(i + 1) % sides], hi[(i + 1) % sides], hi[i]))
        bm.faces.new(rows[0][::-1])
        bm.faces.new(rows[-1])
    return _add("lathe", build, color, at, k.pop("turn", (0, 0, 0)), **k)


def plate(points, depth, at, color, bevel=0.0, **k):
    """A flat outline (x, z) given some thickness, its face at `at`."""
    def build(bm):
        front = [bm.verts.new((x, 0, z)) for x, z in points]
        back = [bm.verts.new((x, depth, z)) for x, z in points]
        bm.faces.new(front)
        bm.faces.new(back[::-1])
        for i in range(len(points)):
            j = (i + 1) % len(points)
            bm.faces.new((front[j], front[i], back[i], back[j]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _add("plate", build, color, at, k.pop("turn", (0, 0, 0)), k.pop("size", (1, 1, 1)), bevel=bevel, **k)


def heart(width, n=40):
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        pts.append((16 * math.sin(t) ** 3, 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)))
    k = width / 32
    return [(x * k, z * k) for x, z in pts]


def eye(at, r, look=(0, 0), brow=18, side=1, iris="#ff2f7d"):
    """A bulging eye under a brow that slants down to the middle."""
    x, y, z = at
    ball(r, at, WHITE, (1, 0.6, 1.08))
    ball(r * 0.62, (x + look[0] * r - side * r * 0.12, y - r * 0.36, z + look[1] * r), iris, (1, 0.5, 1), glow=True)
    ball(r * 0.36, (x + look[0] * r - side * r * 0.12, y - r * 0.58, z + look[1] * r), INK, (1, 0.5, 1.15))
    ball(r * 0.13, (x + look[0] * r - side * r * 0.12 + r * 0.16, y - r * 0.74, z + look[1] * r + r * 0.2), WHITE, glow=True,
         detail=(10, 6))
    if brow is not None:
        box((r * 2.3, r * 0.6, r * 0.5), (x - side * r * 0.05, y - r * 0.38, z + r * 0.92), INK, bevel=r * 0.16,
            turn=(0, -side * brow, 0))


def teeth(at, width, count, size, up=False, color=WHITE):
    x, y, z = at
    for i in range(count):
        t = (i + 0.5) / count - 0.5
        rod(size * 0.5, 0.0, size * (1.15 if i % 2 else 0.85), (x + t * width, y, z), color, sides=8,
            turn=(0 if up else 180, 0, 0))


def shoes(spread, y, r, color):
    for s in (-1, 1):
        ball(r, (s * spread, y - r * 0.35, r * 0.62), color, (0.85, 1.25, 0.7))
        rod(r * 0.34, r * 0.34, r * 1.5, (s * spread, y, r * 0.7), INK, sides=10)


# ── the distractions ─────────────────────────────────────────────────────

@model
def bell():
    """The notification: small, and there are always more of them."""
    shoes(0.15, 0.0, 0.12, "#d5472f")
    lathe([(0.10, 0.20), (0.40, 0.20), (0.43, 0.25), (0.40, 0.31), (0.335, 0.40), (0.30, 0.55), (0.26, 0.70), (0.17, 0.80),
           (0.06, 0.835)], (0, 0, 0), "#ffb42e")
    ring(0.405, 0.035, (0, 0, 0.255), "#ffdd7a", turn=(0, 0, 0))
    ring(0.07, 0.028, (0, 0, 0.88), "#ffdd7a")
    ball(0.11, (0, -0.05, 0.18), "#d5472f")
    for s in (-1, 1):
        eye((s * 0.115, -0.265, 0.575), 0.092, side=s, brow=20)
    box((0.30, 0.10, 0.09), (0, -0.335, 0.375), INK, bevel=0.035)
    teeth((0, -0.385, 0.425), 0.25, 5, 0.055)
    # The little red number it lives for.
    ball(0.125, (0.25, -0.10, 0.80), "#ff2f55", (1, 0.75, 1), glow=True)
    box((0.032, 0.03, 0.12), (0.255, -0.195, 0.80), WHITE, bevel=0.008, glow=True)


@model
def mail():
    """The letter: on wings, and fast."""
    box((0.74, 0.16, 0.50), (0, 0, 0.62), "#f3e9ff", bevel=0.05)
    plate([(-0.35, 0.235), (0.35, 0.235), (0, -0.06)], 0.05, (0, -0.105, 0.62), "#d9b8ff", bevel=0.015)
    ring(0.075, 0.028, (0, -0.115, 0.60), "#c81e5a")
    plate(heart(0.15), 0.05, (0, -0.15, 0.605), "#ff3b6b", bevel=0.012, glow=True)
    for s in (-1, 1):
        eye((s * 0.17, -0.12, 0.735), 0.088, side=s, brow=24, iris="#7a4bff")
        for i, (length, lift, shade) in enumerate(((0.50, 34, "#b89bff"), (0.40, 12, "#9a78f5"), (0.29, -10, "#7d59e0"))):
            ball(1, (s * (0.36 + length * 0.42), 0.05 + 0.02 * i, 0.70 + 0.17 * math.sin(math.radians(lift)) - i * 0.055), shade,
                 (length * 0.52, 0.045, 0.085), turn=(0, -s * lift, 0))
    box((0.30, 0.06, 0.055), (0, -0.09, 0.455), INK, bevel=0.02)
    teeth((0, -0.115, 0.48), 0.26, 6, 0.045, color="#ffffff")


@model
def phone():
    """The scroller: walks up with its screen lit."""
    shoes(0.16, 0.0, 0.13, "#2b2350")
    box((0.62, 0.15, 1.06), (0, 0, 0.74), "#241b46", bevel=0.075, seg=4)
    box((0.66, 0.10, 1.10), (0, 0.01, 0.74), "#8d7bd8", bevel=0.05, seg=3)
    box((0.53, 0.02, 0.93), (0, -0.078, 0.74), "#0c1738", bevel=0.045)
    # The face is what its screen shows.
    for s in (-1, 1):
        plate([(-0.09, 0.035), (0.09, -0.03), (0.07, -0.07), (0.0, -0.085), (-0.075, -0.05)], 0.012, (s * 0.125, -0.098, 0.93),
              "#4df3ff", glow=True, size=(-s, 1, 1))
    zig = [(-0.19, 0.06)] + [(-0.19 + 0.038 * i, 0.0 if i % 2 else 0.05) for i in range(1, 10)] + [(0.19, 0.06)]
    plate(zig + [(0.13, -0.09), (0, -0.125), (-0.13, -0.09)], 0.012, (0, -0.098, 0.70), "#4df3ff", glow=True)
    for i in range(3):
        box((0.34 - 0.08 * i, 0.01, 0.028), (-0.04 * i, -0.093, 0.49 - 0.065 * i), "#ff4fa3", bevel=0.0, glow=True)
    ball(0.02, (0, -0.09, 1.17), "#4df3ff", glow=True, detail=(10, 6))
    for s in (-1, 1):
        rod(0.045, 0.045, 0.24, (s * 0.33, 0, 0.72), INK, sides=10, turn=(-58, s * 20, 0))
        ball(0.095, (s * 0.40, -0.23, 0.86), "#ff4fa3")


@model
def tv():
    """The binge: slow, and it takes a lot of shooting."""
    for s in (-1, 1):
        for y in (-0.22, 0.24):
            rod(0.10, 0.075, 0.30, (s * 0.42, y, 0.0), "#7a3b1c", bevel=0.02)
            ball(0.13, (s * 0.42, y - 0.03, 0.06), "#ffb42e", (1, 1.2, 0.6))
    box((1.34, 0.78, 1.02), (0, 0.04, 0.78), "#19a59b", bevel=0.14, seg=5)
    box((1.18, 0.10, 0.86), (0, -0.345, 0.78), "#0d5f63", bevel=0.09, seg=4)
    box((0.80, 0.10, 0.68), (-0.15, -0.375, 0.80), "#1d0f3a", bevel=0.09, seg=4)
    for s in (-1, 1):
        ball(0.10, (-0.15 + s * 0.17, -0.41, 0.90), "#ffe45c", (1, 0.35, 1.15), glow=True)
        ball(0.045, (-0.15 + s * 0.15, -0.445, 0.89), "#1d0f3a", (1, 0.4, 1.3))
        box((0.25, 0.04, 0.06), (-0.15 + s * 0.17, -0.44, 1.04), "#ffe45c", bevel=0.015, turn=(0, -s * 20, 0), glow=True)
    box((0.46, 0.03, 0.17), (-0.15, -0.425, 0.62), "#ffe45c", bevel=0.03, glow=True)
    for i in range(5):
        box((0.018, 0.04, 0.17), (-0.15 + (i - 2) * 0.085, -0.437, 0.62), "#1d0f3a", bevel=0.0)
    for i, c in enumerate(("#ffb42e", "#ff5f4a")):
        disc(0.075, 0.07, (0.42, -0.45, 0.98 - 0.2 * i), c, bevel=0.015)
    for i in range(4):
        box((0.17, 0.03, 0.022), (0.42, -0.40, 0.62 - 0.05 * i), "#ffb42e", bevel=0.0)
    for s in (-1, 1):
        rod(0.018, 0.014, 0.52, (s * 0.05, 0.08, 1.26), "#d9d3e8", sides=8, turn=(0, s * 32, 0))
        ball(0.055, (s * 0.33, 0.08, 1.71), "#ff2f7d", glow=True)
        box((0.24, 0.34, 0.24), (s * 0.80, -0.18, 0.62), "#0d5f63", bevel=0.09, seg=4)


# ── the bosses ───────────────────────────────────────────────────────────

@model
def boss_clock():
    """The alarm clock: five more minutes, for ever."""
    for s in (-1, 1):
        rod(0.17, 0.11, 0.62, (s * 0.62, 0, 0.0), "#ffd15c", bevel=0.03, turn=(0, -s * 14, 0))
        ball(0.24, (s * 0.64, -0.08, 0.13), "#c41f3e", (1, 1.35, 0.62))
    disc(1.18, 0.86, (0, -0.44, 1.62), "#e8274b", bevel=0.13, sides=56)
    ring(1.05, 0.10, (0, -0.47, 1.62), "#ffd15c")
    disc(0.98, 0.06, (0, -0.50, 1.62), "#fff4df", sides=56)
    for i in range(12):
        a = math.pi * i / 6
        big = i % 3 == 0
        box((0.06 if big else 0.035, 0.03, 0.17 if big else 0.10), (0.84 * math.sin(a), -0.52, 1.62 + 0.84 * math.cos(a)), INK,
            bevel=0.008, turn=(0, math.degrees(a), 0))
    for s in (-1, 1):
        eye((s * 0.34, -0.53, 1.86), 0.24, side=s, brow=22, iris="#ff7a1a")
        lathe([(0.46, 0.0), (0.47, 0.05), (0.42, 0.20), (0.28, 0.33), (0.08, 0.39)], (s * 0.70, 0, 2.60), "#ffd15c",
              turn=(0, s * 30, 0))
        rod(0.05, 0.05, 0.22, (s * 0.62, 0, 2.48), INK, sides=12, turn=(0, s * 30, 0))
        ball(0.07, (s * 0.905, 0, 2.985), "#ffd15c")
    rod(0.045, 0.045, 0.34, (0, 0, 2.74), INK, sides=12)
    ball(0.15, (0, 0, 3.10), "#c41f3e", (1.5, 1, 0.8))
    lathe([(0.02, -0.03), (0.44, -0.03), (0.44, 0.03), (0.02, 0.03)], (0, -0.52, 1.24), INK, sides=36, turn=(90, 0, 0))
    teeth((0, -0.545, 1.47), 0.62, 7, 0.15)
    teeth((0, -0.545, 1.02), 0.50, 6, 0.13, up=True)
    ball(0.17, (0, -0.52, 1.12), "#ff4f7d", (1.3, 0.35, 0.7))


@model
def boss_phone():
    """The endless feed, in a crown."""
    for s in (-1, 1):
        rod(0.16, 0.16, 0.5, (s * 0.45, 0, 0.0), INK, bevel=0.02)
        ball(0.26, (s * 0.45, -0.10, 0.15), "#5b36d6", (1, 1.4, 0.65))
    box((1.86, 0.44, 2.86), (0, 0, 1.92), "#9c86ff", bevel=0.20, seg=5)
    box((1.78, 0.50, 2.78), (0, -0.01, 1.92), "#1d1440", bevel=0.18, seg=5)
    box((1.56, 0.04, 2.48), (0, -0.262, 1.92), "#0a1230", bevel=0.10, seg=4)
    for s in (-1, 1):
        plate([(-0.30, 0.13), (0.30, -0.10), (0.24, -0.23), (0.0, -0.29), (-0.25, -0.17)], 0.03, (s * 0.38, -0.30, 2.50), "#ff3fa4",
              glow=True, size=(-s, 1, 1))
        ball(0.07, (s * 0.35, -0.31, 2.38), WHITE, (1, 0.4, 1), glow=True)
    zig = [(-0.58, 0.18)] + [(-0.58 + 0.097 * i, 0.0 if i % 2 else 0.15) for i in range(1, 12)] + [(0.58, 0.18)]
    plate(zig + [(0.42, -0.24), (0.2, -0.36), (-0.2, -0.36), (-0.42, -0.24)], 0.03, (0, -0.30, 1.76), "#ff3fa4", glow=True)
    for i in range(3):
        disc(0.075, 0.03, (-0.58, -0.30, 1.16 - 0.21 * i), "#4df3ff", sides=20, glow=True)
        box((0.92 - 0.2 * i, 0.03, 0.075), (0.02 - 0.1 * i, -0.285, 1.16 - 0.21 * i), "#4d7bff", bevel=0.0, glow=True)
    # A crack across one corner: somebody has fought it before.
    for a, b in (((0.72, 3.0), (0.45, 2.82)), ((0.45, 2.82), (0.52, 2.70)), ((0.45, 2.82), (0.25, 2.86)), ((0.52, 2.70), (0.70, 2.62))):
        dx, dz = b[0] - a[0], b[1] - a[1]
        box((math.hypot(dx, dz), 0.012, 0.018), ((a[0] + b[0]) / 2, -0.292, (a[1] + b[1]) / 2), "#8fb0ff", bevel=0.0,
            turn=(0, -math.degrees(math.atan2(dz, dx)), 0), glow=True)
    lathe([(0.50, 0.0), (0.54, 0.02), (0.54, 0.20), (0.50, 0.22)], (0, 0, 3.32), GOLD, sides=36)
    for i in range(7):
        a = 2 * math.pi * i / 7 - math.pi / 2
        x, y = 0.50 * math.cos(a), 0.50 * math.sin(a)
        rod(0.13, 0.01, 0.34, (x, y, 3.50), GOLD, sides=10)
        ball(0.06, (x, y, 3.86), "#ff3f6e" if i % 2 else "#4df3ff", glow=True, detail=(12, 8))


@model
def boss_calendar():
    """Monday."""
    for s in (-1, 1):
        rod(0.16, 0.16, 0.45, (s * 0.60, 0, 0.0), INK, bevel=0.02)
        ball(0.27, (s * 0.60, -0.10, 0.15), "#1f3fae", (1, 1.35, 0.62))
    box((2.36, 0.52, 2.36), (0, 0.05, 1.62), "#274fd0", bevel=0.15, seg=5)
    for i in range(3):   # a pad of days, each a little askew
        box((2.12, 0.06, 1.72), (0, -0.25 - 0.045 * i, 1.40), "#fff7ea" if i % 2 == 0 else "#dcd2c4", bevel=0.03,
            turn=(0, (1.6, -1.1, 0)[i], 0))
    box((2.30, 0.16, 0.52), (0, -0.30, 2.50), "#ff4a4a", bevel=0.08, seg=4)
    for i in range(5):
        x = (i - 2) * 0.44
        ring(0.15, 0.035, (x, -0.10, 2.83), "#e9e4f5", turn=(0, 90, 0))
        disc(0.06, 0.03, (x, -0.392, 2.52), "#8f1f2e", sides=16)
    for s in (-1, 1):
        eye((s * 0.46, -0.42, 1.78), 0.26, side=s, brow=24, iris="#2f6bff")
        # Horns, in rings that get smaller as they curl in.
        for i in range(6):
            a = math.radians(10 + 17 * i)
            ball(0.19 - 0.024 * i, (s * (0.86 + 0.34 * math.sin(a)), 0.05, 2.80 + 0.13 * i + 0.10 * math.sin(a)),
                 "#ffe0b0" if i % 2 else "#f2b56b", detail=(14, 9))
    lathe([(0.02, -0.03), (0.50, -0.03), (0.50, 0.03), (0.02, 0.03)], (0, -0.40, 1.06), INK, sides=36, turn=(90, 0, 0),
          size=(1.15, 1, 0.8))
    teeth((0, -0.44, 1.38), 0.86, 8, 0.16)
    teeth((0, -0.44, 0.74), 0.60, 5, 0.14, up=True)
    # The dog-eared corner.
    plate([(0.0, 0.0), (0.36, 0.0), (0.0, 0.36)], 0.03, (0.70, -0.41, 0.56), "#c9bda9", bevel=0.01, turn=(0, 0, 0))


@model
def glove():
    """A boss's hand: it floats beside them, and comes down on the road."""
    box((0.74, 0.62, 0.62), (0, 0, 0.42), WHITE, bevel=0.22, seg=6)
    for i in range(4):
        ball(0.17, (-0.27 + 0.18 * i, -0.24, 0.24), WHITE, (0.85, 1.3, 1.1))
    ball(0.19, (0.40, -0.12, 0.46), WHITE, (0.9, 1.35, 0.9), turn=(0, 0, 25))
    lathe([(0.27, 0.0), (0.33, 0.04), (0.33, 0.16), (0.27, 0.20)], (0, 0.08, 0.70), "#ff4f7d")
    for i in range(3):
        box((0.045, 0.24, 0.05), (-0.17 + 0.17 * i, 0.02, 0.735), "#c9b8dd", bevel=0.02)


# ── the feed, Monday and the small hours ─────────────────────────────────

@model
def popup():
    """The window nobody opened. Shot, it falls into two smaller ones."""
    shoes(0.20, 0.0, 0.11, "#1c8f86")
    box((0.94, 0.16, 0.74), (0, 0.03, 0.64), "#f4f7ff", bevel=0.05)
    box((0.98, 0.20, 0.20), (0, 0.02, 0.95), "#2fd6c3", bevel=0.05)
    for i, c in enumerate(("#ffd15c", "#ff9a3d")):
        ball(0.045, (-0.38 + 0.12 * i, -0.09, 0.95), c, (1, 0.5, 1), detail=(12, 8))
    # The cross that is never where you press.
    box((0.17, 0.05, 0.15), (0.38, -0.09, 0.95), "#ff3355", bevel=0.03, glow=True)
    for t in (45, -45):
        box((0.12, 0.02, 0.026), (0.38, -0.12, 0.95), WHITE, bevel=0.0, turn=(0, t, 0), glow=True)
    for s in (-1, 1):
        eye((s * 0.17, -0.07, 0.72), 0.11, side=s, brow=22, iris="#13c4b0")
    box((0.42, 0.05, 0.12), (0, -0.07, 0.47), INK, bevel=0.04)
    teeth((0, -0.095, 0.525), 0.36, 6, 0.065)


@model
def ad():
    """Half a window, and quicker."""
    box((0.50, 0.12, 0.40), (0, 0, 0.40), "#ffe45c", bevel=0.05)
    box((0.52, 0.14, 0.12), (0, 0, 0.57), "#ff4fa3", bevel=0.03)
    for s in (-1, 1):
        eye((s * 0.105, -0.055, 0.43), 0.075, side=s, brow=24, iris="#ff4fa3")
        ball(0.075, (s * 0.12, -0.02, 0.07), "#c43f87", (0.9, 1.3, 0.7))
        rod(0.022, 0.022, 0.16, (s * 0.12, 0, 0.08), INK, sides=8)
    box((0.20, 0.03, 0.045), (0, -0.065, 0.29), INK, bevel=0.015)


@model
def drone():
    """It follows you round, and it shoots."""
    ball(0.33, (0, 0, 0.95), "#39416e", (1.1, 1, 0.82))
    ring(0.35, 0.05, (0, 0, 0.95), "#57e6ff", turn=(0, 0, 0), glow=True)
    ball(0.21, (0, -0.21, 0.97), "#0b1026", (1, 0.75, 1))
    ball(0.135, (0, -0.33, 0.97), "#ff2f55", (1, 0.6, 1), glow=True)
    ball(0.05, (0.035, -0.40, 1.01), WHITE, glow=True, detail=(10, 6))
    box((0.46, 0.14, 0.09), (0, -0.20, 1.17), INK, bevel=0.03)
    rod(0.075, 0.055, 0.34, (0, -0.10, 0.64), "#8b97c9", sides=14, turn=(80, 0, 0))
    ball(0.06, (0, -0.44, 0.70), "#ff5f8a", glow=True, detail=(12, 8))
    for sx in (-1, 1):
        for sy in (-1, 1):
            box((0.40, 0.055, 0.05), (sx * 0.36, sy * 0.22, 1.05), "#8b97c9", bevel=0.015, turn=(0, 0, sx * sy * 32))
            ring(0.17, 0.028, (sx * 0.55, sy * 0.34, 1.10), "#ff8a3d", turn=(0, 0, 0))
            box((0.31, 0.035, 0.012), (sx * 0.55, sy * 0.34, 1.11), "#dfe6ff", bevel=0.0, turn=(0, 0, 40 * sx + 25 * sy))
            ball(0.04, (sx * 0.55, sy * 0.34, 1.12), INK, detail=(10, 6))


@model
def mug():
    """The seventh coffee: it runs, and it goes off."""
    shoes(0.14, 0.0, 0.12, "#5c2c14")
    lathe([(0.20, 0.18), (0.30, 0.21), (0.33, 0.32), (0.34, 0.74), (0.355, 0.78), (0.31, 0.79), (0.30, 0.72)], (0, 0, 0), "#fff1e2")
    disc_top = [(0.001, 0.70), (0.30, 0.70), (0.30, 0.735), (0.001, 0.745)]
    lathe(disc_top, (0, 0, 0), "#ff6a1f", glow=True)
    ring(0.335, 0.03, (0, 0, 0.30), "#e8362f", turn=(0, 0, 0))
    ring(0.15, 0.045, (0.42, 0.02, 0.50), "#fff1e2")
    for i, (x, y, r) in enumerate(((-0.10, 0.02, 0.09), (0.09, -0.06, 0.075), (0.02, 0.12, 0.065))):
        ball(r, (x, y, 0.79 + 0.05 * i), "#ffd23d", glow=True, detail=(12, 8))
        rod(r * 0.7, 0.0, 0.20 + 0.04 * i, (x, y, 0.82 + 0.05 * i), "#ff8a1f", sides=8, glow=True)
    for s in (-1, 1):
        eye((s * 0.115, -0.31, 0.55), 0.095, side=s, brow=-16, iris="#ff6a1f")
    ball(0.085, (0, -0.325, 0.36), INK, (1.3, 0.4, 1))
    teeth((0, -0.355, 0.40), 0.15, 4, 0.045)


@model
def guard():
    """The ring binder, behind its shield."""
    shoes(0.20, 0.06, 0.14, "#2a2f45")
    box((0.72, 0.34, 0.98), (0, 0.10, 0.80), "#3056c9", bevel=0.06)
    box((0.62, 0.38, 0.88), (0.05, 0.10, 0.80), "#f3ead8", bevel=0.02)
    box((0.10, 0.38, 1.02), (-0.37, 0.10, 0.80), "#1f3a94", bevel=0.04)
    for s in (-1, 1):
        eye((s * 0.15, -0.09, 1.10), 0.095, side=s, brow=24, iris="#3f7bff")
    # A shield as tall as it is wide awake.
    pts = [(-0.46, 0.40), (0.0, 0.50), (0.46, 0.40), (0.44, -0.10), (0.24, -0.42), (0.0, -0.56), (-0.24, -0.42), (-0.44, -0.10)]
    plate(pts, 0.09, (0, -0.33, 0.56), "#aeb9d6", bevel=0.03)
    plate([(x * 0.82, z * 0.82) for x, z in pts], 0.05, (0, -0.36, 0.56), "#5d6a92", bevel=0.02)
    plate([(-0.17, 0.06), (-0.10, 0.13), (-0.03, 0.05), (0.14, 0.22), (0.21, 0.15), (-0.03, -0.09)], 0.03, (0, -0.39, 0.54), GOLD,
          bevel=0.008, glow=True)
    for x, z in ((-0.36, 0.82), (0.36, 0.82), (0, 0.10)):
        ball(0.035, (x, -0.345, z), GOLD, detail=(10, 6))


@model
def ghost():
    """The thing you said in 2014. It waits, then it comes straight at you."""
    lathe([(0.34, 0.16), (0.37, 0.30), (0.36, 0.62), (0.31, 0.86), (0.20, 1.02), (0.06, 1.08)], (0, 0, 0), "#d9ccff")
    for i in range(7):
        a = 2 * math.pi * i / 7
        ball(0.115, (0.27 * math.cos(a), 0.27 * math.sin(a), 0.17), "#b79cff", (1, 1, 1.25), detail=(12, 8))
    for s in (-1, 1):
        ball(0.105, (s * 0.135, -0.29, 0.76), INK, (0.85, 0.5, 1.3))
        ball(0.05, (s * 0.135, -0.345, 0.77), "#7dffcf", glow=True, detail=(12, 8))
        ball(0.115, (s * 0.38, -0.12, 0.52), "#d9ccff", (1.35, 0.9, 0.8), turn=(0, s * 24, -s * 26))
        box((0.17, 0.05, 0.04), (s * 0.15, -0.33, 0.93), INK, bevel=0.012, turn=(0, -s * -18, 0))
    ball(0.10, (0, -0.32, 0.50), INK, (1.1, 0.45, 1.35))
    ball(0.055, (0, -0.35, 0.46), "#ff5f8a", (1.2, 0.5, 0.8))


@model
def moth():
    """It carries a night light, and mends what is near it."""
    ball(0.20, (0, 0, 0.92), "#efe2c8", (0.9, 0.9, 1.15))
    ball(0.17, (0, 0.03, 0.62), "#c9a77d", (0.85, 0.85, 1.5))
    for i in range(3):
        ring(0.135 - 0.02 * i, 0.03, (0, 0.03, 0.60 - 0.11 * i), "#8a6844", turn=(0, 0, 0))
    for s in (-1, 1):
        plate([(0, 0), (0.30, 0.34), (0.66, 0.36), (0.74, 0.12), (0.50, -0.06), (0.10, -0.10)], 0.035, (s * 0.10, 0.06, 0.86),
              "#7de8c4", bevel=0.012, size=(s, 1, 1))
        plate([(0, 0), (0.42, -0.06), (0.50, -0.30), (0.28, -0.44), (0.04, -0.18)], 0.03, (s * 0.10, 0.09, 0.80), "#4fbf9f", bevel=0.01,
              size=(s, 1, 1))
        ball(0.075, (s * 0.52, 0.045, 1.06), "#fff3a8", (1, 0.25, 1), glow=True, detail=(12, 8))
        ball(0.085, (s * 0.095, -0.155, 0.96), INK, (1, 0.6, 1.15))
        ball(0.028, (s * 0.075, -0.205, 0.99), WHITE, glow=True, detail=(8, 6))
        rod(0.014, 0.010, 0.24, (s * 0.06, -0.02, 1.10), "#8a6844", sides=6, turn=(-12, s * 34, 0))
        ball(0.035, (s * 0.20, -0.07, 1.31), "#7dffcf", glow=True, detail=(10, 6))
    rod(0.012, 0.012, 0.20, (0, -0.16, 0.42), INK, sides=6)
    ball(0.10, (0, -0.16, 0.38), "#7dffcf", glow=True)
    ring(0.075, 0.018, (0, -0.16, 0.47), GOLD, turn=(0, 0, 0))


@model
def pig():
    """The piggy bank, running off with the change."""
    ball(0.38, (0, 0.04, 0.56), "#ff8fb8", (0.95, 1.12, 0.9))
    disc(0.145, 0.12, (0, -0.47, 0.58), "#ffb7d2", bevel=0.03)
    for s in (-1, 1):
        ball(0.032, (s * 0.05, -0.475, 0.58), "#a83763", (0.8, 0.4, 1.2), detail=(10, 6))
        ball(0.075, (s * 0.15, -0.33, 0.73), WHITE, (1, 0.6, 1.1))
        ball(0.042, (s * 0.15, -0.375, 0.73), INK, (1, 0.5, 1.1))
        rod(0.09, 0.01, 0.17, (s * 0.21, -0.12, 0.84), "#ff6fa3", sides=10, turn=(0, s * 26, 0))
        for y in (-0.18, 0.26):
            rod(0.075, 0.085, 0.24, (s * 0.20, y, 0.0), "#e85f92", bevel=0.015)
    box((0.055, 0.24, 0.05), (0, 0.06, 0.895), INK, bevel=0.01)
    disc(0.13, 0.04, (0, 0.06, 1.02), GOLD, bevel=0.012)
    plate(heart(0.12), 0.02, (0, 0.035, 1.02), "#fff3a8", glow=True)
    ring(0.07, 0.022, (0, 0.50, 0.62), "#ff6fa3", turn=(90, 0, 60))


@model
def block():
    """A booking: in the way."""
    box((1.12, 0.44, 0.92), (0, 0, 0.48), "#ff6a4a", bevel=0.10, seg=4)
    box((0.96, 0.06, 0.52), (0, -0.21, 0.38), "#fff7ea", bevel=0.03)
    box((1.04, 0.05, 0.13), (0, -0.215, 0.78), "#a81f2e", bevel=0.03)
    for i in range(3):
        box((0.66 - 0.16 * i, 0.02, 0.05), (-0.08 * i, -0.245, 0.53 - 0.13 * i), "#8f86a8", bevel=0.0)
    for s in (-1, 1):
        ring(0.075, 0.026, (s * 0.30, -0.05, 0.98), "#e9e4f5", turn=(0, 90, 0))
    ball(0.10, (0.40, -0.26, 0.90), "#ffe45c", (1, 0.6, 1), glow=True)


@model
def chat():
    """One of the feed's two minders."""
    ball(0.50, (0, 0, 0.95), "#ff4fa3", (1, 0.62, 0.86))
    plate([(-0.30, 0.10), (0.02, 0.0), (-0.38, -0.30)], 0.14, (0, -0.07, 0.58), "#ff4fa3", bevel=0.03)
    ball(0.41, (0, -0.10, 0.96), "#2a1040", (1, 0.62, 0.80))
    for i in range(3):
        ball(0.075, (-0.20 + 0.20 * i, -0.345, 0.80), "#4df3ff", (1, 0.5, 1), glow=True, detail=(12, 8))
    for s in (-1, 1):
        plate([(-0.10, 0.05), (0.11, -0.03), (0.07, -0.10), (-0.08, -0.06)], 0.03, (s * 0.17, -0.36, 1.10), "#ffe45c", glow=True,
              size=(-s, 1, 1))
    ball(0.14, (0.40, -0.12, 1.34), "#ff2f55", (1, 0.7, 1), glow=True)
    box((0.035, 0.03, 0.13), (0.40, -0.215, 1.34), WHITE, bevel=0.006, glow=True)


@model
def boss_moon():
    """Three in the morning."""
    outer = [(1.32 * math.cos(math.radians(a)), 1.32 * math.sin(math.radians(a))) for a in range(52, 309, 8)]
    inner = [(0.62 + 1.02 * math.cos(math.radians(a)), 1.02 * math.sin(math.radians(a))) for a in range(276, 83, -8)]
    plate(outer + inner, 0.62, (0.10, -0.30, 1.95), "#f3e7b2", bevel=0.11, seg=4)
    for x, z, r in ((-0.86, 2.55, 0.17), (-1.02, 1.72, 0.12), (-0.55, 0.98, 0.14), (-0.30, 2.93, 0.10)):
        ball(r, (x, -0.30, z), "#cdbb7a", (1, 0.35, 1))
    eye((-0.42, -0.36, 2.22), 0.27, side=1, brow=24, iris="#38e0a4")
    ball(0.30, (-0.42, -0.40, 2.02), "#b7a4e6", (1, 0.35, 0.32))    # the bag under it
    lathe([(0.02, -0.03), (0.34, -0.03), (0.34, 0.03), (0.02, 0.03)], (-0.36, -0.36, 1.50), INK, sides=30, turn=(90, 0, 0), size=(1.05, 1, 0.75))
    teeth((-0.36, -0.40, 1.70), 0.52, 6, 0.13)
    teeth((-0.36, -0.40, 1.31), 0.40, 5, 0.11, up=True)
    # The nightcap, and what hangs in its curve.
    rod(0.60, 0.10, 1.2, (0.24, 0, 2.92), "#6a3fd0", sides=30, turn=(0, 62, 0), bevel=0.03)
    ring(0.58, 0.13, (0.27, 0, 2.935), WHITE, turn=(0, 62, 0))
    ball(0.18, (1.34, 0, 3.50), WHITE)
    rod(0.018, 0.018, 0.75, (0.62, 0, 1.95), GOLD, sides=8)
    pts = []
    for i in range(10):
        a, r = math.pi * i / 5 + math.pi / 2, 0.34 if i % 2 == 0 else 0.15
        pts.append((r * math.cos(a), r * math.sin(a)))
    plate(pts, 0.14, (0.62, -0.07, 1.72), "#ffe45c", bevel=0.03, glow=True)
    for x, z, r in ((-1.10, 0.62, 0.34), (-0.60, 0.42, 0.42), (0.0, 0.38, 0.46), (0.58, 0.46, 0.38), (1.02, 0.62, 0.28)):
        ball(r, (x, 0, z), "#8f7fd6", (1.1, 0.9, 0.8))


@model
def crown():
    """On the ones that are worth more."""
    lathe([(0.24, 0.0), (0.27, 0.01), (0.27, 0.10), (0.24, 0.11)], (0, 0, 0), GOLD, sides=24)
    for i in range(5):
        a = 2 * math.pi * i / 5 - math.pi / 2
        x, y = 0.25 * math.cos(a), 0.25 * math.sin(a)
        rod(0.075, 0.008, 0.20, (x, y, 0.09), GOLD, sides=8)
        ball(0.036, (x, y, 0.31), "#ff3f6e", glow=True, detail=(10, 6))


# ── the fortress ─────────────────────────────────────────────────────────

@model
def wall():
    """Its wall: alarm bricks, spiked."""
    for z, w in ((0.20, 1.16), (0.56, 1.12)):
        for s in (-1, 1):
            box((w / 2 - 0.03, 0.44, 0.33), (s * w / 4, 0, z), "#5b4a8f" if z < 0.4 else "#6d5aa8", bevel=0.05)
    box((1.18, 0.50, 0.10), (0, 0, 0.77), GOLD, bevel=0.03)
    for i in range(4):
        rod(0.085, 0.0, 0.26, (-0.42 + 0.28 * i, 0, 0.80), "#dfe6ff", sides=8)
    box((0.62, 0.02, 0.05), (0, -0.235, 0.385), "#ff4f7d", bevel=0.0, glow=True)


@model
def cannon():
    """It aims at you."""
    lathe([(0.62, 0.0), (0.66, 0.05), (0.60, 0.22), (0.46, 0.28)], (0, 0, 0), "#4a3a86")
    ring(0.60, 0.05, (0, 0, 0.12), GOLD, turn=(0, 0, 0))
    for s in (-1, 1):
        rod(0.33, 0.33, 0.13, (s * 0.40 - 0.065, 0.05, 0.36), "#8b4a22", bevel=0.03, turn=(0, 90, 0))
    rod(0.33, 0.27, 1.05, (0, 0.38, 0.56), "#2c3152", sides=26, turn=(76, 0, 0), bevel=0.03)
    ball(0.33, (0, 0.40, 0.55), "#2c3152")
    for t, r in ((0.35, 0.34), (0.72, 0.32), (1.02, 0.33)):
        y, z = 0.38 - t * math.sin(math.radians(76)), 0.56 + t * math.cos(math.radians(76))
        ring(r - 0.02, 0.05, (0, y, z), GOLD, turn=(76, 0, 0))
    ball(0.22, (0, -0.655, 0.815), "#ff3f3f", (1, 0.35, 1), glow=True)
    for s in (-1, 1):
        eye((s * 0.15, -0.12, 0.98), 0.115, side=s, brow=24, iris="#ff3f3f")


@model
def mortar():
    """It aims at where you are standing."""
    lathe([(0.66, 0.0), (0.70, 0.06), (0.62, 0.26), (0.50, 0.32)], (0, 0, 0), "#8a5a34")
    lathe([(0.42, 0.24), (0.52, 0.34), (0.56, 0.62), (0.52, 0.92), (0.60, 0.98), (0.60, 1.08), (0.46, 1.09), (0.42, 0.86)], (0, 0, 0), "#566093")
    lathe([(0.001, 0.92), (0.44, 0.92), (0.44, 0.95), (0.001, 0.96)], (0, 0, 0), "#ffb03a", glow=True)
    ring(0.555, 0.055, (0, 0, 0.62), GOLD, turn=(0, 0, 0))
    for i in range(6):
        a = 2 * math.pi * i / 6 + math.pi / 6
        ball(0.055, (0.60 * math.cos(a), 0.60 * math.sin(a), 0.62), "#ffe45c", detail=(10, 6))
    for s in (-1, 1):
        eye((s * 0.19, -0.50, 0.78), 0.125, side=s, brow=22, iris="#ff8a1f")
    box((0.34, 0.05, 0.09), (0, -0.545, 0.47), INK, bevel=0.03)
    teeth((0, -0.57, 0.505), 0.28, 5, 0.05)


@model
def tower():
    """The router: three bars, all of them for you."""
    lathe([(0.56, 0.0), (0.60, 0.05), (0.48, 0.24), (0.36, 0.30)], (0, 0, 0), "#2d2150")
    lathe([(0.34, 0.26), (0.24, 0.60), (0.21, 1.30), (0.27, 1.42)], (0, 0, 0), "#4a3a86")
    for i in range(3):
        ring(0.29 - 0.035 * i, 0.035, (0, 0, 0.62 + 0.24 * i), "#57e6ff", turn=(0, 0, 0), glow=True)
    box((0.98, 0.52, 0.34), (0, 0, 1.60), "#e9edff", bevel=0.09, seg=4)
    box((0.80, 0.05, 0.20), (0, -0.25, 1.60), "#0b1026", bevel=0.04)
    for s in (-1, 1):
        plate([(-0.10, 0.05), (0.11, -0.03), (0.07, -0.09), (-0.08, -0.05)], 0.02, (s * 0.20, -0.285, 1.61), "#57e6ff", glow=True, size=(-s, 1, 1))
        rod(0.035, 0.022, 0.62, (s * 0.40, 0.12, 1.74), "#2d2150", sides=10, turn=(0, s * 14, 0))
        ball(0.07, (s * 0.55, 0.12, 2.37), "#57e6ff", glow=True, detail=(12, 8))
    ball(0.15, (0, 0, 1.94), "#57e6ff", glow=True)
    ring(0.21, 0.025, (0, 0, 1.94), GOLD, turn=(18, 12, 0))


@model
def vault():
    """What it took from you."""
    box((1.10, 0.92, 0.96), (0, 0, 0.52), "#c98a2b", bevel=0.09, seg=4)
    for x in (-0.44, 0.44):
        box((0.15, 0.98, 1.00), (x, 0, 0.52), "#7a4a1c", bevel=0.04)
    disc(0.34, 0.12, (0, -0.47, 0.54), "#ffe9a3", bevel=0.03, sides=30)
    ring(0.22, 0.03, (0, -0.60, 0.54), "#7a4a1c")
    plate(heart(0.24), 0.05, (0, -0.62, 0.55), "#ff3b6b", bevel=0.01, glow=True)
    for i, (x, y, z) in enumerate(((-0.24, 0.05, 1.04), (0.06, -0.12, 1.05), (0.28, 0.12, 1.03), (0.0, 0.2, 1.10), (-0.05, 0.0, 1.15))):
        rod(0.15, 0.15, 0.055, (x, y, z), GOLD, sides=18, bevel=0.012, turn=(12 * (i - 2), 14 * (i % 3 - 1), 0))


@model
def hq():
    """The headquarters: everything you were going to do, in one building."""
    lathe([(1.30, 0.0), (1.36, 0.08), (1.24, 0.34), (1.10, 0.40)], (0, 0, 0), "#2d2150", sides=40)
    box((1.70, 1.30, 1.50), (0, 0, 1.08), "#6a3fb0", bevel=0.12, seg=4)
    box((1.40, 1.36, 0.16), (0, 0, 1.86), GOLD, bevel=0.05)
    box((1.24, 1.0, 0.70), (0, 0, 2.20), "#8a55d6", bevel=0.10, seg=4)
    for s in (-1, 1):
        rod(0.34, 0.30, 2.15, (s * 0.92, -0.38, 0.25), "#7a49c4", sides=22, bevel=0.03)
        rod(0.44, 0.02, 0.78, (s * 0.92, -0.38, 2.36), "#ff4f8a", sides=22)
        ball(0.075, (s * 0.92, -0.38, 3.16), "#ffe45c", glow=True)
        ring(0.33, 0.045, (s * 0.92, -0.38, 2.34), GOLD, turn=(0, 0, 0))
        plate([(-0.09, -0.16), (0.09, -0.16), (0.09, 0.08), (0, 0.17), (-0.09, 0.08)], 0.03, (s * 0.92, -0.715, 1.62), "#ffe45c", glow=True)
        plate([(-0.17, 0.08), (0.19, -0.05), (0.13, -0.15), (-0.13, -0.10)], 0.04, (s * 0.27, -0.53, 2.32), "#ffe45c", glow=True, size=(-s, 1, 1))
    # The door is its mouth.
    plate([(-0.36, 0.0), (0.36, 0.0), (0.36, 0.50), (0.25, 0.72), (0, 0.82), (-0.25, 0.72), (-0.36, 0.50)], 0.06, (0, -0.69, 0.40), INK, bevel=0.02)
    teeth((0, -0.71, 1.12), 0.56, 5, 0.19)
    teeth((0, -0.71, 0.42), 0.56, 4, 0.16, up=True)
    rod(0.03, 0.03, 0.95, (0, 0, 2.50), "#dfe6ff", sides=8)
    plate([(0, 0.0), (0.62, 0.10), (0.46, 0.24), (0.62, 0.40), (0, 0.44)], 0.03, (0.02, 0, 2.98), "#ff3355", bevel=0.008)
    plate([(-0.07, 0.06), (0.09, -0.02), (0.06, -0.06), (-0.06, -0.04)], 0.012, (0.24, -0.018, 3.22), WHITE, glow=True)


@model
def rubble():
    """Where a building was."""
    for i, (x, y, r, t) in enumerate(((-0.36, 0.0, 0.24, 20), (0.05, -0.16, 0.30, 50), (0.40, 0.10, 0.22, -15), (0.0, 0.26, 0.26, 70),
                                      (-0.14, 0.10, 0.20, 35), (0.26, -0.28, 0.13, 10), (-0.44, -0.30, 0.12, 60))):
        box((r * 1.5, r * 1.2, r), (x, y, r * 0.42), ("#4a3a68", "#5f4d84", "#3a2d54")[i % 3], bevel=0.04, turn=(t * 0.4, t * 0.3, t))
    ball(0.10, (0.10, -0.05, 0.30), "#ff8a3d", glow=True, detail=(10, 6))


# ── along the way ────────────────────────────────────────────────────────

@model
def coin():
    disc(0.20, 0.07, (0, -0.035, 0.24), GOLD, bevel=0.018, sides=22)
    plate(heart(0.19), 0.10, (0, -0.05, 0.245), "#fff3a8", glow=True)


@model
def helper():
    """The little ones that fly along and shoot."""
    ball(0.20, (0, 0, 0), "#fff0fa", (1.1, 1, 0.95))
    ball(0.15, (0, -0.10, 0.01), "#1d0f3a", (1.1, 0.75, 0.85))
    for s in (-1, 1):
        ball(0.026, (s * 0.06, -0.205, 0.03), "#ff7ab8", (1, 0.5, 1.5), glow=True, detail=(10, 6))
        plate([(0, 0), (0.12, 0.13), (0.30, 0.13), (0.24, 0.0), (0.10, -0.06)], 0.03, (s * 0.18, 0.05, 0.02), "#ffb7dc", bevel=0.01, size=(s, 1, 1))
    ball(0.045, (0, 0, 0.27), "#ff3b8a", glow=True, detail=(12, 8))
    rod(0.012, 0.012, 0.09, (0, 0, 0.17), GOLD, sides=6)
    rod(0.045, 0.035, 0.16, (0, 0.10, -0.13), "#ff6bb5", sides=12, turn=(-90, 0, 0))


@model
def billboard():
    """The feed's city: a mast with a sign on each side."""
    box((0.46, 0.46, 0.18), (0, 0, 0.09), "#10243a", bevel=0.05)
    rod(0.09, 0.07, 3.3, (0, 0, 0.1), "#1c3a5a")
    for z, c, w in ((2.75, "#ff3fa4", 1.0), (2.05, "#35e8ff", 0.74)):
        box((w, 0.16, 0.52), (0.25, 0, z), "#0b1428", bevel=0.05)
        for y in (-0.095, 0.095):
            box((w - 0.12, 0.02, 0.40), (0.25, y, z), c, bevel=0.03, glow=True)
            for i in range(3):
                box(((w - 0.3) * (1 - 0.22 * i), 0.012, 0.045), (0.25 - 0.06 * i, y * 1.16, z + 0.11 - 0.11 * i), "#0b1428", bevel=0.0)
    ball(0.08, (0, 0, 3.46), "#ff3355", glow=True)


@model
def cabinet():
    """Monday's: files, and more files."""
    box((0.74, 0.66, 2.7), (0, 0, 1.36), "#1f6d6a", bevel=0.04)
    for i in range(4):
        out = 0.22 if i == 2 else 0.0
        box((0.05 + out, 0.56, 0.54), (0.38 + out / 2, 0, 0.42 + 0.63 * i), "#2f928c", bevel=0.02)
        box((0.05, 0.22, 0.05), (0.43 + out, 0, 0.47 + 0.63 * i), GOLD, bevel=0.012)
        box((0.012, 0.18, 0.08), (0.415 + out, 0, 0.57 + 0.63 * i), "#fff3d0", bevel=0.0, glow=True)
    for i in range(5):
        box((0.10, 0.44, 0.34), (0.30 + 0.05 * i, 0, 1.92), "#fff1d6" if i % 2 else "#ffd9a0", bevel=0.005, turn=(0, 6 * (i - 2), 0))
    for i in range(4):
        box((0.60 - 0.05 * i, 0.50, 0.10), (0.02 * (i % 2), 0, 2.76 + 0.10 * i), "#fff1d6" if i % 2 else "#e9c78c", bevel=0.01, turn=(0, 0, 9 * (i - 1.5)))


@model
def obelisk():
    """The small hours: a stone, and a clock that has stopped."""
    rod(0.42, 0.24, 2.5, (0, 0, 0), "#1c1a34", sides=5)
    rod(0.24, 0.0, 0.42, (0, 0, 2.5), "#2c2852", sides=5)
    for z, r in ((0.5, 0.40), (1.75, 0.31)):
        ring(r, 0.022, (0, 0, z), "#7dffcf", turn=(0, 0, 0), glow=True)
    disc(0.30, 0.08, (0.0, -0.40, 1.16), "#cbbdf2", bevel=0.02, sides=24)
    ring(0.29, 0.035, (0, -0.41, 1.16), GOLD)
    for length, turn in ((0.21, 90), (0.14, 0)):
        a = math.radians(turn)
        box((0.028, 0.015, length), (math.sin(a) * length / 2, -0.42, 1.16 + math.cos(a) * length / 2), INK, bevel=0.0, turn=(0, turn, 0))
    for i in range(3):
        a = 2.1 * i
        ball(0.05, (0.5 * math.cos(a), 0.5 * math.sin(a), 2.1 + 0.28 * i), "#7dffcf", glow=True, detail=(8, 6))


@model
def chest():
    """Shot open for what is in it."""
    box((1.15, 0.76, 0.56), (0, 0, 0.31), "#7a3fb8", bevel=0.05)
    lid = [(0.38 * math.cos(math.pi * i / 10), 0.30 * math.sin(math.pi * i / 10)) for i in range(11)]
    plate(lid, 1.15, (0.575, 0, 0.60), "#9a55db", bevel=0.02, turn=(0, 0, 90))
    for x in (-0.48, 0.0, 0.48):
        box((0.13, 0.82, 0.60), (x, 0, 0.31), GOLD, bevel=0.03)
        plate([(px * 1.07, pz * 1.09) for px, pz in lid], 0.13, (x + 0.065, 0, 0.60), GOLD, bevel=0.015, turn=(0, 0, 90))
    box((1.10, 0.70, 0.05), (0, 0, 0.605), "#fff0a8", bevel=0.0, glow=True)
    disc(0.17, 0.10, (0, -0.47, 0.55), "#fff3c4", bevel=0.02)
    plate(heart(0.17), 0.04, (0, -0.49, 0.555), "#ff3b6b", bevel=0.01, glow=True)


@model
def post():
    """One side of a gate."""
    box((0.44, 0.44, 0.22), (0, 0, 0.11), "#2d2150", bevel=0.06)
    box((0.26, 0.26, 2.5), (0, 0, 1.40), "#4a3a86", bevel=0.06)
    for z in (0.55, 1.35, 2.15):
        box((0.31, 0.31, 0.10), (0, 0, z), GOLD, bevel=0.03)
    box((0.05, 0.29, 2.0), (0, 0, 1.38), "#ffffff", bevel=0.0, glow=True)
    ball(0.20, (0, 0, 2.80), "#ffffff", glow=True)
    ring(0.21, 0.035, (0, 0, 2.80), GOLD, turn=(0, 0, 0))


@model
def lamp():
    """The road's edge: a lamp that leans in."""
    box((0.40, 0.40, 0.16), (0, 0, 0.08), "#2d2150", bevel=0.05)
    rod(0.085, 0.055, 2.7, (0, 0, 0.1), "#4a3a86")
    for i in range(7):
        a = math.radians(90 * i / 6)
        ball(0.062, (0.42 * (1 - math.cos(a)), 0, 2.8 + 0.42 * math.sin(a)), "#4a3a86", detail=(12, 8))
    rod(0.02, 0.02, 0.24, (0.42, 0, 2.98), GOLD, sides=8)
    plate(heart(0.52), 0.18, (0.42, -0.09, 2.74), "#ff7ab8", bevel=0.05, glow=True)
    ring(0.075, 0.02, (0, 0, 1.2), GOLD, turn=(0, 0, 0))
    ring(0.07, 0.02, (0, 0, 2.2), GOLD, turn=(0, 0, 0))


@model
def rail():
    """Two metres of the road's edge, along the way (Y)."""
    box((0.30, 2.0, 0.24), (0, 0, 0.06), "#3a2c6b", bevel=0.05)
    box((0.12, 2.0, 0.06), (0, 0, 0.20), "#ff6bb5", bevel=0.0, glow=True)
    for y in (-0.75, 0.75):
        box((0.36, 0.14, 0.32), (0, y, 0.08), GOLD, bevel=0.04)


@model
def blaster():
    """The companion's: built along the thumb (up, here) with the grip in the
    fist, like the other hand props (assets/vrma/roam/props.json)."""
    # Here x is across, y is the back of the hand's way, z is the barrel's.
    rod(0.021, 0.024, 0.15, (0, 0.0, -0.08), INK, sides=14)
    lathe([(0.030, 0.06), (0.052, 0.075), (0.060, 0.12), (0.060, 0.24), (0.050, 0.28), (0.036, 0.30)], (0, 0, 0), "#fff0fa", sides=28)
    ring(0.061, 0.008, (0, 0, 0.135), GOLD, turn=(0, 0, 0))
    ring(0.061, 0.008, (0, 0, 0.225), GOLD, turn=(0, 0, 0))
    lathe([(0.032, 0.29), (0.032, 0.42), (0.046, 0.43), (0.050, 0.47), (0.040, 0.485)], (0, 0, 0), "#ff6bb5", sides=24)
    lathe([(0.001, 0.480), (0.034, 0.482), (0.030, 0.492), (0.001, 0.494)], (0, 0, 0), "#fff6c9", sides=20, glow=True)
    for i in range(3):
        ring(0.034, 0.006, (0, 0, 0.32 + 0.03 * i), "#8ff3ff", turn=(0, 0, 0), glow=True)
    for s in (0, 180):
        plate(heart(0.075), 0.012, (0, -0.066 if s == 0 else 0.066, 0.18), "#ff2f6e", glow=True, bevel=0.003, turn=(0, 0, s))
    for i in range(3):
        a = 2 * math.pi * i / 3 + math.pi / 6
        box((0.012, 0.055, 0.10), (0.062 * math.cos(a), 0.062 * math.sin(a), 0.085), "#c43fae", bevel=0.004,
            turn=(0, 0, math.degrees(a) - 90))


# ── putting them together ────────────────────────────────────────────────

def _directions(n):
    out = []
    for i in range(n):   # evenly over the upper half
        z = (i + 0.5) / n
        a = i * 2.399963
        r = math.sqrt(1 - z * z)
        out.append(Vector((r * math.cos(a), r * math.sin(a), z)))
    return out


DIRS = _directions(40)


def assemble(name):
    global detail_now
    PARTS.clear()
    detail_now = SWARM.get(name, 1.0)
    MODELS[name]()
    deps = bpy.context.evaluated_depsgraph_get()
    verts, faces, cols, glows = [], [], [], []
    for o in PARTS:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(deps))
        base = len(verts)
        verts += [v.co.copy() for v in me.vertices]
        for p in me.polygons:
            faces.append([base + i for i in p.vertices])
            cols.append(tuple(o["color"]))
            glows.append(bool(o["glow"]))
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(me)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    for p, g in zip(mesh.polygons, glows):
        p.material_index = 1 if g else 0
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for m in ("body", "glow"):
        mesh.materials.append(bpy.data.materials.get(m) or bpy.data.materials.new(m))
    # Corners sharper than 38 degrees stay sharp.
    bm = bmesh.new()
    bm.from_mesh(mesh)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(38):
            e.smooth = False
    tree = BVHTree.FromBMesh(bm)
    bm.to_mesh(mesh)
    bm.free()
    top = max(v.z for v in verts)
    reach = 0.45 * top
    paint = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    seen = {}
    rnd = random.Random(7)
    for p in mesh.polygons:
        for li in p.loop_indices:
            vi = mesh.loops[li].vertex_index
            n = Vector(mesh.corner_normals[li].vector)
            key = (vi, round(n.x, 1), round(n.y, 1), round(n.z, 1))
            if key not in seen:
                co = mesh.vertices[vi].co
                spin = Matrix.Rotation(rnd.random() * 6.28, 3, "Z")
                turn = Vector((0, 0, 1)).rotation_difference(n).to_matrix()
                open_ = 0
                for d in DIRS:
                    w = turn @ (spin @ d)
                    hit = tree.ray_cast(co + n * 0.004 * top, w, reach)
                    ground = name not in ("blaster", "glove", "helper", "crown") and w.z < -0.05 and -co.z / w.z < reach
                    if hit[0] is None and not ground:
                        open_ += 1
                    elif hit[0] is not None:
                        open_ += 0.75 * hit[3] / reach
                seen[key] = open_ / len(DIRS)
            c = cols[p.index]
            if p.material_index == 0:
                ao = min(1.0, 0.28 + 0.85 * seen[key])
                up = 0.90 + 0.16 * (mesh.vertices[vi].co.z / top)
                # Shade leans to violet, the colour of the road's sky.
                c = tuple(x * ao * up + (1 - ao) * s * 0.10 for x, s in zip(c, (0.45, 0.16, 0.75)))
            paint.data[li].color = (*[min(1.0, x) for x in c], 1.0)
    mesh.color_attributes.active_color = paint
    return obj


def main():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    objs = [assemble(n) for n in MODELS]
    for m in ("body", "glow"):   # the exporter only writes colours a material uses
        mat = bpy.data.materials[m]
        mat.use_nodes = True
        nt = mat.node_tree
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Color"
        bsdf = nt.nodes["Principled BSDF"]
        nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.35
        if m == "glow":
            nt.links.new(vc.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = 1.4
    for o in objs:
        o.data.calc_loop_triangles()
        print("MODEL", o.name, len(o.data.loop_triangles), "tris")
        o.select_set(True)
    if PREVIEW:
        preview(objs)
    bpy.ops.export_scene.gltf(filepath=OUT, use_selection=True, export_format="GLB", export_apply=True,
                              export_animations=False, export_vertex_color="ACTIVE", export_texcoords=False)
    print("WROTE", OUT, os.path.getsize(OUT))


def preview(objs):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 1800, 900
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.25, 0.18, 0.4, 1)
    scene.world = world
    for at, power, color in (((-6, -8, 9), 1400, (1, 0.93, 0.9)), ((8, -4, 5), 700, (1, 0.5, 0.8))):
        light = bpy.data.lights.new("l", "AREA")
        light.energy, light.size, light.color = power, 5, color
        lo = bpy.data.objects.new("l", light)
        lo.location = at
        lo.rotation_euler = (Vector((0, 0, 1)) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lo)
    cam = bpy.data.cameras.new("c")
    cam.type = "ORTHO"
    co = bpy.data.objects.new("c", cam)
    scene.collection.objects.link(co)
    scene.camera = co
    sheets = {
        "small": (["bell", "mail", "phone", "tv", "chest", "post", "lamp", "rail", "glove", "blaster"], 1.75, 1.4),
        "foes": (["popup", "ad", "drone", "mug", "guard", "ghost", "moth", "pig", "block", "chat"], 1.6, 0.8),
        "big": (["boss_clock", "boss_phone", "boss_calendar", "boss_moon"], 3.6, 1.7),
        "fort": (["wall", "cannon", "mortar", "tower", "vault", "hq", "rubble"], 2.4, 1.3),
        "props": (["billboard", "cabinet", "obelisk", "coin", "helper", "crown"], 2.0, 1.4),
    }
    for file, (names, gap, look) in sheets.items():
        for o in objs:
            o.hide_render = o.name not in names
            if o.name in names:
                k = 6 if o.name == "blaster" else 2 if o.name in ("coin", "helper", "crown") else 1
                o.location = ((names.index(o.name) - (len(names) - 1) / 2) * gap, 0, 0.6 if o.name in ("blaster", "helper") else 0)
                o.scale = (k, k, k)
        cam.ortho_scale = gap * len(names) * 1.04
        eye_ = Vector((3, -14, 7))
        co.location = eye_ + Vector((0, 0, look))
        co.rotation_euler = (-eye_).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(PREVIEW, file + ".png")
        bpy.ops.render.render(write_still=True)
    for o in objs:
        o.hide_render = False
        o.location, o.scale = (0, 0, 0), (1, 1, 1)


main()
