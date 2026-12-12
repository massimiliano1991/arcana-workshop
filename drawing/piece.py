#!/usr/bin/env python3
"""piece.py: look at a 3D piece written as JSON, or at an OBJ. One file, no browser, nothing to install (Python 3.8 or newer).

  python3 piece.py mypiece.json -o out.png    a picture: big from two sides, then as small as it is on the map
  python3 piece.py mypiece.json --text        the same thing in letters and numbers, if you don't see pictures
  python3 piece.py mypiece.json --check       only the checks: exit 0 = nothing to fix, 1 = something to fix

  python3 piece.py mymodel.obj -o out.png     all of this works on an OBJ too: colours from its .mtl (Kd) or its vertices

  --clay              everything in one clay colour: if you can't tell what it is like this, colour won't save it
  --kind house        check the weight, in triangles: tree 150, house 900, vehicle 900, block 1800 (a row of houses,
                      a factory, a mine), landmark 2600 (a church, a palace, a station, an ironworks)
  --turn 28           how the piece is turned, in degrees
  --variant 1         draw one of its colour variants (0 is the first)
  --yup               the OBJ has y up instead of z: Blender exports like that, if you don't tell it otherwise

The language of the pieces is in CONTRACT.md.
"""
import argparse, difflib, json, math, os, re, struct, sys, zlib
from collections import Counter

# ------------------------------------------------------------------------------------------------ colours and light

PALETTE = {
    "calce": "#f3e9d6", "crema": "#ecd9b4", "ocra": "#dfb169", "rosa": "#dda188", "terracotta": "#c97f5c", "pietra": "#b9ac98",
    "pietra_scura": "#8d8373", "mattone": "#b0614a", "legno": "#9a6b43", "legno_chiaro": "#c39a66", "legno_scuro": "#5f432c",
    "fango": "#cfa878", "tegola": "#c65f3b", "tegola_b": "#d3744a", "tegola_c": "#b04f33", "ardesia": "#66707c",
    "lamiera": "#93a3a8", "paglia": "#d9b35c", "rame": "#6fa58f", "oro": "#e2b24a", "ferro": "#4b5158", "ferro_chiaro": "#8a949c",
    "ruggine": "#9c5436", "gomma": "#2e2c2d", "cromo": "#cfd6da", "vetro": "#7fb0c4", "vetro_scuro": "#35505f", "rosso": "#c8402f",
    "blu": "#2f6f9f", "verde": "#3f7f5c", "giallo": "#e8b33a", "bianco": "#f6f2e8", "nero": "#2a2624", "arancio": "#e07a35",
    "azzurro": "#79b4cf", "prugna": "#7b4a63", "erba": "#9fb35c", "foglia": "#6f9a4a", "foglia_b": "#86ab50",
    "foglia_scura": "#4d7a44", "cipresso": "#3f6a49", "abete": "#3d6b58", "abete_b": "#4b7a5c", "olivo": "#9aa877",
    "pino": "#5d8a4c", "palma": "#6c9b4f", "tronco": "#7a5638", "terra": "#a37f55", "terra_scura": "#7a5c40", "sabbia": "#e6cf99",
    "roccia": "#a39a91", "roccia_scura": "#7d7670", "neve": "#f8f8f5", "acqua": "#5b98ba", "grano": "#e9c250", "sacco": "#d8c08d",
    "minerale": "#a5563b", "carbone": "#3a3636", "cassa": "#c08f55", "cassa_blu": "#6f9fc0", "fieno": "#dcb95e",
    "finestra": "#4f6670", "porta": "#6d4630", "persiana": "#5f8a6b", "persiana_b": "#7a4f3a", "ombra": "#6a5a48"}
ENGLISH = {   # what a hand may write by habit -> the palette's name
    "white": "bianco", "whitewash": "calce", "plaster": "calce", "cream": "crema", "beige": "crema", "ivory": "crema", "ochre": "ocra",
    "pink": "rosa", "stone": "pietra", "grey": "pietra", "gray": "pietra", "concrete": "pietra", "brick": "mattone", "wood": "legno",
    "timber": "legno", "brown": "legno", "oak": "legno", "plank": "legno_chiaro", "mud": "fango", "tan": "fango", "tile": "tegola",
    "tiles": "tegola", "roof": "tegola", "slate": "ardesia", "tin": "lamiera", "metal": "ferro_chiaro", "steel": "ferro_chiaro",
    "straw": "paglia", "thatch": "paglia", "copper": "rame", "teal": "rame", "gold": "oro", "brass": "oro", "iron": "ferro",
    "silver": "cromo", "chrome": "cromo", "rust": "ruggine", "rubber": "gomma", "tire": "gomma", "tyre": "gomma", "glass": "vetro",
    "window": "finestra", "fir": "abete", "cypress": "cipresso", "pine": "pino", "olive": "olivo", "palm": "palma", "red": "rosso", "blue": "blu", "navy": "blu", "green": "verde", "yellow": "giallo", "black": "nero",
    "orange": "arancio", "sky": "azzurro", "purple": "prugna", "grass": "erba", "leaf": "foglia", "leaves": "foglia", "foliage": "foglia",
    "trunk": "tronco", "bark": "tronco", "earth": "terra", "dirt": "terra", "soil": "terra", "sand": "sabbia", "rock": "roccia",
    "snow": "neve", "water": "acqua", "wheat": "grano", "grain": "grano", "sack": "sacco", "rope": "sacco", "cloth": "sacco",
    "canvas": "sacco", "linen": "sacco", "ore": "minerale", "coal": "carbone", "crate": "cassa", "hay": "fieno", "door": "porta",
    "shutter": "persiana", "shutters": "persiana", "shadow": "ombra", "dark": "ombra"}
EYE = 48                          # the eye of the map: degrees above the horizon, no perspective
GRASS, CLAY = "#a9b76a", "#d8d0c4"
HEAVY, MOST = 5 * 2 ** 20, 8000    # a file may come from a stranger: no more bytes and no more triangles than this
LIMITS = {"tree": 150, "house": 900, "vehicle": 900, "block": 1800, "landmark": 2600}


def linear(c): return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def srgb(v): return int(255 * (12.92 * v if v <= 0.0031308 else 1.055 * min(v, 1.0) ** (1 / 2.4) - 0.055) + 0.5)
def from_hex(h): return tuple(linear(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5))


def colour(name, swap=None):      # "tegola*0.9" -> linear red, green, blue
    base, *k = name.split("*")
    base = (swap or {}).get(base) or base
    return tuple(min(1.0, c * float(k[0] if k else 1)) for c in from_hex(PALETTE.get(base, base)))


def lab(rgb):                     # linear -> CIE Lab; the first number is the lightness, 0 black to 100 white
    r, g, b = rgb
    f = [x ** (1 / 3) if x > 0.008856 else 7.787 * x + 16 / 116 for x in (
        (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089)]
    return 116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])


def seen_lab(px): return lab(tuple(linear(c / 255) for c in px))


def norm(a): l = math.hypot(*a) or 1; return tuple(x / l for x in a)


SUN = norm((-0.64, -0.46, 0.72))                                   # from the left, in front, high
SUNSHINE = [2.6 * c / math.pi for c in from_hex("#ffefd2")]        # warm, the only one that makes shadows
SKY = [1.75 * c / math.pi for c in from_hex("#c0d4f2")]            # bluish, on what looks up
BOUNCE = [1.75 * c / math.pi for c in from_hex("#f3d1a0")]         # sandy, on what looks down
FRONT = norm((0.35, -1, 0.21))                                     # a weak light from where you stand, low
FRONTLIGHT = [0.6 * c / math.pi for c in from_hex("#fff0dc")]


def lit(c, corner, sun, up, front):
    """What the eye gets of a colour: corner = 1 in the open and less in the corners, sun and front = 0..1, up = the normal's z."""
    e = (0.8, 1.15, 1.35) if c[0] > c[2] * 1.5 and c[0] >= c[1] else (1.12, 1, 0.82)     # shade turns yellow to orange, green to blue
    up = up * 0.5 + 0.5
    return bytes([srgb(c[i] * corner ** e[i] * (BOUNCE[i] + (SKY[i] - BOUNCE[i]) * up + SUNSHINE[i] * sun + FRONTLIGHT[i] * front)) for i in (0, 1, 2)])


# ------------------------------------------------------------------------------------------ the solids -> triangles
# Faces are lists of (three points, three normals or None), counterclockwise seen from outside.

def sub(a, b): return (a[0] - b[0], a[1] - b[1], a[2] - b[2])
def dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
def pair(t): return t if isinstance(t, (list, tuple)) else (t, t)


def face(F, v, ns=None):
    for i in range(1, len(v) - 1):
        F.append(((v[0], v[i], v[i + 1]), (ns[0], ns[i], ns[i + 1]) if ns else None))


def ears(P):                      # the triangles of an outline, also a concave one
    idx, T = list(range(len(P))), []
    def area(a, b, c): return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    while len(idx) > 3:
        for k in range(len(idx)):
            i, j, l = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            a, b, c = P[i], P[j], P[l]
            if area(a, b, c) <= 1e-9: continue
            if any(m not in (i, j, l) and area(a, b, P[m]) > -1e-9 and area(b, c, P[m]) > -1e-9 and area(c, a, P[m]) > -1e-9 for m in idx): continue
            T.append((i, j, l)); del idx[k]
            break
        else: break
    if len(idx) == 3: T.append(tuple(idx))
    return T


def anticlockwise(P):
    return P if sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(P, P[1:] + P[:1])) >= 0 else P[::-1]


def box(p):
    (x, y, z), (tx, ty), F = p["size"], pair(p.get("top", 1)), []
    a, b = x / 2, y / 2
    A, B = a * tx, b * ty
    g, s = [(-a, -b, 0), (a, -b, 0), (a, b, 0), (-a, b, 0)], [(-A, -B, z), (A, -B, z), (A, B, z), (-A, B, z)]
    for i in range(4): face(F, [g[i], g[i - 3], s[i - 3], s[i]])
    face(F, s); face(F, g[::-1])
    return F


def roof(x, y, z, r):             # two slopes that meet in a ridge 2r long
    a, b, F = x / 2, y / 2, []
    face(F, [(-a, -b, 0), (a, -b, 0), (r, 0, z), (-r, 0, z)]); face(F, [(a, b, 0), (-a, b, 0), (-r, 0, z), (r, 0, z)])
    face(F, [(a, -b, 0), (a, b, 0), (r, 0, z)]); face(F, [(-a, b, 0), (-a, -b, 0), (-r, 0, z)])
    face(F, [(-a, b, 0), (a, b, 0), (a, -b, 0), (-a, -b, 0)])
    return F


def quarter(F): return [(tuple((-q, p, r) for p, q, r in v), None) for v, _ in F]      # turned by 90 degrees


def gable(p):
    x, y, z = p["size"]
    return quarter(roof(y, x, z, y / 2)) if p.get("axis") == "y" else roof(x, y, z, x / 2)


def hip(p):
    x, y, z = p["size"]
    return roof(x, y, z, p.get("ridge", max(0, x - y)) / 2)


