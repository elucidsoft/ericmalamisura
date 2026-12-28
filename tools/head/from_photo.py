"""Sculpt a head from one front portrait.

The shape is lofted from cross sections measured on the portrait, with a side
profile for the depth. Hair, beard, glasses, ears and shoulders are their own
geometry, and the portrait is projected onto whatever faces the front.

    python3 -I tools/head/from_photo.py public/eric.jpg public/head.bin
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cloud  # noqa: E402

RNG = np.random.default_rng(11)

# Pixel of the portrait that is the origin, and pixels per model unit.
CENTRE_X, CENTRE_Y, UNIT = 395.0, 400.0, 200.0

OUTLINE = [
    (300, 45), (360, 33), (430, 40), (500, 75), (560, 90), (610, 130), (650, 170),
    (665, 230), (655, 300), (668, 350), (650, 390), (640, 420), (630, 450), (620, 490),
    (600, 520), (590, 560), (620, 540), (700, 575), (800, 640), (800, 800), (0, 800),
    (0, 640), (130, 575), (205, 520), (200, 470), (195, 420), (180, 380), (185, 320),
    (170, 260), (185, 190), (205, 140), (250, 100),
]

# height: half width, front depth, back depth
SECTIONS = np.array([
    [-1.22, 0.26, 0.60, 0.36],
    [-1.05, 0.56, 0.86, 0.46],
    [-0.90, 0.72, 0.92, 0.55],
    [-0.65, 0.87, 0.97, 0.70],
    [-0.40, 0.95, 0.99, 0.80],
    [0.00, 0.97, 0.97, 1.02],
    [0.35, 0.93, 1.00, 1.14],
    [0.75, 0.89, 0.96, 1.18],
    [1.10, 0.81, 0.86, 1.08],
    [1.35, 0.68, 0.71, 0.90],
    [1.55, 0.46, 0.46, 0.68],
    [1.68, 0.06, 0.06, 0.10],
])
LOW, HIGH = SECTIONS[0, 0], SECTIONS[-1, 0]
ROUND = 2.3


def gauss(x, y, cx, cy, sx, sy):
    return np.exp(-(((x - cx) / sx) ** 2) - (((y - cy) / sy) ** 2))


def bumps(x, v):
    """What the face adds to the plain cross section: brow, nose, lips, chin."""
    z = 0.0
    ridge = np.clip((0.22 - v) / 0.58, 0, 1) * np.clip((v + 0.50) / 0.12, 0, 1)
    width = 0.085 + 0.09 * np.clip((0.1 - v) / 0.5, 0, 1)
    z = z + 0.42 * ridge * np.exp(-((x / width) ** 2))
    for side in (-1, 1):
        z = z + 0.10 * gauss(x, v, side * 0.15, -0.39, 0.075, 0.065)
        z = z - 0.13 * gauss(x, v, side * 0.48, 0.09, 0.20, 0.13)
        z = z + 0.06 * gauss(x, v, side * 0.48, 0.08, 0.10, 0.06)
        z = z + 0.06 * gauss(x, v, side * 0.55, -0.28, 0.24, 0.22)
    z = z + 0.08 * gauss(x, v, 0, 0.31, 0.72, 0.08)
    z = z + 0.08 * gauss(x, v, 0, -0.63, 0.26, 0.045)
    z = z - 0.06 * gauss(x, v, 0, -0.71, 0.30, 0.028)
    z = z + 0.06 * gauss(x, v, 0, -0.80, 0.22, 0.045)
    z = z + 0.09 * gauss(x, v, 0, -1.07, 0.24, 0.10)
    return z


def surface(v, t):
    """Skull and face, by height v and angle t (t = pi/2 faces the front)."""
    a = np.interp(v, SECTIONS[:, 0], SECTIONS[:, 1])
    front = np.interp(v, SECTIONS[:, 0], SECTIONS[:, 2])
    back = np.interp(v, SECTIONS[:, 0], SECTIONS[:, 3])
    c, s = np.cos(t), np.sin(t)
    x = a * np.sign(c) * np.abs(c) ** (2 / ROUND)
    depth = np.where(s > 0, front, back)
    z = depth * np.sign(s) * np.abs(s) ** (2 / ROUND)
    z = z + np.where(s > 0, bumps(x, v) * np.clip(s * 1.6, 0, 1), 0)
    return np.stack([x, v * np.ones_like(x), z], axis=-1)


def inside_head(p, margin=0.95):
    x, v, z = p[:, 0], p[:, 1], p[:, 2]
    a = np.interp(v, SECTIONS[:, 0], SECTIONS[:, 1])
    depth = np.where(
        z > 0,
        np.interp(v, SECTIONS[:, 0], SECTIONS[:, 2]),
        np.interp(v, SECTIONS[:, 0], SECTIONS[:, 3]),
    )
    q = np.abs(x / a) ** ROUND + np.abs(z / depth) ** ROUND
    return (v > LOW) & (v < HIGH) & (q < margin)


def shell(step):
    """Points spread about evenly over the head, with their normals."""
    points, normals, params = [], [], []
    for v in np.arange(LOW, HIGH, step):
        dense = surface(np.full(400, v), np.linspace(0, 2 * np.pi, 400))
        arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(dense, axis=0), axis=1))])
        count = max(int(arc[-1] / step), 6)
        wanted = (np.arange(count) + RNG.random()) * arc[-1] / count
        t = np.interp(wanted, arc, np.linspace(0, 2 * np.pi, 400))
        vv = np.full(count, v) + RNG.uniform(-0.4, 0.4, count) * step
        vv = np.clip(vv, LOW, HIGH - 1e-3)
        p = surface(vv, t)
        dt = surface(vv, t + 1e-3) - surface(vv, t - 1e-3)
        dv = surface(np.clip(vv + 4e-3, LOW, HIGH), t) - surface(np.clip(vv - 4e-3, LOW, HIGH), t)
        n = np.cross(dv, dt)
        n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        outward = np.sign(np.sum(n * (p * [1, 0.25, 1]), axis=1))
        n = n * np.where(outward == 0, 1, outward)[:, None]
        points.append(p)
        normals.append(n)
        params.append(np.stack([vv, t], axis=1))
    return np.concatenate(points), np.concatenate(normals), np.concatenate(params)


def hair_zone(points):
    """Where hair grows: how far each point of the head is above the hairline."""
    x, v, z = points[:, 0], points[:, 1], points[:, 2]
    ax = np.abs(x)
    front = 1.17 - 1.3 * np.clip(ax - 0.45, 0, None) ** 1.3 + 0.02 * np.cos(x * 9)
    # Down the side: temple, sideburn, over the ear, then the nape.
    side = np.interp(z, [-1.3, -0.75, -0.35, -0.02, 0.10, 0.22, 0.38, 0.55, 0.75], [-0.55, -0.42, 0.30, 0.36, -0.04, 0.52, 0.90, 1.10, 1.30])
    across = np.clip((ax - 0.55) / 0.25, 0, 1)
    forward = np.clip((z - 0.2) / 0.4, 0, 1)
    middle = front * forward + np.interp(z, [-1.0, -0.2, 0.3], [-0.55, 0.3, 0.9]) * (1 - forward)
    edge = side * across + middle * (1 - across)
    return v - edge


def torus_curls(centres, normals, radius, tube, arc, per_curl):
    """A C-shaped ring at every centre, tipped a random way off the surface."""
    count = len(centres)
    helper = RNG.normal(size=(count, 3))
    tangent = np.cross(normals, helper)
    tangent /= np.linalg.norm(tangent, axis=1, keepdims=True)
    second = np.cross(normals, tangent)
    lean = RNG.uniform(0.2, 0.9, (count, 1))
    axis_b = second * (1 - lean) + normals * lean
    axis_b /= np.linalg.norm(axis_b, axis=1, keepdims=True)
    start = RNG.uniform(0, 2 * np.pi, (count, 1))
    angle = start + np.linspace(0, 1, per_curl)[None, :] * arc
    ring = tangent[:, None, :] * np.cos(angle)[..., None] + axis_b[:, None, :] * np.sin(angle)[..., None]
    jitter = RNG.normal(size=(count, per_curl, 3))
    jitter /= np.linalg.norm(jitter, axis=2, keepdims=True)
    r = radius[:, None, None]
    points = centres[:, None, :] + ring * r + jitter * tube
    lit = jitter * 0.7 + ring * 0.3 + normals[:, None, :] * 0.6
    return points.reshape(-1, 3), lit.reshape(-1, 3)


def tube(path, radius, around=7, step=0.018):
    """The skin of a pipe along a polyline."""
    path = np.asarray(path, dtype=float)
    seg = np.linalg.norm(np.diff(path, axis=0), axis=1)
    arc = np.concatenate([[0], np.cumsum(seg)])
    s = np.arange(0, arc[-1], step)
    centre = np.stack([np.interp(s, arc, path[:, i]) for i in range(3)], axis=1)
    along = np.gradient(centre, axis=0)
    along /= np.linalg.norm(along, axis=1, keepdims=True)
    helper = np.where(np.abs(along[:, 1:2]) < 0.9, [0.0, 1.0, 0.0], [1.0, 0.0, 0.0])
    a = np.cross(along, helper)
    a /= np.linalg.norm(a, axis=1, keepdims=True)
    b = np.cross(along, a)
    angle = np.linspace(0, 2 * np.pi, around, endpoint=False)
    n = a[:, None, :] * np.cos(angle)[None, :, None] + b[:, None, :] * np.sin(angle)[None, :, None]
    p = centre[:, None, :] + n * radius
    return p.reshape(-1, 3), n.reshape(-1, 3)


def lens_frame(cx, cy, half_w, half_h):
    angle = np.linspace(0, 2 * np.pi, 90)
    x = cx + half_w * np.sign(np.cos(angle)) * np.abs(np.cos(angle)) ** 0.45
    y = cy + half_h * np.sign(np.sin(angle)) * np.abs(np.sin(angle)) ** 0.55
    z = 1.19 - 0.17 * x**2
    return np.stack([x, y, z], axis=1)


def glasses(wire=0.030):
    parts = []
    left, right = (-0.52, 0.03, 0.36, 0.23), (0.47, 0.01, 0.38, 0.23)
    for lens in (left, right):
        parts.append(tube(lens_frame(*lens), wire))
    parts.append(tube([(-0.17, 0.14, 1.18), (-0.02, 0.19, 1.23), (0.12, 0.14, 1.18)], 0.028))
    for side, edge in ((-1, -0.88), (1, 0.85)):
        parts.append(tube([
            (edge, 0.16, 1.19 - 0.17 * edge**2), (side * 1.02, 0.15, 0.82),
            (side * 1.08, 0.12, 0.20), (side * 1.09, 0.07, -0.14), (side * 1.04, -0.14, -0.30),
        ], 0.028))
    p = np.concatenate([a for a, _ in parts])
    n = np.concatenate([b for _, b in parts])
    return p, n, np.full(len(p), 0.04)


def ears():
    out_p, out_n, out_t = [], [], []
    for side in (-1, 1):
        angle = np.linspace(-0.35 * np.pi, 1.35 * np.pi, 60)
        rim = np.stack([
            side * (1.06 + 0.035 * np.sin(angle)),
            -0.14 + 0.27 * np.sin(angle),
            -0.10 - 0.17 * np.cos(angle),
        ], axis=1)
        p, n = tube(rim, 0.052, around=8, step=0.022)
        out_p.append(p)
        out_n.append(n)
        out_t.append(np.full(len(p), 0.66))
        count = 260
        r = np.sqrt(RNG.random(count))
        a = RNG.uniform(0, 2 * np.pi, count)
        bowl = np.stack([
            side * (0.95 + 0.09 * r**2),
            -0.14 + 0.25 * r * np.sin(a),
            -0.11 + 0.15 * r * np.cos(a),
        ], axis=1)
        out_p.append(bowl)
        out_n.append(np.tile([side * 1.0, 0.0, 0.25], (count, 1)))
        out_t.append(0.36 + 0.36 * r)
    return np.concatenate(out_p), np.concatenate(out_n), np.concatenate(out_t)


def superellipsoid(centre, radii, power, step):
    """Surface of a rounded block, sampled along rays from its middle."""
    count = int(4 * np.pi * np.prod(radii) ** (2 / 3) / step**2)
    d = RNG.normal(size=(count, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    r = np.sum(np.abs(d / radii) ** power, axis=1) ** (-1 / power)
    p = d * r[:, None]
    n = np.sign(p) * np.abs(p / radii) ** (power - 1) / radii
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    return p + centre, n


def neck():
    p, n = superellipsoid(np.array([0, -1.38, -0.20]), np.array([0.70, 0.75, 0.66]), 2.6, 0.042)
    keep = ~inside_head(p, 1.02) & (p[:, 1] < -0.55)
    return p[keep], n[keep], np.full(keep.sum(), 0.66)


def trunk(step=0.055):
    p, n = superellipsoid(np.array([0, -2.42, -0.22]), np.array([2.05, 0.80, 0.88]), 2.5, step)
    keep = p[:, 1] > -2.04
    return p[keep], n[keep], np.full(keep.sum(), 0.42)


def body():
    return tuple(np.concatenate(parts) for parts in zip(neck(), trunk()))


def hair():
    p, n, _ = shell(0.040)
    depth = hair_zone(p)
    keep = depth > 0
    p, n, depth = p[keep], n[keep], depth[keep]
    thick = 0.07 + 0.13 * np.clip((p[:, 1] - 0.6) / 0.9, 0, 1) + 0.10 * np.clip(p[:, 0], 0, 1) * np.clip((p[:, 1] - 0.2) / 0.5, 0, 1)
    thick *= np.clip(0.35 + depth / 0.22, 0, 1)

    under_p = p + n * (thick * 0.45)[:, None]
    under_t = np.full(len(under_p), 0.07)

    pick = RNG.choice(len(p), 850, replace=False)
    centres = p[pick] + n[pick] * (thick[pick] * RNG.uniform(0.55, 1.05, len(pick)))[:, None]
    radius = RNG.uniform(0.038, 0.078, len(pick)) * np.clip(0.5 + depth[pick] / 0.3, 0.5, 1)
    curl_p, curl_n = torus_curls(centres, n[pick], radius, 0.020, 1.5 * np.pi, 20)
    curl_t = np.repeat(RNG.choice([0.05, 0.09, 0.14, 0.22, 0.36], len(pick), p=[0.3, 0.3, 0.2, 0.13, 0.07]), 20)

    return (
        np.concatenate([under_p, curl_p]),
        np.concatenate([n, curl_n]),
        np.concatenate([under_t, curl_t]),
    )


def beard():
    count = 400
    d = RNG.normal(size=(count, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    reach = RNG.uniform(0.45, 1.0, (count, 1))
    centres = d * reach * [0.54, 0.36, 0.30] + [0, -1.26, 0.66]
    centres[:, 1] += 0.34 * np.abs(centres[:, 0]) ** 2
    radius = RNG.uniform(0.03, 0.065, count)
    p, n = torus_curls(centres, d, radius, 0.016, 1.4 * np.pi, 13)
    t = np.repeat(RNG.choice([0.08, 0.16, 0.28, 0.5], count, p=[0.35, 0.3, 0.2, 0.15]), 13)
    keep = ~inside_head(p, 0.9)
    return p[keep], n[keep], t[keep]


def skin():
    p, n, _ = shell(0.025)
    covered = hair_zone(p) > 0.06
    p, n = p[~covered], n[~covered]
    x, v = p[:, 0], p[:, 1]
    tone = np.full(len(p), 0.66)
    front = np.clip(p[:, 2] / 0.6, 0, 1)
    moustache = gauss(x, v, 0, -0.55, 0.42, 0.075)
    jaw = np.clip((-0.62 - v) / 0.35, 0, 1) * np.clip(1.1 - np.abs(x), 0, 1)
    tone -= 0.45 * moustache * front + 0.26 * jaw
    for side in (-1, 1):
        tone -= 0.38 * gauss(x, v, side * 0.50, 0.34, 0.27, 0.035) * front
    tone -= 0.2 * RNG.random(len(p)) * (jaw > 0.3)
    return p, n, tone


def portrait(path):
    image = Image.open(path).convert("L")
    soft = np.asarray(image.filter(ImageFilter.GaussianBlur(1.4)), dtype=float) / 255
    broad = np.asarray(image.filter(ImageFilter.GaussianBlur(11)), dtype=float) / 255
    # Local contrast, so that eyes, brows and mouth survive the coarse character grid,
    # a gamma that pulls the bright skin apart into steps, and a ceiling below white.
    tone = 0.78 * np.clip(soft + 2.2 * (soft - broad), 0, 1) ** 1.8
    mask = Image.new("L", image.size, 0)
    ImageDraw.Draw(mask).polygon(OUTLINE, fill=255)
    mask = np.asarray(mask.filter(ImageFilter.GaussianBlur(5)), dtype=float) / 255
    return tone, mask


def project(p, n, tone, photo, mask, strength, reach):
    """Lay the portrait over the points that face the front, no further out than reach."""
    height, width = photo.shape
    px = CENTRE_X + p[:, 0] * UNIT
    py = CENTRE_Y - p[:, 1] * UNIT
    on = (px >= 0) & (px < width - 1) & (py >= 0) & (py < height - 1)
    ix = np.clip(px, 0, width - 1).astype(int)
    iy = np.clip(py, 0, height - 1).astype(int)
    facing = np.clip((n[:, 2] / np.maximum(np.linalg.norm(n, axis=1), 1e-9) - 0.35) / 0.4, 0, 1)
    inner = np.clip((reach - np.abs(p[:, 0])) / 0.14, 0, 1)
    weight = facing * inner * mask[iy, ix] * on * strength * (p[:, 2] > 0)
    return tone * (1 - weight) + photo[iy, ix] * weight


def main(source, target):
    photo, mask = portrait(source)
    parts = []
    for build, strength, reach in (
        (skin, 1.0, 0.95), (hair, 0.55, 1.4), (beard, 0.6, 1.4), (body, 0.9, 2.5), (ears, 0.2, 1.4), (glasses, 0.0, 0.0),
    ):
        p, n, t = build()
        if strength:
            t = project(p, n, t, photo, mask, strength, reach)
        print(f"  {build.__name__}: {len(p)}")
        parts.append((p, n, t))
    p = np.concatenate([x[0] for x in parts])
    n = np.concatenate([x[1] for x in parts])
    t = np.concatenate([x[2] for x in parts])
    # Centre on the head, so it turns about its own neck.
    p = p + [0, 0.02, 0.05]
    cloud.write(target, p, n, t)
    print(f"{len(p)} points -> {target}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2])