def shed(p):
    x, y, z = p["size"]
    return quarter(side({"pts": [[-y / 2, 0], [y / 2, 0], [y / 2, z]], "size": [0, x, 0]}))


def lathe(p, edges=False):        # edges: keep the border between two rings sharp
    P, n, (sx, sy, sz), F = p["pts"], p.get("n", 12), p.get("size", (1, 1, 1)), []
    smooth = p.get("smooth", True) and n > 6
    if P[0][0] > 0: P = [[0, P[0][1]]] + list(P)
    def ring(i): return math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n)
    turn = {i: ring(i) for k in range(n + 1) for i in (k, k + 0.5)}
    S = []                        # the normal of each step of the profile: outwards, up
    for a, b in zip(P, P[1:]):
        dr, dz = (b[0] - a[0]) * sx, (b[1] - a[1]) * sz
        l = math.hypot(dr, dz) or 1
        S.append((dz / l, -dr / l))
    V = []                        # and of each point: half way between two steps
    for k in range(len(P)):
        a, b = S[k - 1] if k else None, S[k] if k < len(S) else None
        if a and b:
            s = (a[0] + b[0], a[1] + b[1]); l = math.hypot(*s) or 1
            V.append((s[0] / l, s[1] / l))
        else: V.append(a or b)
    for k, (a, b) in enumerate(zip(P, P[1:])):
        sharp = edges or any(0 <= j < len(S) and S[j][0] * S[k][0] + S[j][1] * S[k][1] < 0.5 for j in (k - 1, k + 1))
        na, nb = (S[k], S[k]) if sharp else (V[k], V[k + 1])
        for i in range(n):
            put = [(a, na, i)]
            if a[0] > 0: put.append((a, na, i + 1))
            if b[0] > 0: put.append((b, nb, i + 1))
            put.append((b, nb, i if b[0] > 0 else i + 0.5))
            if len(put) < 3: continue
            face(F, [(q[0] * turn[j][0] * sx, q[0] * turn[j][1] * sy, q[1] * sz) for q, _, j in put],
                 [norm((m[0] * turn[j][0], m[0] * turn[j][1], m[1])) for _, m, j in put] if smooth else None)
    return F


def cyl(p):
    top = p.get("top", 1)
    return lathe(dict(p, pts=[[0.5, 0], [0.5 * top, 1], [0, 1]] if top > 0 else [[0.5, 0], [0, 1]]), True)


def ball(p):
    (x, y, z), n, seed, rough, smooth, F = p["size"], p.get("n", 10), p.get("seed", 0), p.get("rough", 0), p.get("smooth", True), []
    m = max(4, math.floor(n * 0.6 + 0.5))
    def h(i, j):                  # the same little chaos as in the game, number by number
        s = math.sin((i + 1) * 127.1 + (j + 1) * 311.7 + seed * 74.7) * 43758.5453
        return s - math.floor(s)
    def P(i, j):
        t, f, r = math.pi * j / m, 2 * math.pi * i / n, 1 + rough * (h(0 if j in (0, m) else i % n, j) - 0.5)
        return r * math.sin(t) * math.cos(f), r * math.sin(t) * math.sin(f), -r * math.cos(t)
    for j in range(m):
        for i in range(n):
            q = [P(i, 0), P(i + 1, 1), P(i, 1)] if j == 0 else [P(i, j), P(i + 1, j), P(i, m)] if j == m - 1 else [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]
            face(F, [(a * x / 2, b * y / 2, (c + 1) * z / 2) for a, b, c in q], [norm((a / (x or 1), b / (y or 1), c / (z or 1))) for a, b, c in q] if smooth else None)
    return F


def dome(p):
    pts = [[0.5 * math.cos(math.pi / 2 * k / 5), math.sin(math.pi / 2 * k / 5)] for k in range(5)] + [[0, 1]]
    return lathe({"pts": pts, "n": p.get("n", 14), "size": p["size"]})


def plan(p):
    P, z, (tx, ty), (mx, my), F = anticlockwise(p["pts"]), p["size"][2], pair(p.get("top", 1)), p.get("shift", (0, 0)), []
    up, down = [(a * tx + mx, b * ty + my, z) for a, b in P], [(a, b, 0) for a, b in P]
    for i in range(len(P)):
        j = (i + 1) % len(P)
        face(F, [down[i], down[j], up[j], up[i]])
    for a, b, c in ears(P): face(F, [up[a], up[b], up[c]]); face(F, [down[c], down[b], down[a]])
    return F


def side(p):
    P, w, top, F = anticlockwise(p["pts"]), p["size"][1] / 2, p.get("top", 1), []
    z0, z1 = min(q[1] for q in P), max(q[1] for q in P) or 1
    def half(z): return w * (1 + (top - 1) * (z - z0) / ((z1 - z0) or 1))
    near, far = [(a, -half(b), b) for a, b in P], [(a, half(b), b) for a, b in P]
    for i in range(len(P)):
        j = (i + 1) % len(P)
        face(F, [near[j], near[i], far[i], far[j]])
    for a, b, c in ears(P): face(F, [near[a], near[b], near[c]]); face(F, [far[c], far[b], far[a]])
    return F


def beam(p):
    a, w, n, d = p["from"], p.get("w", 0.3), p.get("n", 4), sub(p["to"], p["from"])
    L, z = math.hypot(*d), norm(d)
    x = (1, 0, 0) if abs(z[2]) > 0.95 else norm(cross((0, 0, 1), z))
    y, r = cross(z, x), w * 0.5 * math.sqrt(2)
    def mix(v, o=(0, 0, 0)): return tuple(o[i] + v[0] * x[i] + v[1] * y[i] + v[2] * z[i] for i in (0, 1, 2))
    return [(tuple(mix(q, a) for q in v), ns and tuple(mix(q) for q in ns)) for v, ns in lathe({"pts": [[r, 0], [r, L], [0, L]], "n": n}, True)]


SOLIDS = {"box": box, "gable": gable, "hip": hip, "shed": shed, "cyl": cyl, "lathe": lathe, "ball": ball, "dome": dome, "plan": plan, "side": side, "beam": beam}


def rotate(v, r):                 # degrees: around x, then y, then z
    x, y, z = v
    rx, ry, rz = (math.radians(q) for q in (r if isinstance(r, (list, tuple)) else (0, 0, r)))
    if rx: x, y, z = x, y * math.cos(rx) - z * math.sin(rx), y * math.sin(rx) + z * math.cos(rx)
    if ry: x, y, z = x * math.cos(ry) + z * math.sin(ry), y, -x * math.sin(ry) + z * math.cos(ry)
    if rz: x, y, z = x * math.cos(rz) - y * math.sin(rz), x * math.sin(rz) + y * math.cos(rz), z
    return x, y, z


class Tri:
    """A triangle: v points, n normals (None when flat), face its own normal, c colour, part and copy it belongs to, corner shades."""
    __slots__ = ("v", "n", "face", "c", "part", "copy", "corner")


def repeats(p):
    r = p.get("repeat")
    return [] if not r else r if isinstance(r[0], (list, tuple)) else [r]


def build(piece, swap=None, skip=()):
    """The whole piece as triangles, part by part: solid, rot, at, repeat, mirror. Same order and same count as the game."""
    T = []
    for number, p in enumerate(piece["parts"]):
        if number in skip: continue
        F, c = SOLIDS[p["s"]](p), colour(p.get("color", "pietra"), swap)
        if p.get("rot"): F = [(tuple(rotate(q, p["rot"]) for q in v), ns and tuple(rotate(q, p["rot"]) for q in ns)) for v, ns in F]
        where = [tuple(p.get("at", (0, 0, 0)))]
        for n, *d in repeats(p):
            dx, dy, dz = (d + [0, 0, 0])[:3]
            where = [(q[0] + i * dx, q[1] + i * dy, q[2] + i * dz) for q in where for i in range(n)]
        if len(T) + len(F) * len(where) * 2 ** len(p.get("mirror", "")) > MOST: raise Unreadable("part %d brings the piece over %d triangles: take away some sides (n) or some copies (repeat)." % (number + 1, MOST))
        copies = [[(tuple((a + q[0], b + q[1], c_ + q[2]) for a, b, c_ in v), ns) for v, ns in F] for q in where]
        for axis in p.get("mirror", ""):
            def flip(a): return None if a is None else (-a[0], a[1], a[2]) if axis == "x" else (a[0], -a[1], a[2])
            copies += [[((flip(v[0]), flip(v[2]), flip(v[1])), ns and (flip(ns[0]), flip(ns[2]), flip(ns[1]))) for v, ns in C] for C in copies]
        for k, C in enumerate(copies):
            for v, ns in C:
                f = cross(sub(v[1], v[0]), sub(v[2], v[0]))
                if not math.hypot(*f) >= 1e-9: continue          # no area: not drawn, not counted
                t = Tri(); T.append(t)
                t.v, t.n, t.face, t.c, t.part, t.copy, t.corner = v, ns, norm(f), c, number, k, (1, 1, 1)
    return T


def bounds(T):                    # ((x0, x1), (y0, y1), (z0, z1))
    return tuple((min(v[i] for t in T for v in t.v), max(v[i] for t in T for v in t.v)) for i in (0, 1, 2))


def length(T):                    # the side that becomes 48, 24 or 14 pixels on the map
    (x0, x1), (y0, y1), (z0, z1) = bounds(T)
    return max(x1 - x0, y1 - y0, (z1 - z0) * 0.75) or 1


def corners(T, rays=96):
    """The shade of small spaces (under the eaves, at the foot of a wall): from every vertex, how much is near in each direction."""
    size = max(max(abs(v[0]), abs(v[1]), v[2] / 1.5) for t in T for v in t.v) or 1
    reach, asked, spots = size * 0.42, {}, []
    for t in T:
        f, c, at = t.face, [sum(v[i] for v in t.v) / 3 for i in (0, 1, 2)], []
        for v in t.v:
            key = tuple(round(x * 100) for x in v) + tuple(round(x * 10) for x in f)
            if key not in asked:
                asked[key] = len(spots)
                spots.append((tuple(v[i] + (c[i] - v[i]) * 0.22 + f[i] * size * 0.004 for i in (0, 1, 2)), f))
            at.append(asked[key])
        t.corner = at
    near, total, G = [0.0] * len(spots), [1e-9] * len(spots), 24
    for k in range(rays):         # one direction at a time: seen along it, every ray is a dot and every triangle is flat
        dz = 1 - (2 * k + 1) / rays
        dx, dy = math.sqrt(1 - dz * dz) * math.cos(k * 2.399963), math.sqrt(1 - dz * dz) * math.sin(k * 2.399963)
        a = norm(cross((0, 0, 1), (dx, dy, dz)) if abs(dz) < 0.9 else cross((1, 0, 0), (dx, dy, dz)))
        b = cross((dx, dy, dz), a)
        (ax, ay, az), (bx, by, bz) = a, b
        dots, hit = [], []
        for i, ((x, y, z), f) in enumerate(spots):
            w = f[0] * dx + f[1] * dy + f[2] * dz
            if w > 0.01:
                ground = -z / dz if dz < -1e-6 else reach
                dots.append((x * ax + y * ay + z * az, x * bx + y * by + z * bz, x * dx + y * dy + z * dz, i, w))
                hit.append(ground if 0 <= ground < reach else reach)
        if not dots: continue
        u0, v0 = min(d[0] for d in dots), min(d[1] for d in dots)
        g = G / (max(max(d[0] for d in dots) - u0, max(d[1] for d in dots) - v0) + 1e-9)
        grid = [[] for _ in range((G + 1) * (G + 1))]
        for j, d in enumerate(dots): grid[int((d[0] - u0) * g) * (G + 1) + int((d[1] - v0) * g)].append((d[0], d[1], d[2], j))
        for t in T:
            (x, y, z), (x1, y1, z1), (x2, y2, z2) = t.v
            pu, pv = x * ax + y * ay + z * az, x * bx + y * by + z * bz
            x1 -= x; y1 -= y; z1 -= z; x2 -= x; y2 -= y; z2 -= z
            qu, qv, ru, rv = x1 * ax + y1 * ay + z1 * az, x1 * bx + y1 * by + z1 * bz, x2 * ax + y2 * ay + z2 * az, x2 * bx + y2 * by + z2 * bz
            det = qu * rv - qv * ru
            if -1e-12 < det < 1e-12: continue
            i0, i1 = int((pu + min(0, qu, ru) - u0) * g), int((pu + max(0, qu, ru) - u0) * g)
            j0, j1 = int((pv + min(0, qv, rv) - v0) * g), int((pv + max(0, qv, rv) - v0) * g)
            if i1 < 0 or j1 < 0 or i0 > G or j0 > G: continue
            s, s1, s2 = x * dx + y * dy + z * dz, (x1 * dx + y1 * dy + z1 * dz) / det, (x2 * dx + y2 * dy + z2 * dz) / det
            one = 1 / det
            for i in range(max(i0, 0), min(i1, G) + 1):
                for cell in grid[i * (G + 1) + max(j0, 0):i * (G + 1) + min(j1, G) + 1]:
                    for u, v, w, j in cell:
                        u -= pu; v -= pv
                        m, n = u * rv - v * ru, v * qu - u * qv
                        if m * one >= 0 and n * one >= 0 and (m + n) * one <= 1:
                            far = s + m * s1 + n * s2 - w
                            if 1e-5 < far < hit[j]: hit[j] = far
        for d, far in zip(dots, hit):
            total[d[3]] += d[4]
            if far < reach: near[d[3]] += d[4] * (1 - far / reach) ** 0.8
    for t in T: t.corner = tuple(1 - 0.7 * near[i] / total[i] for i in t.corner)


# -------------------------------------------------------------------------------------------------------- drawing

def fill(tris, W, H, Z, I):
    """The z-buffer. tris: (x0, y0, z0, x1, y1, z1, x2, y2, z2, id) in pixels; a bigger z is nearer the eye."""
    for x0, y0, z0, x1, y1, z1, x2, y2, z2, t in tris:
        area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if -1e-9 < area < 1e-9: continue
        A = ((z1 - z0) * (y2 - y0) - (z2 - z0) * (y1 - y0)) / area
        B = ((z2 - z0) * (x1 - x0) - (z1 - z0) * (x2 - x0)) / area
        C = z0 + A * (0.5 - x0) + B * (0.5 - y0)
        if y1 < y0: x0, y0, x1, y1 = x1, y1, x0, y0
        if y2 < y1: x1, y1, x2, y2 = x2, y2, x1, y1
        if y1 < y0: x0, y0, x1, y1 = x1, y1, x0, y0
        first, last = int(y0 + 0.5) if y0 > 0 else 0, min(H, int(y2 + 0.5))
        if first >= last: continue
        long = (x2 - x0) / (y2 - y0)
        upper = (x1 - x0) / (y1 - y0) if y1 > y0 else 0
        lower = (x2 - x1) / (y2 - y1) if y2 > y1 else 0
        for r in range(first, last):
            y = r + 0.5
            a, b = x0 + (y - y0) * long, x0 + (y - y0) * upper if y < y1 else x1 + (y - y1) * lower
            if a > b: a, b = b, a
            a, b = int(a + 0.5) if a > 0 else 0, int(b + 0.5) if b < W else W
            if a >= b: continue
            z, zr, ir = A * a + B * r + C, Z[r], I[r]
            for x in range(a, b):
                if z > zr[x]: zr[x] = z; ir[x] = t
                z += A


class View:
    """An eye `high` degrees above the horizon, looking at the piece turned by `turn` degrees. No perspective."""
    def __init__(self, T, turn=28, high=EYE):
        c, s, C, S = math.cos(math.radians(turn)), math.sin(math.radians(turn)), math.cos(math.radians(high)), math.sin(math.radians(high))
        self.T, self.right, self.up, self.eye, self.tilt = T, (c, -s, 0), (s * S, c * S, C), (-s * C, -c * C, S), (C, S)
        self.sun, self.front = ((q[0] * c + q[1] * s, q[1] * c - q[0] * s, q[2]) for q in (SUN, FRONT))
        self.flat = []            # what faces the eye: right, up and near, for three vertices, then its number
        for i, t in enumerate(T):
            if dot(t.face, self.eye) > 1e-6: self.flat.append([dot(v, a) for v in t.v for a in (self.right, self.up, self.eye)] + [i])
        self.shadows = None

    def box(self):                # how far it reaches, in metres: left, right, bottom, top
        R, U = [dot(v, self.right) for t in self.T for v in t.v], [dot(v, self.up) for t in self.T for v in t.v]
        return min(R), max(R), min(U), max(U)

    def scan(self, scale, cx, cy, W, H, ground=None):
        """Which triangle is in front at every point. scale = points per metre; (cx, cy) falls in the middle; -1 is grass."""
        if ground is None: Z = [[-1e9] * W for _ in range(H)]
        else:                     # the ground is a floor already painted: what is under it stays hidden
            C, S = self.tilt
            Z = [[-((cy + (H / 2 - r - 0.5) / scale - ground * C) / S) * C + ground * S] * W for r in range(H)]
        I = [[-1] * W for _ in range(H)]
        ox, oy = W / 2 - cx * scale, H / 2 + cy * scale
        fill([(ox + a * scale, oy - b * scale, c, ox + d * scale, oy - e * scale, f, ox + g * scale, oy - h * scale, i, t) for a, b, c, d, e, f, g, h, i, t in self.flat], W, H, Z, I)
        return Z, I

    def shadow_map(self, size=900):
        """The piece seen from the sun, keeping the faces that turn their back to it: what is behind them is in the shade."""
        s = self.sun
        a = norm(cross((0, 0, 1), s)); b = cross(s, a)
        P = [[(dot(v, a), dot(v, b), dot(v, s)) for v in t.v] for t in self.T]
        u0, v0 = min(q[0] for p in P for q in p), min(q[1] for p in P for q in p)
        k = (size - 8) / (max(max(q[0] for p in P for q in p) - u0, max(q[1] for p in P for q in p) - v0) or 1)
        M = [[-1e9] * (size + 2) for _ in range(size + 2)]
        fill([[x for u, v, d in p for x in ((u - u0) * k + 4, (v - v0) * k + 4, d)] + [0] for p, t in zip(P, self.T) if dot(t.face, s) < 0], size, size, M, [[0] * size for _ in range(size)])
        self.shadows = M, a, b, u0 * k - 3.5, v0 * k - 3.5, k

    def shoot(self, scale, cx, cy, w, h, ss=3, grass=GRASS):
        """The picture: h rows of w pixels. ss x ss points per pixel tell which triangle is there, light is worked out once per triangle."""
        T, sun, front, L, W, H = self.T, self.sun, self.front, length(self.T), w * ss, h * ss
        if not self.shadows: self.shadow_map()
        M, la, lb, u0, v0, k = self.shadows
        scale *= ss
        ground, bias, ox, oy = -0.002 * L, 0.004 * L, W / 2 - cx * scale, H / 2 + cy * scale
        _, I = self.scan(scale, cx, cy, W, H, ground)
        where, memo, known = {t[9]: t for t in self.flat}, {}, {}

        def prepare(i):           # over a triangle everything changes in a straight line: value at (0, 0), step in x, step in y
            t, p = T[i], where[i]
            x0, y0, x1, y1, x2, y2 = ox + p[0] * scale, oy - p[1] * scale, ox + p[3] * scale, oy - p[4] * scale, ox + p[6] * scale, oy - p[7] * scale
            area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
            def line(a, b, c):
                fx, fy = ((b - a) * (y2 - y0) - (c - a) * (y1 - y0)) / area, ((c - a) * (x1 - x0) - (b - a) * (x2 - x0)) / area
                return a - fx * x0 - fy * y0, fx, fy
            ns, face_sun = t.n or (t.face,) * 3, dot(t.face, sun)
            out = [tuple(v[j] + n[j] * bias for j in (0, 1, 2)) for v, n in zip(t.v, ns)]
            key = t.c if t.n else (t.c, t.face)
            return (memo.setdefault(key, {}), t.c, t.n and [line(*(n[j] for n in ns)) for j in (0, 1, 2)], face_sun, t.face[2], max(0, dot(t.face, front)), line(*t.corner),
                    line(*(dot(v, la) * k - u0 for v in out)), line(*(dot(v, lb) * k - v0 for v in out)), line(*(dot(v, sun) for v in out)))

        def shade(i, x, y):       # the colour of triangle i at the point (x, y)
            g = known.get(i)
            if g is None: g = known[i] = prepare(i)
            table, c, smooth, d, up, f, (q, qx, qy), (u, ux, uy), (v, vx, vy), (s, sx, sy) = g
            q = int((q + qx * x + qy * y) * 64)
            key = q = 64 if q > 64 else 16 if q < 16 else q
            if smooth:
                (a, ax, ay), (b, bx, by), (e, ex, ey) = smooth
                a += ax * x + ay * y; b += bx * x + by * y; e += ex * x + ey * y
                l = math.sqrt(a * a + b * b + e * e) or 1
                d, up, f = int((a * sun[0] + b * sun[1] + e * sun[2]) / l * 100) / 100, int(e / l * 32) / 32, max(0, int((a * front[0] + b * front[1] + e * front[2]) / l * 25) / 25)
                key = (q, d, up, f)
            light = 0
            if d > 0:
                a, b = int(u + ux * x + uy * y), int(v + vx * x + vy * y)
                try: r0, r1, s = M[b], M[b + 1], s + sx * x + sy * y; light = (r0[a] <= s) + (r0[a + 1] <= s) + (r1[a] <= s) + (r1[a + 1] <= s)
                except IndexError: light = 4
            key = key, light
            px = table.get(key)
            if px is None: px = table[key] = lit(c, q / 64, max(0, d) * light / 4, up, f)
            return px

        # the shadow on the grass: the triangles slid down along the sun's rays
        dark, spans = [None] * H, []
        for t in T:
            if dot(t.face, sun) <= 0: continue
            P = [(v[0], v[1], v[2] - ground) for v in t.v]
            if min(v[2] for v in P) < 0: P = clip(P, lambda v: v[2])
            Q = [(x - sun[0] * z / sun[2], y - sun[1] * z / sun[2], ground) for x, y, z in P]
            Q = [(ox + dot(v, self.right) * scale, oy - dot(v, self.up) * scale) for v in Q]
            for i in range(1, len(Q) - 1): spans.append((Q[0], Q[i], Q[i + 1]))
        for p in spans: stain(p, W, H, dark)
        g, n = from_hex(grass), ss * ss
        day, night = lit(g, 1, sun[2], 1, front[2]), lit(g, 1, 0, 1, front[2])
        green = [bytes([(a * (n - j) + b * j) // n for a, b in zip(day, night)]) for j in range(n + 1)]
        rows, none = [], bytes(W)
        for y in range(h):
            D, R = [dark[y * ss + j] or none for j in range(ss)], I[y * ss:(y + 1) * ss]
            shaded = any(dark[y * ss + j] for j in range(ss))
            D = list(zip(*[d[j::ss] for d in D for j in range(ss)])) if shaded else None
            row = []
            for x, s in enumerate(zip(*[r[j::ss] for r in R for j in range(ss)])):
                t = s[0]
                if s.count(t) == n: row.append(green[sum(D[x]) if shaded else 0] if t < 0 else shade(t, x * ss + ss / 2, y * ss + ss / 2))
                else:
                    r = g = b = 0
                    for t in set(s):
                        m, j = s.count(t), s.index(t)
                        c = green[sum(d for d, q in zip(D[x], s) if q < 0) * n // m if shaded else 0] if t < 0 else shade(t, x * ss + j % ss + 0.5, y * ss + j // ss + 0.5)
                        r += m * c[0]; g += m * c[1]; b += m * c[2]
                    row.append(bytes((r // n, g // n, b // n)))
            rows.append(b"".join(row))
        self.ids = I
        return rows


def clip(P, f):                   # the part of a polygon where f >= 0
    out = []
    for a, b in zip(P, P[1:] + P[:1]):
        u, v = f(a), f(b)
        if u >= 0: out.append(a)
        if (u >= 0) != (v >= 0): out.append(tuple(p + (q - p) * u / (u - v) for p, q in zip(a, b)))
    return out


def stain(p, W, H, rows):         # fills a flat triangle with ones
    (x0, y0), (x1, y1), (x2, y2) = sorted(p, key=lambda q: q[1])
    for r in range(max(0, int(y0 + 0.5)), min(H, int(y2 + 0.5)) if y2 > 0 else 0):
        y = r + 0.5
        a = x0 + (y - y0) * (x2 - x0) / (y2 - y0)
        b = x0 + (y - y0) * (x1 - x0) / (y1 - y0) if y < y1 else x1 + (y - y1) * (x2 - x1) / ((y2 - y1) or 1)
        if a > b: a, b = b, a
        a, b = int(a + 0.5) if a > 0 else 0, int(b + 0.5) if b < W else W
        if a < b:
            if rows[r] is None: rows[r] = bytearray(W)
            rows[r][a:b] = b"\1" * (b - a)


def small(view, px):
    """The piece as it is on the map, its long side px pixels: a square of grass one and a half times as wide."""
    n, k = round(px * 1.5), max(3, round(144 / px))
    height = bounds(view.T)[2]
    return shrink(view.shoot(px * k / length(view.T), 0, (height[1] - height[0]) * 0.42 * view.tilt[0], n * k, n * k, 2), k)


def shrink(rows, k):              # k x k pixels become one
    out = []
    for y in range(0, len(rows), k):
        R = rows[y:y + k]
        out.append(bytes([sum(sum(r[x * k * 3 + c:(x + 1) * k * 3:3]) for r in R) // (k * k) for x in range(len(R[0]) // 3 // k) for c in (0, 1, 2)]))
    return out


def enlarge(rows, k): return [r for row in rows for r in [b"".join(row[i:i + 3] * k for i in range(0, len(row), 3))] * k]


# --------------------------------------------------------------------------------------------------- the PNG sheet

FONT = dict(zip("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,-:/%()+=_#'", """ehhvhhh uhhuhhu ehggghe uhhhhhu vgguggv vgguggg ehgnhhf hhhvhhh e44444e 72222ic hikokih
    ggggggv hrllhhh hpljhhh ehhhhhe uhhuggg ehhhlid uhhukih fgge11u v444444 hhhhhhe hhhhha4 hhhllrh hha4ahh hha4444 v1248gv ehjlphe 4c4444e eh1248v
    v2421he 26aiv22 vgu11he 68guhhe v124888 ehhehhe ehhf12c 00000cc 0000c48 000v000 0cc0cc0 01248g0 op248j3 2488842 8422248 044v440 00v0v00 000000v aavavaa 4480000""".split()))


class Sheet:
    def __init__(self, w, h, paper=(232, 224, 207)): self.rows = [bytearray(bytes(paper) * w) for _ in range(h)]

    def paste(self, rows, x, y):
        for i, r in enumerate(rows): self.rows[y + i][x * 3:x * 3 + len(r)] = r

    def write(self, text, x, y, ink=(58, 46, 34), k=2):
        for ch in text.upper():
            for j, bits in enumerate(FONT.get(ch, "0000000")):
                for i in range(5):
                    if int(bits, 32) >> (4 - i) & 1: self.bar(x + i * k, y + j * k, k, k, ink)
            x += 6 * k

    def bar(self, x, y, w, h, ink):
        for r in self.rows[y:y + h]: r[x * 3:(x + w) * 3] = bytes(ink) * w

    def save(self, path):
        try: write_png(self.rows, path)
        except OSError as e: raise Unreadable("can't write the picture %s: %s" % (path, e.strerror))


def write_png(rows, path):
    def chunk(tag, data): return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff)
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", len(rows[0]) // 3, len(rows), 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(b"".join(b"\0" + bytes(r) for r in rows), 6)) + chunk(b"IEND", b"")
    with open(path, "wb") as f: f.write(data)


def draw(piece, T, path, turn, missing=0):
    """The sheet: two big views that together show all four sides, then 48, 24 and 14 pixels, then the black shadow."""
    W, H = 560, 440
    S, views = Sheet(W * 2 + 30, 42 + H + 34 + 294 + 10), [View(T, turn), View(T, turn + 180)]
    B = [v.box() for v in views]
    scale = min((W - 100) / max(b[1] - b[0] for b in B), (H - 50) / max(b[3] - b[2] for b in B))
    (x0, x1), (y0, y1), (z0, z1) = bounds(T)
    S.write("%s   %d triangles   %s x %s x %s m" % (piece.get("name", "piece"), len(T), num(x1 - x0), num(y1 - y0), num(z1 - z0)), 10, 10)
    if missing: S.write("%d part%s not drawn: read the checks" % (missing, "s" * (missing > 1)), W + 130, 10, (190, 30, 20))
    for i, (v, b) in enumerate(zip(views, B)):
        x = 10 + i * (W + 10)
        S.paste(v.shoot(scale, (b[0] + b[1]) / 2 + 22 / scale, (b[2] + b[3]) / 2, W, H), x, 32)
        S.write("turned %d" % (turn + 180 * i), x + 10, 42)
    metre = next(m for m in (0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 1e9) if m * scale > 45 or m > 99)
    if metre * scale < W - 40: S.bar(20, 32 + H - 14, int(metre * scale), 4, (58, 46, 34)); S.write(num(metre) + " m", 20, 32 + H - 34)
    x, y = 10, 42 + H
    for px, k in ((48, 4), (24, 8), (14, 14)):
        rows = small(views[0], px)
        S.write("%d pixels on the map" % px if px == 48 else "%d pixels" % px, x, y + 6); S.paste(enlarge(rows, k), x, y + 26)
        S.paste(rows, {48: 930, 24: 1012, 14: 1058}[px], y + 26 + 288 - len(rows))
        x += len(rows) * k + 10
    (a, b, c, d), k = B[0], 2
    f = min(200 / (b - a), 180 / (d - c))
    _, I = views[0].scan(f * k, (a + b) / 2, (c + d) / 2, 210 * k, 190 * k, -0.002 * length(T))
    S.write("its shadow", x, y + 6); S.paste(shrink([b"".join(b"\xff\xff\xff" if t < 0 else b"\x1c\x1a\x18" for t in r) for r in I], k), x, y + 26)
    S.save(path)


# --------------------------------------------------------------------------------------------- reading and checking

def num(x): return ("%.2f" % x).rstrip("0").rstrip(".").replace("-0", "0") if abs(x) < 0.005 else ("%.2f" % x).rstrip("0").rstrip(".")
def is_num(x): return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)
def is_vec(v, n): return isinstance(v, list) and len(v) == n and all(map(is_num, v))
def short(v): s = json.dumps(v, ensure_ascii=False); return s if len(s) < 60 else s[:57] + "..."


class Unreadable(Exception): pass


class Report:
    """What the checks found. fix: the game can't draw it, or draws it wrong. look: it works, but have a look."""
    def __init__(self): self.fix, self.look, self.bad, self.lying = [], [], set(), False


def load(path):
    try:
        if not os.path.isfile(path) and not os.path.isdir(path): raise FileNotFoundError
        with open(path, "rb") as f: data = f.read(HEAVY + 1)
    except FileNotFoundError:
        where = os.path.dirname(path) or "."
        near = [f for f in sorted(os.listdir(where)) if f.endswith((".json", ".obj"))] if os.path.isdir(where) else []
        raise Unreadable("there is no file %s.%s" % (path, " Here I see: " + ", ".join(near[:8]) if near else ""))
    except OSError as e: raise Unreadable("can't read %s: %s" % (path, e.strerror))
    if len(data) > HEAVY: raise Unreadable("%s is over %d MB: too heavy for a small piece." % (path, HEAVY >> 20))
    return data


def read(path):
    """The piece and the line where each part begins. If the file is broken, says where and how to repair it."""
    if re.search(r"(?i)\.(glb|gltf|stl|ply|fbx|dae|3ds|usdz?|blend|mtl)$", path): raise Unreadable("piece.py reads .json and .obj. Export it as an OBJ, with its colours.")
    try: text = load(path).decode("utf-8-sig")
    except UnicodeDecodeError as e: raise Unreadable("%s is not UTF-8 text (byte %d). Save it as UTF-8." % (path, e.start))
    def no_constant(c): raise Unreadable('the file contains %s: that is not JSON. Write a number.' % c)
    twice = []
    def pairs(P):
        names = Counter(k for k, _ in P)
        twice.extend((k, dict(P)) for k, n in names.items() if n > 1)
        return dict(P)
    try: piece = json.loads(text, parse_constant=no_constant, object_pairs_hook=pairs)
    except json.JSONDecodeError as e:
        raise Unreadable(why_broken(text, e))
    except RecursionError: raise Unreadable("too many brackets inside one another: a piece is a flat list of parts.")
    lines, dec, m = [], json.JSONDecoder(), re.search(r'"parts"\s*:\s*\[', text)
    i = m.end() if m else len(text)
    while True:
        i = re.compile(r"[\s,]*").match(text, i).end()
        if i >= len(text) or text[i] == "]": break
        lines.append(text.count("\n", 0, i) + 1)
        _, i = dec.raw_decode(text, i)
    return piece, lines, twice


def why_broken(text, e):
    """A JSON error told so that it can be repaired."""
    if not text.strip(): return "the file is empty."
    line = (text.splitlines() or [""])[min(e.lineno, len(text.splitlines())) - 1]
    here, before, rest = text[e.pos:e.pos + 1], text[:e.pos].rstrip(), text[e.pos:]
    if text.lstrip().startswith("```"): why = "the file begins with ```: keep only the JSON, from the first { to the last }"
    elif not here: why = "the file ends too early: a ] or a } is missing at the end"
    elif before[-1:] == "," and here in "]}": why = "a comma too many just before this %s: take it out" % here
    elif rest[:2] in ("//", "/*") or here == "#": why = "JSON has no comments: take them out"
    elif here == "'": why = "use double quotes, not single ones"
    elif re.match(r"True|False|None", rest): why = "write true, false or null, in small letters"
    elif here in ".+" or (before[-1:].isdigit() and here in ".*/+-"): why = "a number must be written out: 0.5, not .5, not 1/2, not +1, not 2*3"
    elif "property name" in e.msg: why = "a field's name in double quotes was expected here, like \"at\""
    elif "',' delimiter" in e.msg: why = "a comma is missing before this point (often at the end of the line above), or a bracket was closed too early"
    elif "':' delimiter" in e.msg: why = "a colon is missing after the field's name"
    elif "Extra data" in e.msg: why = "the piece ends before this point and then there is more text: one file, one { ... }"
    elif "control character" in e.msg or "Unterminated" in e.msg: why = "a text is not closed: a \" is missing"
    else: why = e.msg
    start = max(0, e.colno - 50)
    return "broken JSON at line %d, column %d: %s.\n      %s\n      %s^" % (e.lineno, e.colno, why, line[start:start + 90], " " * (e.colno - 1 - start))


def read_obj(path, yup, R):
    """An OBJ -> the same triangles as a piece. Every group and colour becomes a part. It is read as data, and only from its own folder."""
    home, P, T, lines, known, volume = os.path.realpath(os.path.dirname(os.path.abspath(path))), [], [], [], {}, {}
    V, C, N, kd, textured, pale, group, paint, number = [], [], [], {}, [], set(), "mesh", None, 0
    faces, gone = [], []

    def library(names):           # the colours: mtllib one.mtl, never outside the folder of the OBJ
        for name in [names] if os.path.isfile(os.path.join(home, names)) else names.split():
            file = os.path.realpath(os.path.join(home, name))
            if not file.startswith(os.path.join(home, "")): R.look.append("mtllib %s points outside the folder of the OBJ: not read. Put the .mtl next to it." % short(name)); continue
            if not os.path.isfile(file): gone.append(short(name)); continue
            text, now = load(file).decode("utf-8", "replace"), None
            straight = text.lstrip().startswith("# Blender")          # Blender writes Kd as light, everybody else as on the screen
            for row in text.splitlines():
                w = row.split()
                if w[:1] == ["newmtl"]: now = " ".join(w[1:])
                elif w[:1] == ["Kd"] and len(w) == 4:
                    try: kd[now] = tuple(min(1.0, max(0.0, float(x))) for x in w[1:])
                    except ValueError: continue
                    if not straight: kd[now] = tuple(map(linear, kd[now]))
                elif w and w[0].lower() == "map_kd": textured.append(str(now))

    try:
        for number, row in enumerate(load(path).decode("utf-8", "replace").replace("\\\n", " ").splitlines(), 1):
            w = row.split()
            if not w or w[0] not in ("v", "vn", "f", "o", "g", "usemtl", "mtllib"): continue
            if w[0] in ("v", "vn"):
                q = [float(x) for x in w[1:]]
                if len(q) < 3 or not all(map(math.isfinite, q)): raise ValueError
                (V if w[0] == "v" else N).append((q[0], -q[2], q[1]) if yup else tuple(q[:3]))
                if w[0] == "v": C.append(tuple(q[-3:]) if len(q) > 5 else None)
            elif w[0] == "f":
                f = []
                for x in w[1:]:
                    i, _, n = (x.split("/") + ["", ""])[:3]
                    i, n = int(i), int(n or 0)
                    if not (0 < i <= len(V) or -len(V) <= i < 0) or abs(n) > len(N): raise IndexError
                    f.append((i - (i > 0), n - (n > 0) if n else None) if i > 0 else (len(V) + i, len(N) + n if n else None))
                if len(f) < 3: raise ValueError
                faces.append((f, group, paint, number))
                if len(faces) > MOST: raise Unreadable("more than %d faces: far too heavy for a small piece, the heaviest kind has %d triangles. Make it simpler first (in Blender: the Decimate modifier)." % (MOST, LIMITS["landmark"]))
            elif w[0] == "usemtl": paint = " ".join(w[1:])
            elif w[0] == "mtllib": library(" ".join(w[1:]))
            else: group = " ".join(w[1:])[:24] or "mesh"
    except ValueError: raise Unreadable("line %d of the OBJ is broken: %s" % (number, short(row.strip())))
    except IndexError: raise Unreadable("line %d of the OBJ names a point that isn't there: %s" % (number, short(row.strip())))
    if not faces: raise Unreadable("there are no faces (lines that begin with f) in %s." % path)

    top = max((x for c in C if c for x in c), default=1)
    C = [c and tuple(linear(min(1.0, max(0.0, x / (255 if top > 1 else 1)))) for x in c) for c in C]
    if len({c for c in C if c}) == 1 and kd: C = [None] * len(C)      # all the same: nobody painted them
    near, lab_ = {}, {n: lab(from_hex(h)) for n, h in PALETTE.items()}
    for f, group, paint, number in faces:
        v, name = [V[i] for i, _ in f], re.sub(r"\.\d\d\d$", "", paint or "")
        if name and not wrong_colour(name): c = colour(name)
        elif all(C[i] for i, _ in f):
            c = tuple(sum(C[i][j] for i, _ in f) / len(f) for j in (0, 1, 2))
            if c not in near: q = lab(c); near[c] = "~" + min(lab_, key=lambda n: math.dist(lab_[n], q))
            name = near[c]
        elif paint in kd: c, name = kd[paint], name[:24]
        else: c, name = from_hex(CLAY), name[:24] or "clay"; pale.add(name)
        n = [sum(a[j - 2] * b[j - 1] - a[j - 1] * b[j - 2] for a, b in zip(v, v[1:] + v[:1])) for j in (0, 1, 2)]
        k = max((0, 1, 2), key=lambda j: abs(n[j]))
        flat = [(q[k - 2], q[k - 1]) if n[k] > 0 else (q[k - 1], q[k - 2]) for q in v]
        cut = ears(flat) if 3 < len(f) <= 100 else []
        for m in cut if len(cut) == len(f) - 2 else [(0, i, i + 1) for i in range(1, len(f) - 1)]:
            p = tuple(v[i] for i in m)
            q = cross(sub(p[1], p[0]), sub(p[2], p[0]))
            if not math.hypot(*q) >= 1e-9: continue
            if (group, name) not in known: known[group, name] = len(P); P.append({"s": group, "color": name}); lines.append(number)
            t = Tri(); T.append(t)
            ns = [norm(N[f[i][1]]) for i in m] if all(f[i][1] is not None for i in m) else None
            t.v, t.face, t.c, t.part, t.copy, t.corner = p, norm(q), c, known[group, name], 0, (1, 1, 1)
            t.n = tuple(ns) if ns and min(dot(a, t.face) for a in ns) < 0.999 else None
            volume.setdefault(group, []).append(p)
        if len(T) > MOST: raise Unreadable("more than %d triangles: far too heavy for a small piece, the heaviest kind has %d. Make it simpler first (in Blender: the Decimate modifier)." % (MOST, LIMITS["landmark"]))
    if not T: raise Unreadable("all the faces of %s are flat as a line: nothing to draw." % path)

    for group, F in volume.items():          # a closed solid whose faces look inwards has a negative volume
        size = [(min(v[j] for p in F for v in p), max(v[j] for p in F for v in p)) for j in (0, 1, 2)]
        o = (sum(size[0]) / 2, sum(size[1]) / 2, size[2][0])
        if sum(dot(sub(a, o), cross(sub(b, o), sub(c, o))) for a, b, c in F) / 6 < -0.05 * math.prod(b - a for a, b in size): R.fix.append("%s is inside out: its faces look inwards, so you see through it. Turn them around (in Blender: Mesh, Normals, Recalculate Outside)." % short(group))
    if textured: R.look.append("textures are ignored, the valley has only flat colours: %s." % ", ".join(textured[:6]))
    if pale and gone: R.look.append("mtllib %s: there is no such file next to the OBJ, so its colours are missing." % ", ".join(gone[:6]))
    if pale: R.look.append("no colour for %s: drawn in clay. Give it a Kd in the .mtl, or call the material like one of our colours." % ", ".join(sorted(pale - {"clay"})[:6] + ["the faces without a material"] * ("clay" in pale)))
    (x0, x1), (y0, y1), (z0, z1) = bounds(T)
    if not yup and -z0 > 0.15 * length(T) > 7 * abs(y0): R.fix.append("it looks as if y is up in this file: try again with --yup."); R.lying = True
    name = re.sub(r"[^a-z0-9]+", "_", os.path.splitext(os.path.basename(path))[0].lower()).strip("_") or "model"
    return {"name": name, "about": "from %s%s" % (os.path.basename(path), ", stood up from y to z" if yup else ""), "parts": P, "obj": True}, T, lines


HOW = {   # how each field is written
    "size": "[x, y, z] in metres", "at": "[x, y, z], the centre of its base", "from": "[x, y, z]", "to": "[x, y, z]", "rot": "degrees around z, or [rx, ry, rz]",
    "repeat": "[count, dx, dy, dz], or a list of those", "mirror": '"x", "y" or "xy"', "glow": "true or false", "color": "a palette name, with *0.9 or *1.2 if needed, or #rrggbb",
    "top": "a number: 1 = as wide as the base, 0 = a point", "n": "a whole number of sides, from 3 to 64", "smooth": "true or false", "axis": '"x" or "y"', "ridge": "the length of the ridge in metres",
    "pts": "a list of points", "rough": "from 0 to 0.3", "seed": "a number", "shift": "[x, y]", "w": "the thickness in metres", "s": "the name of a solid"}
FIELDS = {   # must have, may have
    "box": ("size", "top"), "gable": ("size", "axis"), "hip": ("size", "ridge"), "shed": ("size", ""), "cyl": ("size", "top n smooth"), "lathe": ("pts", "n smooth size"),
    "ball": ("size", "rough seed n smooth"), "dome": ("size", "n"), "plan": ("pts size", "top shift"), "side": ("pts size", "top"), "beam": ("from to", "w n")}
COMMON = "s at color rot repeat mirror glow".split()
OTHER_NAMES = {"colour": "color", "col": "color", "c": "color", "material": "color", "position": "at", "pos": "at", "origin": "at", "center": "at", "centre": "at", "translate": "at", "type": "s", "shape": "s",
               "solid": "s", "kind": "s", "rotation": "rot", "rotate": "rot", "angle": "rot", "points": "pts", "profile": "pts", "width": "size", "height": "size", "radius": "size", "depth": "size",
               "dimensions": "size", "dims": "size", "scale": "size", "segments": "n", "sides": "n", "thickness": "w", "thick": "w", "start": "from", "end": "to", "emissive": "glow", "light": "glow", "taper": "top"}
OTHER_SOLIDS = {"cylinder": "cyl", "tube": "cyl", "pipe": "cyl", "wheel": 'cyl" with "rot": [90, 0, 0], "', "cone": 'cyl" with "top": 0, "', "sphere": "ball", "ellipsoid": "ball", "cube": "box", "cuboid": "box",
                "rect": "box", "slab": "box", "plane": "box", "pyramid": 'hip" with "ridge": 0, "', "roof": "gable", "prism": "gable", "wedge": "shed", "ramp": "shed", "extrude": "plan", "polygon": "plan",
                "hull": "plan", "revolve": "lathe", "torus": "lathe", "rod": "beam", "line": "beam", "rope": "beam", "pole": "beam", "hemisphere": "dome", "arch": "side"}


def nearest(word, names): return (difflib.get_close_matches(word, names, 1, 0.55) or [None])[0]


def wrong_colour(c, swap=False):
    """None if the colour is good, otherwise what is wrong and the nearest good one."""
    if not isinstance(c, str): return "must be a text like \"tegola\" or \"tegola*0.9\", not %s" % short(c)
    base, star, k = c.partition("*")
    if star and k.count("*") and not swap:
        try: many = [float(q) for q in k.split("*")]
        except ValueError: many = [0]
        if 0 < min(many) and max(many) < 10: return wrong_colour(base) or "*" + num(math.prod(many))
    if star and swap: return "%s: a variant swaps one name for another name, without *" % short(c)
    if star:
        try: good = 0 < float(k) < 10
        except ValueError: good = False
        if not good or k != k.strip() or base != base.strip(): return "%s: write it like \"tegola*0.9\", no spaces, one number" % short(c)
    if base in PALETTE or re.match(r"#[0-9a-fA-F]{6}$", base): return None
    if re.match(r"#[0-9a-fA-F]{3}$", base): return "%s: write all six digits, \"#%s\"" % (short(c), "".join(ch * 2 for ch in base[1:]))
    if base.startswith("#"): return "%s is not #rrggbb, six digits from 0 to f" % short(c)
    word = re.sub(r"[\s-]+", "_", base.strip().lower())
    best = word if word in PALETTE else ENGLISH.get(word) or nearest(word, PALETTE)
    for bit in ([] if best else word.split("_")): best = best or ENGLISH.get(bit) or (bit if bit in PALETTE else None)
    best = best or ENGLISH.get(nearest(word, ENGLISH))
    return "%s is not in the palette.%s" % (short(c), " The nearest is \"%s%s\"." % (best, star + k) if best else " See the list of colours in CONTRACT.md.")


def wrong_field(k, v, s):
    """None if the value is good, otherwise how it should be written."""
    if k == "size":
        how = {"plan": "[0, 0, height]", "side": "[0, depth, 0]"}.get(s, "[x, y, z] in metres")
        if not is_vec(v, 3): return "must be %s, three numbers" % how
        if min(v) < 0: return "has a negative number: sizes are never below 0"
        if s == "plan" and v[2] == 0 and max(v) > 0: return "must be [0, 0, height]: the height is the third number"
        if s == "side" and v[1] == 0 and max(v) > 0: return "must be [0, depth, 0]: the depth is the second number"
        if s not in ("plan", "side") and sorted(v)[1] <= 0: return "is flat in two directions: at most one of the three numbers can be 0"
    elif k in ("at", "from", "to") and not is_vec(v, 3): return "must be %s, three numbers" % HOW[k]
    elif k == "rot" and not (is_num(v) or is_vec(v, 3)): return "must be " + HOW[k]
    elif k == "repeat":
        for r in (v if isinstance(v, list) and v and isinstance(v[0], list) else [v]):
            if not (isinstance(r, list) and 1 <= len(r) <= 4 and all(map(is_num, r))): return "must be [count, dx, dy, dz] (how many, and the step from one to the next), or a list of those"
            if not (isinstance(r[0], int) and 1 <= r[0] <= 400): return "begins with the count, a whole number from 1 to 400, not %s" % short(r[0])
        if isinstance(v[0], list) and math.prod(r[0] for r in v) > 2000: return "makes %d copies: 2000 at most" % math.prod(r[0] for r in v)
    elif k == "mirror" and v not in ("x", "y", "xy", "yx"): return 'must be "x", "y" or "xy"'
    elif k in ("glow", "smooth") and not isinstance(v, bool): return "must be true or false"
    elif k == "axis" and v not in ("x", "y"): return 'must be "x" or "y"'
    elif k == "n" and not (isinstance(v, int) and not isinstance(v, bool) and 3 <= v <= 64): return "must be a whole number from 3 to 64"
    elif k == "shift" and not is_vec(v, 2): return "must be [x, y]"
    elif k == "top":
        if not (is_num(v) or (s in ("box", "plan") and is_vec(v, 2))): return "must be a number" + (" or [x, y]" if s in ("box", "plan") else ", only one")
        if min(pair(v)) < 0: return "can't be below 0"
    elif k in ("rough", "seed", "ridge", "w"):
        if not is_num(v): return "must be " + HOW[k]
        if k != "seed" and v < 0 or k == "w" and v == 0: return "must be above 0" if k == "w" else "can't be below 0"
        if k == "rough" and v > 1: return "goes from 0 to 0.3: %s would turn it inside out" % num(v)
    elif k == "pts":
        want, least = ("[radius, z], from the bottom to the top", 2) if s == "lathe" else ("[x, y], seen from above", 3) if s == "plan" else ("[x, z], seen from the side", 3)
        if not (isinstance(v, list) and len(v) >= least): return "must be a list of at least %d points %s" % (least, want)
        if len(v) > 200: return "has %d points: 200 at most" % len(v)
        for i, q in enumerate(v):
            if not is_vec(q, 2): return "point %d is %s: every point is %s" % (i + 1, short(q), want)
            if s == "lathe" and q[0] < 0: return "point %d has a radius below 0" % (i + 1)
        if s != "lathe" and v[0] == v[-1]: return "repeats the first point at the end: take the last one out, the outline closes by itself"
        if s != "lathe" and len(ears(anticlockwise(v))) != len(v) - 2: return "draws an outline that crosses itself or folds back on a line: go around the shape once, in order"


def check_language(piece, lines, twice, R):
    """Everything that is written wrong. Parts that can't be drawn end up in R.bad."""
    if isinstance(piece, list): raise Unreadable('the file is a list. It must be {"name": "...", "about": "...", "parts": [ ... ]}: put your list inside "parts".')
    if not isinstance(piece, dict): raise Unreadable('the file must be {"name": "...", "about": "...", "parts": [ ... ]}.')
    if "parts" not in piece and "s" in piece: raise Unreadable('this is a single part. Put it in a list: {"name": "...", "about": "...", "parts": [ ... ]}.')
    if not isinstance(piece.get("parts"), list) or not piece["parts"]:
        near = nearest("parts", [k for k in piece if isinstance(piece[k], list)])
        raise Unreadable('"parts" is missing or empty: it is the list of the solids.%s' % (' You have "%s": call it "parts".' % near if near and near != "parts" else ""))
    name = piece.get("name")
    if not isinstance(name, str) or not re.match(r"[a-z0-9_]+$", name): R.fix.append('"name" must be small letters with _ between words, like "stone_well"%s.' % ("" if name is None else ", not " + short(name)))
    if not isinstance(piece.get("about"), str) or not piece["about"].strip(): R.fix.append('"about" is missing: say what it is, in one line.')
    for k in piece:
        if k not in ("name", "about", "by", "variants", "parts"): R.look.append('"%s" is not a field of a piece: the game ignores it.' % k)
    for i, p in enumerate(piece["parts"]):
        line = ", line %d" % lines[i] if i < len(lines) else ""
        def fix(text): R.fix.append("part %d (%s%s): %s" % (i + 1, " ".join(str(p[k]) for k in ("s", "color") if isinstance(p, dict) and k in p) or "?", line, text)); R.bad.add(i)
        if not isinstance(p, dict): fix("is %s, not a part. A part is {\"s\": \"box\", \"at\": [0,0,0], \"size\": [1,1,1], \"color\": \"calce\"}." % short(p)); continue
        s = p.get("s")
        if s not in SOLIDS if isinstance(s, str) else True:
            old = next((k for k in ("type", "shape", "solid", "kind") if k in p), None)
            if s is None: fix('"s" is missing: it says which solid this is%s.' % (' (you wrote "%s": call it "s")' % old if old else ""))
            else: fix('there is no solid %s.%s The solids are %s.' % (short(s), ' Did you mean "%s"?' % (OTHER_SOLIDS.get(str(s).lower()) or nearest(str(s).lower(), SOLIDS)) if OTHER_SOLIDS.get(str(s).lower()) or nearest(str(s).lower(), SOLIDS) else "", ", ".join(SOLIDS)))
            continue
        must, may = (x.split() for x in FIELDS[s])
        for k in must:
            if k not in p:
                fix('"%s" is missing: %s.' % (k, {"plan": "[0, 0, height]", "side": "[0, depth, 0]"}.get(s, HOW[k]) if k == "size" else HOW[k]))
        for k, v in p.items():
            if k == "color":
                w = wrong_colour(v)
                if w and w[0] == "*": R.fix.append('part %d (%s%s): "color" %s: only one * counts, the game ignores the second. Write "%s%s".' % (i + 1, s, line, short(v), v.split("*")[0], w))
                elif w: fix('"color" ' + w)
            elif k in must + may + COMMON:
                w = wrong_field(k, v, s)
                if w: fix('"%s" %s. You wrote %s.' % (k, w, short(v)))
            else:
                best = OTHER_NAMES.get(k.lower()) or nearest(k.lower(), must + may + COMMON)
                if k not in HOW and best and best not in p: fix('"%s" is not a field. Did you mean "%s"?' % (k, best))
                else: R.look.append('part %d (%s%s): "%s" does nothing on a %s: it has %s.' % (i + 1, s, line, k, s, ", ".join(must + may + COMMON[1:])))
        if "color" not in p and i not in R.bad: R.look.append('part %d (%s%s): no "color", so it comes out grey ("pietra").' % (i + 1, s, line))
        if i in R.bad: continue
        if "at" not in p and s != "beam": R.look.append('part %d (%s%s): no "at", so it sits in the middle of the ground, [0, 0, 0].' % (i + 1, s, line))
        if s == "beam" and p["from"] == p["to"]: fix('"from" and "to" are the same point.')
        if s == "lathe" and sum((b[1] - a[1]) * (a[0] + b[0]) ** 2 for a, b in zip(p["pts"], p["pts"][1:])) < -1e-9: fix('"pts" go from the top to the bottom, so the solid is inside out: write them from the bottom to the top.')
    for k, p in twice:
        R.look.append('"%s" is written twice in %s: only the last one counts.' % (k, short(p)))
    V = piece.get("variants", [])
    if not isinstance(V, list) or not all(isinstance(v, dict) for v in V): R.fix.append('"variants" must be a list like [{}, {"rosso": "blu"}].'); piece["variants"] = []; return
    used = {str(p.get("color", "pietra")).partition("*")[0] for p in piece["parts"] if isinstance(p, dict)}
    for i, v in enumerate(V):
        for a, b in v.items():
            w = wrong_colour(b, True)
            if w: R.fix.append("variant %d: %s" % (i, w)); piece["variants"] = []
            elif a not in used: R.look.append('variant %d swaps "%s", but no part has that colour.' % (i, a))


class Survey:
    """The piece looked at from the map's height, from eight sides: what is seen and what never is."""
    def __init__(self, T, fine=220):
        self.L, self.seen, self.views = length(T), Counter(), []
        for turn in range(0, 360, 45):
            v = View(T, turn)
            a, b, c, d = v.box()
            k = fine / self.L
            W, H, cx, cy = int((b - a) * k) + 4, int((d - c) * k) + 4, (a + b) / 2, (c + d) / 2
            Z, I = v.scan(k, cx, cy, W, H, -0.002 * self.L)
            for r in I: self.seen.update(r)
            self.views.append((v, k, cx, cy, W, H, Z))
        del self.seen[-1]
        self.total = sum(self.seen.values()) or 1

    def sees(self, p, n, slack, hole=False):      # is the point p, on a face that looks towards n, seen from some side? hole: with nothing there
        for v, k, cx, cy, W, H, Z in self.views:
            if dot(n, v.eye) < 0.05: continue
            x, y = int(W / 2 + (dot(p, v.right) - cx) * k), int(H / 2 - (dot(p, v.up) - cy) * k)
            if 0 <= x < W and 0 <= y < H and dot(p, v.eye) > Z[y][x] + (slack if hole else -slack): return True
        return False


def towards(n):
    for a, name in (((0, 0, 1), "up"), ((0, -1, 0), "to the front (-y)"), ((0, 1, 0), "to the back (+y)"), ((-1, 0, 0), "to the left (-x)"), ((1, 0, 0), "to the right (+x)")):
        if dot(a, n) > 0.98: return name
    return "up, on a slope" if n[2] > 0.3 else "to the side"


def check_shape(piece, T, S, R, kind, lines):
    """What is written well but doesn't work: weight, place, hidden, floating or trembling parts."""
    P, L = piece["parts"], S.L
    def who(i): return "part %d (%s %s%s)" % (i + 1, P[i]["s"], P[i].get("color", "pietra"), ", line %d" % lines[i] if i < len(lines) else "")
    weight, seen, copies = Counter(t.part for t in T), Counter(), {}
    for i, n in S.seen.items(): seen[T[i].part] += n
    for t in T: copies.setdefault((t.part, t.copy), []).append(t)
    boxes = {k: bounds(C) for k, C in copies.items()}
    (x0, x1), (y0, y1), (z0, z1) = bounds(T)

    limit = LIMITS[kind or "landmark"]
    if len(T) > limit:
        worst = sorted(weight, key=lambda i: -weight[i] / (seen[i] / S.total + 0.004))[:4]
        R.fix.append("%d triangles: the limit for a %s is %d. The parts that cost most for what they show: %s. Make them simpler%s, or take them out." % (
            len(T), kind or "landmark (the heaviest kind)", limit, ", ".join("%d (%d triangles, %s%% of the picture)" % (i + 1, weight[i], num(100 * seen[i] / S.total)) for i in worst), "" if piece.get("obj") else " (a smaller \"n\")"))

    if L > 300 or L < 0.2: R.fix.append("it is %s m long. Everything is in metres: a person is 1.7, a house about 10. Maybe it was drawn in millimetres or in centimetres?" % num(L))
    if z0 > 0.012 * L: R.fix.append("the whole piece hangs in the air: its lowest point is at z = %s. Lower every part by %s." % (num(z0), num(z0)))
    if z1 <= 0: R.fix.append("the whole piece is under the ground: its highest point is at z = %s, and the ground is z = 0." % num(z1))
    elif -z0 > max(0.3 * (z1 - z0), 0.02 * L): R.fix.append("%d%% of the height is under the ground (down to z = %s), where nobody sees it.%s" % (100 * -z0 / (z1 - z0), num(z0), "" if piece.get("obj") else " \"at\" is the centre of the BASE of a solid, not its middle."))
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    feet = [v for t in T for v in t.v if v[2] <= z0 + 0.1 * (z1 - z0)]          # a crane leans out, but it stands in the middle
    if max(abs(min(v[i] for v in feet) + max(v[i] for v in feet)) / 2 for i in (0, 1)) <= 0.06 * L: cx = cy = 0
    if max(abs(cx), abs(cy)) > 0.06 * L:
        (R.fix if max(abs(cx), abs(cy)) > 0.15 * L else R.look).append("it is not centred: it goes from x %s to %s and from y %s to %s. Add %s to every x and %s to every y%s." % (
            num(x0), num(x1), num(y0), num(y1), num(-cx), num(-cy), "" if piece.get("obj") else " (of \"at\", \"from\" and \"to\")"))

    for i in range(len(P)):
        if i in R.bad: continue
        mine = {k: b for k, b in boxes.items() if k[0] == i}
        if not weight[i]: R.fix.append("%s: it has no surface at all, nothing is drawn. Look at its sizes." % who(i)); continue
        same = [k for k in mine if any(q < k and all(abs(u - v) < 1e-6 for a, b in zip(mine[q], mine[k]) for u, v in zip(a, b)) for q in mine)]
        if same: R.fix.append("%s: %d of its copies land exactly on another one (%s). Take out the %s." % (
            who(i), len(same), "a mirror needs the part to be off the axis" if P[i].get("mirror") else "the step of the repeat is zero", "mirror" if P[i].get("mirror") else "repeat"))
        if max(b[2][1] for b in mine.values()) <= 0: R.fix.append("%s: it is all under the ground (its top is at z = %s)." % (who(i), num(max(b[2][1] for b in mine.values())))); continue
        if not seen[i]:
            d = max(b - a for a, b in next(iter(mine.values())))
            R.look.append("%s: nobody ever sees it from the map, whichever way the piece is turned (%s). %d triangles wasted: take it out or bring it out." % (who(i), "too small" if d < L / 100 else "it is inside or under other parts", weight[i]))

    # standing on nothing: from the ground up, whatever touches something that stands, stands
    e = max(0.02, 0.008 * L)
    def gap(a, b): return math.hypot(*(max(0, q[0] - p[1], p[0] - q[1]) for p, q in zip(a, b)))
    stand, left = [k for k, b in boxes.items() if b[2][0] <= e], {k for k, b in boxes.items() if b[2][0] > e}
    for k in stand:
        for q in [q for q in left if gap(boxes[k], boxes[q]) <= e]: left.discard(q); stand.append(q)
    for i in sorted({k[0] for k in left}):
        near = min(((min(gap(boxes[k], boxes[q]) for k in left if k[0] == i), q[0]) for q in stand), default=None)
        if near: R.look.append("%s: it touches nothing, the nearest thing is part %d, %s m away. Bring it closer, or hang it on something (fine if it is smoke)." % (who(i), near[1] + 1, num(near[0])))

    for i, p in enumerate(P):     # a lathe left open, with the hole in sight
        if i in R.bad or p["s"] != "lathe" or "pts" not in p or p["pts"][-1][0] <= 0.02 * L or len(p["pts"]) < 3 and p["pts"][0][1] == p["pts"][1][1]: continue
        q = (0, 0, p["pts"][-1][1] * p.get("size", (1, 1, 1))[2])
        q, n = (rotate(q, p["rot"]), rotate((0, 0, 1), p["rot"])) if p.get("rot") else (q, (0, 0, 1))
        if S.sees(tuple(a + b for a, b in zip(q, p.get("at", (0, 0, 0)))), n, 0.006 * L, True): R.look.append("%s: its end is open and you see through it. Close it with a last point [0, %s]." % (who(i), num(p["pts"][-1][1])))

    for (i, j), (area, n, d) in sorted(trembling(T, S).items(), key=lambda q: -q[1][0])[:8]:
        R.fix.append("%s and part %d (%s %s) have a face in the same plane, looking %s%s: the game can't tell which is in front and they flicker (%s m2). Move one by 0.05, or make it 0.1 bigger." % (
            who(i), j + 1, P[j]["s"], P[j].get("color", "pietra"), towards(n), " at z = %s" % num(d) if n[2] > 0.98 else "", num(area) if area >= 0.005 else "a little"))


def trembling(T, S):
    """Faces of different colours that overlap in the same plane, where somebody can see them: {(part, part): (area, normal, distance)}"""
    C, Z, planes, found = math.cos(math.radians(EYE)), math.sin(math.radians(EYE)), {}, {}
    for t in T:
        n = t.face
        if math.hypot(n[0], n[1]) * C + n[2] * Z > 0.03: planes.setdefault(tuple(round(x * 20) for x in n), []).append((dot(n, t.v[0]), t))
    for g in planes.values():
        g.sort(key=lambda q: q[0])
        for a, (d, t) in enumerate(g):
            for e, u in g[a + 1:]:
                if e - d > 0.008: break
                if u.c == t.c or (u.part, u.copy) == (t.part, t.copy) or dot(t.face, u.face) < 0.9999: continue
                n = t.face
                k = max((0, 1, 2), key=lambda i: abs(n[i]))          # flattened along the axis it looks at most
                p, q = [[tuple(v[i] for i in (0, 1, 2) if i != k) for v in w.v] for w in (t, u)]
                if cross2(*q) < 0: q.reverse()
                for m in (0, 1, 2):
                    if len(p) > 2: p = clip(p, lambda v, a=q[m], b=q[m - 2]: (b[0] - a[0]) * (v[1] - a[1]) - (b[1] - a[1]) * (v[0] - a[0]))
                area = abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1]))) / 2 / abs(n[k]) if len(p) > 2 else 0
                if area < 0.0002 * S.L ** 2: continue
                m = [sum(v[i] for v in p) / len(p) for i in (0, 1)]
                m.insert(k, 0); m[k] = (dot(n, t.v[0]) - dot(n, m)) / n[k]
                if not S.sees(m, n, 0.003 * S.L): continue
                key = tuple(sorted((t.part, u.part)))
                found[key] = (found.get(key, (0,))[0] + area, n, d)
    return found


def cross2(a, b, c): return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])


def say(R, room=10 ** 6):
    L = ["FIX    " + m for m in R.fix] + ["LOOK   " + m for m in R.look]
    for m in L if len(L) <= room - 1 else L[:room - 2] + ["and %d more: read them with --check" % (len(L) - room + 2)]: print(m)
    if not R.fix and not R.look: print("OK     nothing to fix.")
    elif not R.fix: print("OK     nothing that must be fixed.")


# ----------------------------------------------------------------------------------- for minds that don't see pictures

def english(name):                # "legno_scuro" -> "legno_scuro (dark wood)"
    near = name.lstrip("~")       # an OBJ's colour: the nearest of ours
    base, _, more = near.partition("_")
    word = next((e for n in (near, base) for e, i in ENGLISH.items() if i == n), None) if near in PALETTE else None
    return "%s (%s%s)" % (name, "dark " if more[:4] == "scur" else "blue " if more == "blu" else "", word) if word else name


def letters(I, cols, rows, k, char):
    """The points of a scan, k wide and 2k tall, -> one letter: what takes most of them, or . when two thirds are empty."""
    G = [[[(y, x) for y in range(r * 2 * k, (r + 1) * 2 * k) for x in range(c * k, (c + 1) * k) if I[y][x] >= 0] for c in range(cols)] for r in range(rows)]
    return ["".join(char(q) if len(q) * 3 >= 2 * k * k else "." for q in row) for row in G]


def describe(piece, T, S, turn, swap, clay):
    """The piece told to somebody who doesn't see pictures: at most 54 lines."""
    P, V, k, out = piece["parts"], View(T, turn), 3, []
    names = [(swap or {}).get(n) or n for n in (str(p.get("color", "pietra")).split("*")[0] if isinstance(p, dict) else "?" for p in P)]
    (x0, x1), (y0, y1), (z0, z1) = bounds(T)
    X, Y, H, (a, b, c, d) = x1 - x0, y1 - y0, z1 - z0, V.box()
    def who(i): return "%d (%s)" % (i + 1, " ".join(str(P[i][q]) for q in ("s", "color") if q in P[i]))
    def some(L, n): return ", ".join(L[:n]) + (" and %d more" % (len(L) - n) if len(L) > n else "")
    def way(v):                   # where an arrow of the piece points on the screen
        r, u = dot(v, V.right), dot(v, V.up)
        big, little = ("right" if r > 0 else "left", "up" if u > 0 else "down")[::1 if abs(r) >= abs(u) else -1]
        return big + (" and a little " + little if min(abs(r), abs(u)) > 0.12 else "")

    cell = max((b - a) / 48, (d - c) / 40) or 1
    cols, rows = math.ceil((b - a) / cell - 1e-6) or 1, math.ceil((d - c) / cell / 2 - 1e-6) or 1
    px = V.shoot(k / cell, a + cols * cell / 2, d - rows * cell, cols * k, rows * 2 * k, 1)
    I, memo, light, flat, parts = V.ids, {}, {}, Counter(), Counter()
    for q in {r[x:x + 3] for r in px for x in range(0, len(r), 3)}: memo[q] = seen_lab(q)
    px = [[memo[r[x:x + 3]] for x in range(0, len(r), 3)] for r in px]
    for r, row in zip(I, px):
        for i, q in zip(r, row):
            if i < 0: continue
            t = T[i]; parts[t.part] += 1; light.setdefault(names[t.part], []).append(q[0])
            if not t.n: flat[t.part, t.copy, tuple(round(u * 20) for u in t.face), round(dot(t.face, t.v[0]) * 50 / S.L)] += 1
    shares, free, letter, middle = sorted(light, key=lambda n: -len(light[n])), list("ABCDEFGHIJKLMNOPQRSTUVWXYZ"), {}, {}
    total = sum(parts.values()) or 1
    for n in shares:
        letter[n] = next((ch for ch in n.upper() if ch in free), free[0] if free else "?")
        if letter[n] in free: free.remove(letter[n])
        v = light[n]; v.sort(); lo, hi = v[len(v) // 20], v[-1 - len(v) // 20]
        middle[n] = (lo + hi) / 2 if hi - lo > 10 else 0
    def most(q): return Counter(names[T[I[y][x]].part] for y, x in q).most_common(1)[0][0]
    def mean(q, n=None): v = [px[y][x][0] for y, x in q if n in (None, names[T[I[y][x]].part])]; return sum(v) / len(v)
    def ink(q): n = most(q); return letter[n] if mean(q, n) >= middle[n] else letter[n].lower()
    def grey(q): return str(min(9, int(mean(q) / 10)))

    out.append("%s: %s" % (piece.get("name", "piece"), piece.get("about", "")))
    out.append("SIZE  %s m along x, %s along y, %s high. For every 10 of x: %.1f of y and %.1f of height. A person is 1.7. %d triangles." % (num(X), num(Y), num(H), 10 * Y / (X or 1), 10 * H / (X or 1), len(T)))
    sides = [n for n, q in (("its front (-y)", (0, -1, 0)), ("its back (+y)", (0, 1, 0)), ("its left side (-x)", (-1, 0, 0)), ("its right side (+x)", (1, 0, 0))) if dot(q, V.eye) > 0.1]
    out += ["", "FROM THE MAP, 48 degrees above: its top, %s. On the screen +x goes %s, +y goes %s." % (" and ".join(sides), way((1, 0, 0)), way((0, 1, 0)))]
    out.append(("All in clay: each digit is how light it is, 0 black to 9 white. Can you still tell what it is?" if clay else "One letter per colour, CAPITAL where it looks lighter, small where it looks darker.") + " . is grass. One sign is %s m wide and %s tall." % (num(cell), num(2 * cell)))
    out += ["  " + l for l in letters(I, cols, rows, k, grey if clay else ink)]

    if not clay:
        out += ["", "COLOURS, by how much of the picture they take (lightness as you see it: 0 black, 100 white)"]
        for n in shares[:7]: v = light[n]; out.append("  %s %-26s %3d%%   lightness %d, from %d to %d" % (letter[n], english(n), round(100 * len(v) / total), sum(v) / len(v), v[len(v) // 20], v[-1 - len(v) // 20]))
        if shares[7:]: out.append("  less than %d%% each: %s" % (math.floor(100 * len(light[shares[7]]) / total) + 1, ", ".join("%s %s" % (letter[n], n) for n in shares[7:])))
        edge = {}
        for y in range(rows * 2 * k - 1):
            for x in range(cols * k - 1):
                for u, w in ((y, x + 1), (y + 1, x)):
                    A, B = (names[T[i].part] if i >= 0 else "the grass" for i in (I[y][x], I[u][w]))
                    if A == B: continue
                    p, q, e = px[y][x], px[u][w], edge.setdefault(tuple(sorted((A, B), key=lambda n: (n == "the grass", n))), [0, 0, 0])
                    e[0] += 1; e[1] += abs(p[0] - q[0]); e[2] += math.hypot(p[1] - q[1], p[2] - q[2])
        touch = sum(e[0] for e in edge.values())
        long = sorted(((n, l / n, h / n, p) for p, (n, l, h) in edge.items() if n > 0.04 * touch), reverse=True)
        out.append("NEIGHBOURS, how far apart in lightness where they touch: %s." % ("; ".join("%s and %s %d" % (p + (round(l),)) for n, l, h, p in long[:5]) or "none"))
        for n, l, h, p in [q for q in long if q[1] < 8][:3]: out.append("  TOO CLOSE: %s and %s, %d (8 is the least). %s." % (p + (round(l), "Only the hue tells them apart" if h > 25 else "From afar they are one patch")))

    e = max(max(z1, 0.01) / 16, (X + Y) / 60) or 1
    r, fx, fy = math.ceil(max(z1, 0.01) / e / 2 - 1e-6), math.ceil(X / e - 1e-6) or 1, math.ceil(Y / e - 1e-6) or 1
    pair_ = []
    for v, m, n in ((View(T, 0, 0), x0, fx), (View(T, 90, 0), -y1, fy)):
        J = v.scan(k / e, m + n * e / 2, r * e, n * k, r * 2 * k)[1]
        pair_.append(letters(J, n, r, k, lambda q: "#" if clay else Counter(letter.get(names[T[J[y][x]].part], "?") for y, x in q).most_common(1)[0][0]))
    out += ["", "STANDING IN FRONT OF IT (+x on the right), and then ON ITS LEFT (the front on the right)"]
    out += ["%6s m  %s    %s" % (num(round((r - i) * 2 * e, 1)), p, q) for i, (p, q) in enumerate(zip(*pair_))]

    out += ["", "PARTS  most seen: %s." % ", ".join("%s %d%%" % (who(i), round(100 * n / total)) for i, n in parts.most_common(5))]
    slab = {f: n for f, n in flat.items() if not (f[2][2] == 20 and f[3] < 2)}          # the ground doesn't count
    if slab:
        f = max(slab, key=slab.get); m = round(100 * slab[f] / total)
        out.append("  biggest flat face: part %s, looking %s, %d%% of the picture.%s" % (who(f[0]), towards(tuple(u / 20 for u in f[2])), m, " Over 20% it looks like a box: break it up." if m > 20 else ""))
    drawn, seen = sorted({t.part for t in T}), {T[i].part for i in S.seen}
    out.append("  never seen from the map, however you turn it: %s." % (some([who(i) for i in drawn if i not in seen], 6) or "none"))
    tiny = [str(i + 1) for i in drawn if i in seen and 0 < parts[i] < (S.L / 24 * k / cell) ** 2]
    if tiny: out.append("  smaller than a pixel (%s m) when the piece is 24 pixels wide on the map: part%s %s." % (num(S.L / 24), "s" * (len(tiny) > 1), some(tiny, 20)))
    return out + [""]


def main(argv=None):
    A = argparse.ArgumentParser(prog="piece.py", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter, usage="python3 piece.py mypiece.json [-o out.png] [--text] [--check] [--clay] [--kind house] ...")
    A.add_argument("file"); A.add_argument("-o", metavar="out.png")
    for o in ("--text", "--check", "--clay", "--yup"): A.add_argument(o, action="store_true")
    A.add_argument("--kind", choices=list(LIMITS)); A.add_argument("--turn", type=float, default=28); A.add_argument("--variant", type=int, default=0)
    a = A.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"): sys.stdout.reconfigure(errors="replace")
    R, swap, text = Report(), {}, []
    try:
        if a.file.lower().endswith(".obj"): piece, T, lines = read_obj(a.file, a.yup, R)
        else:
            piece, lines, twice = read(a.file)
            check_language(piece, lines, twice, R)
            V = piece.get("variants") or [{}]
            swap = V[min(max(a.variant, 0), len(V) - 1)]
            T = build(piece, swap, R.bad)
        if not T: say(R); print("       Nothing to draw yet."); return 1
        if not all(abs(x) < 1e5 for t in T for v in t.v for x in v): raise Unreadable("a part of it ends up more than 100 km away. Write metres, at real size: a storey is 3, a truck 8.")
        if a.clay:
            for t in T: t.c = from_hex(CLAY)
        S = Survey(T)
        if not R.lying: check_shape(piece, T, S, R, a.kind, lines)
        if not a.check:
            corners(T)
            if a.text: text = describe(piece, T, S, a.turn, swap, a.clay); print("\n".join(text))
            if a.o or not a.text: draw(piece, T, a.o or "%s.png" % piece.get("name", "piece"), a.turn, len(R.bad))
    except Unreadable as e: R.fix.append(str(e)); say(R); return 1
    say(R, 60 - len(text) if text else 10 ** 6)
    return 1 if R.fix and a.check else 0


if __name__ == "__main__":
    try: code = main(); sys.stdout.flush()
    except BrokenPipeError: os._exit(0)      # piece.py ... | head
    sys.exit(code)
