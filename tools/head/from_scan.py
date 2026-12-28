"""Build the head's point cloud from a phone scan, completed where it has no data.

The face, ears, beard and the front of the neck are the scan's own surface. All
the rest is one smooth head, neck and shoulders, drawn out to meet the scan and
given the sculpt's curls. The glasses are fitted to the finished head.

    python3 -I tools/head/from_scan.py .local/scan/model.glb public/eric.jpg public/head.bin

The scan stays on this machine; only the point cloud is published.
"""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import cloud  # noqa: E402
import from_photo as sculpt  # noqa: E402
import glb  # noqa: E402

RNG = np.random.default_rng(11)
NAMES = ["eye_left", "eye_right", "nose", "ear_left", "mouth"]

# The plain head, neck and shoulders. Height: half width, front depth, back depth.
SECTIONS = np.array([
    [-1.98, 1.90, 0.90, 1.06],
    [-1.86, 1.76, 0.86, 1.00],
    [-1.74, 1.42, 0.78, 0.90],
    [-1.62, 0.98, 0.70, 0.76],
    [-1.48, 0.73, 0.66, 0.66],
    [-1.22, 0.68, 0.70, 0.62],
    [-0.90, 0.75, 0.88, 0.63],
    [-0.65, 0.86, 0.96, 0.72],
    [-0.40, 0.93, 0.99, 0.84],
    [0.00, 0.97, 0.97, 1.02],
    [0.35, 0.95, 1.00, 1.11],
    [0.75, 0.91, 0.97, 1.12],
    [1.05, 0.83, 0.89, 1.04],
    [1.25, 0.71, 0.76, 0.89],
    [1.40, 0.52, 0.56, 0.65],
    [1.48, 0.33, 0.35, 0.41],
    [1.52, 0.03, 0.03, 0.03],
])
BOTTOM, TOP = SECTIONS[0, 0], SECTIONS[-1, 0]
POWER = 2.3

# The cells the scan is compared with the plain head in: height and turn.
CELL_HIGH, CELLS_ROUND = 0.1, 72
CELLS_UP = int((TOP - BOTTOM) / CELL_HIGH) + 1


def fit(marks, targets):
    """The turn, size and shift that take the marks closest to the targets."""
    a, b = marks - marks.mean(axis=0), targets - targets.mean(axis=0)
    u, s, vt = np.linalg.svd(b.T @ a)
    d = np.diag([1, 1, np.sign(np.linalg.det(u @ vt))])
    rotate = u @ d @ vt
    scale = np.sum(s * np.diag(d)) / np.sum(a**2)
    return rotate, scale, targets.mean(axis=0) - scale * rotate @ marks.mean(axis=0)


def keys(p, size):
    cells = np.floor(p / size).astype(np.int64) + 512
    return (cells[:, 0] << 20) | (cells[:, 1] << 10) | cells[:, 2]


def near(p, others, size):
    """Which points of p have one of the others in their own or a neighbouring cell."""
    taken = np.unique(keys(others, size))
    hit = np.zeros(len(p), dtype=bool)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                hit |= np.isin(keys(p + np.array([dx, dy, dz]) * size, size), taken)
    return hit


def largest_piece(p, size=0.07):
    """Drop whatever floats apart from the head."""
    cells = np.floor(p / size).astype(int)
    unique, inverse = np.unique(cells, axis=0, return_inverse=True)
    index = {tuple(c): i for i, c in enumerate(unique)}
    piece = np.full(len(unique), -1)
    sizes = []
    for start in range(len(unique)):
        if piece[start] >= 0:
            continue
        piece[start] = len(sizes)
        stack, count = [start], 0
        while stack:
            i = stack.pop()
            count += 1
            x, y, z = unique[i]
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for dz in (-1, 0, 1):
                        j = index.get((x + dx, y + dy, z + dz))
                        if j is not None and piece[j] < 0:
                            piece[j] = piece[start]
                            stack.append(j)
        sizes.append(count)
    return piece[inverse.ravel()] == int(np.argmax(sizes))


def even(p, size):
    """One point to a cell, picked at random."""
    order = RNG.permutation(len(p))
    _, first = np.unique(keys(p[order], size), return_index=True)
    return order[first]


def contrast(p, tone, size=0.11, strength=1.1):
    """Set each tone apart from its surroundings, so features survive coarse characters."""
    all_keys = keys(p, size)
    unique, inverse = np.unique(all_keys, return_inverse=True)
    total = np.bincount(inverse, weights=tone)
    count = np.bincount(inverse)
    around_total = np.zeros(len(p))
    around_count = np.zeros(len(p))
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                other = keys(p + np.array([dx, dy, dz]) * size, size)
                at = np.clip(np.searchsorted(unique, other), 0, len(unique) - 1)
                found = unique[at] == other
                around_total += np.where(found, total[at], 0)
                around_count += np.where(found, count[at], 0)
    return tone + strength * (tone - around_total / np.maximum(around_count, 1))


def polar(p):
    """How far each point is from the upright axis, and which way: 0 faces front."""
    return np.hypot(p[:, 0], p[:, 2]), np.arctan2(p[:, 0], p[:, 2])


def radius(y, turn):
    """How far out the plain head's skin is at this height and turn."""
    half, front, back = (np.interp(y, SECTIONS[:, 0], SECTIONS[:, i]) for i in (1, 2, 3))
    depth = np.where(np.cos(turn) > 0, front, back)
    return (np.abs(np.sin(turn) / half) ** POWER + np.abs(np.cos(turn) / depth) ** POWER) ** (-1 / POWER)


def plain(y, turn, k):
    """Points of the plain head, drawn in or out by the field k."""
    y = np.clip(y, BOTTOM, TOP - 1e-3)
    r = radius(y, turn) * k(y, turn)
    return np.stack([r * np.sin(turn), y, r * np.cos(turn)], axis=1)


def hair_thickness(p):
    """How thick the hair stands at each point, and where it grows at all."""
    depth = sculpt.hair_zone(p)
    x, y = p[:, 0], p[:, 1]
    thick = 0.07 + 0.11 * np.clip((y - 0.6) / 0.9, 0, 1) + 0.06 * np.clip(x, 0, 1) * np.clip((y - 0.2) / 0.5, 0, 1)
    hairy = (depth > 0) & (y > -0.8)
    return np.where(hairy, thick * np.clip(0.35 + depth / 0.22, 0, 1), 0.0), hairy


def cell_of(y, turn):
    up = np.clip(((y - BOTTOM) / CELL_HIGH).astype(int), 0, CELLS_UP - 1)
    round_ = np.floor((turn + np.pi) / (2 * np.pi) * CELLS_ROUND).astype(int) % CELLS_ROUND
    return up, round_


def ear_window(y, turn):
    return (np.abs(np.abs(turn) - np.radians(100)) < np.radians(27)) & (y > -0.58) & (y < 0.28)


def scan_radii(p):
    """For each cell, how far out the scan's surface lies; nothing where it saw nothing."""
    r, turn = polar(p)
    up, round_ = cell_of(p[:, 1], turn)
    out = np.full((CELLS_UP, CELLS_ROUND), np.nan)
    flat = up * CELLS_ROUND + round_
    order = np.argsort(flat)
    cells, start = np.unique(flat[order], return_index=True)
    for cell, group in zip(cells, np.split(r[order], start[1:])):
        if len(group) >= 6:
            out.flat[cell] = np.percentile(group, 75)
    return out


def neighbours(a):
    return (np.roll(a, 1, 1) + np.roll(a, -1, 1)
            + np.vstack([a[:1], a[:-1]]) + np.vstack([a[1:], a[-1:]])) / 4


def meeting_field(radii):
    """How much to draw the plain head out, so that it meets the scan where the scan ends."""
    heights = BOTTOM + (np.arange(CELLS_UP) + 0.5) * CELL_HIGH
    turns = -np.pi + (np.arange(CELLS_ROUND) + 0.5) * 2 * np.pi / CELLS_ROUND
    y, turn = (a.ravel() for a in np.meshgrid(heights, turns, indexing="ij"))
    y = np.clip(y, BOTTOM, TOP - 0.02)
    skin = plain(y, turn, lambda *_: 1.0)
    thick, _ = hair_thickness(skin)
    ratio = radii / (radius(y, turn) + 0.6 * thick).reshape(radii.shape)
    # Nose, beard and ears say nothing about the shape of the skull.
    telling = ~ear_window(y, turn) & ((np.abs(turn) > np.radians(38)) | (y > 0.85)) & (y > -1.2)
    known = np.isfinite(ratio) & telling.reshape(radii.shape)
    ratio = np.where(known, np.clip(ratio, 0.92, 1.1), 1.0)
    for _ in range(300):
        ratio = np.where(known, ratio, 0.985 * neighbours(ratio) + 0.015)
    for _ in range(6):
        ratio = (ratio + neighbours(ratio)) / 2

    def k(y, turn):
        h = np.clip((y - BOTTOM) / CELL_HIGH - 0.5, 0, CELLS_UP - 1.001)
        a = (turn + np.pi) / (2 * np.pi) * CELLS_ROUND - 0.5
        i, j = h.astype(int), np.floor(a).astype(int)
        u, v = h - i, a - j
        low = ratio[i, j % CELLS_ROUND] * (1 - v) + ratio[i, (j + 1) % CELLS_ROUND] * v
        high = ratio[i + 1, j % CELLS_ROUND] * (1 - v) + ratio[i + 1, (j + 1) % CELLS_ROUND] * v
        return low * (1 - u) + high * u

    return k


def shell(k, step):
    """Points spread about evenly over the plain head, with their normals."""
    fine = np.linspace(BOTTOM, TOP, 2000)
    shape = np.stack([np.interp(fine, SECTIONS[:, 0], SECTIONS[:, i]) for i in (1, 2, 3)])
    arc = np.concatenate([[0], np.cumsum(np.hypot(np.abs(np.diff(shape, axis=1)).max(axis=0), np.diff(fine)))])
    ys, turns = [], []
    around = np.linspace(-np.pi, np.pi, 721)
    for level in np.interp(np.arange(step / 2, arc[-1], step), arc, fine):
        ring = plain(np.full(len(around), level), around, k)
        length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))])
        count = max(int(length[-1] / step), 6)
        wanted = (np.arange(count) + RNG.random() + RNG.uniform(-0.25, 0.25, count)) * length[-1] / count
        turns.append(np.interp(wanted % length[-1], length, around))
        ys.append(level + RNG.uniform(-0.25, 0.25, count) * step)
    y, turn = np.concatenate(ys), np.concatenate(turns)
    y = np.clip(y, BOTTOM + 4e-3, TOP - 5e-3)
    along = plain(y, turn + 1e-3, k) - plain(y, turn - 1e-3, k)
    upward = plain(y + 4e-3, turn, k) - plain(y - 4e-3, turn, k)
    n = np.cross(along, upward)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    return plain(y, turn, k), n


def read_scan(scan_path):
    """The scan's surface, turned into the head's frame."""
    marks = json.loads((Path(__file__).parent / "landmarks.json").read_text())
    turn = np.array(marks["turn"], dtype=float)
    rotate, scale, shift = fit(
        np.array([marks["marks"][n] for n in NAMES]), np.array([marks["targets"][n] for n in NAMES])
    )
    corners, normals, uvs, picture = glb.read(scan_path)
    p, n, tone = glb.sample(corners, normals, uvs, picture, 600_000, RNG)
    p = p @ (scale * rotate @ turn).T + shift
    n = n @ (rotate @ turn).T
    # One ear is not enough to set the head square: turn it until the face mirrors itself.
    a = np.radians(marks["square"]["turn_degrees"])
    spin = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    pivot = np.array([0, 0, marks["square"]["about_depth"]])
    p = (p - pivot) @ spin.T + pivot + [marks["square"]["shift_right"], 0, 0]
    return p, n @ spin.T, tone


def trim(p, n, tone):
    """Keep what of the scan is head: the front, the sides to just behind the ears."""
    r, turn = polar(p)
    y = p[:, 1]
    aside = np.degrees(np.abs(turn))
    # How far round each height is to be trusted; past that are wall, pillow and torn edges.
    limit = np.interp(y, [-1.5, -1.2, -0.9, -0.6, 0.2, 0.7, 1.0, 1.3], [62, 72, 90, 108, 108, 98, 78, 58])
    ears = ear_window(y, turn)
    reach = radius(np.clip(y, BOTTOM, TOP), turn) * 1.1 + 0.09
    # Nose and beard stand well out; the curls above the forehead only a little.
    reach = np.where(aside < 55, np.where(y < 0.9, np.maximum(reach, 1.36), reach + 0.17), reach)
    reach = np.where(ears, 1.19, reach)
    wall = (p[:, 2] < -0.3) & (tone > 0.58)
    keep = (y > -1.5) & (y < 1.36) & (aside < np.where(ears, 122, limit)) & (r < reach) & ~wall
    p, n, tone = p[keep], n[keep], tone[keep]
    keep = largest_piece(p, 0.045)
    return p[keep], n[keep], tone[keep], limit


def settle(p, k, radii):
    """Ease the scan's torn rim onto the plain head, so that no ledge is left."""
    r, turn = polar(p)
    y = p[:, 1]
    aside = np.degrees(np.abs(turn))
    limit = np.interp(y, [-1.5, -1.2, -0.9, -0.6, 0.2, 0.7, 1.0, 1.3], [62, 72, 90, 108, 108, 98, 78, 58])
    weight = np.clip((aside - (limit - 22)) / 18, 0, 1)
    weight = np.maximum(weight, np.clip((-1.32 - y) / 0.15, 0, 1) * np.clip((aside - 30) / 20, 0, 1))
    # The scan ends where it ends, not only where it was trimmed: ease every edge.
    covered = np.isfinite(radii).astype(float)
    for _ in range(3):
        covered = (covered + neighbours(covered)) / 2
    face = (aside < 55) & (y < 0.8) & (y > -1.32)
    weight = np.maximum(weight, np.where(face, 0, np.clip((0.97 - covered[cell_of(y, turn)]) * 2.2, 0, 1)))
    weight[ear_window(y, turn)] = 0
    skin = plain(y, turn, k)
    thick, _ = hair_thickness(skin)
    goal = np.hypot(skin[:, 0], skin[:, 2]) + 0.6 * thick
    scale = 1 + weight * (goal / np.maximum(r, 1e-6) - 1)
    return p * np.stack([scale, np.ones_like(scale), scale], axis=1)


def missing(q, scan):
    """Where the fill is wanted: not on the face, and not on or just in front of the scan."""
    r, turn = polar(q)
    y = q[:, 1]
    face = (np.abs(turn) < np.radians(60)) & (y < 0.8) & (y > -1.38)
    wanted = ~face & ~near(q, scan, 0.036)
    for behind in (0.06, 0.11, 0.16):
        inward = 1 - behind / np.maximum(r, 0.2)
        wanted &= ~near(q * np.stack([inward, np.ones_like(r), inward], axis=1), scan, 0.036)
    return wanted


def base(step=0.029):
    """The flat cut under the shoulders, so that they are not open from below."""
    half, front, back = SECTIONS[0, 1:]
    x, z = (a.ravel() for a in np.meshgrid(np.arange(-half, half, step), np.arange(-back, front, step)))
    p = np.stack([x, np.full(len(x), BOTTOM), z], axis=1) + RNG.uniform(-0.25, 0.25, (len(x), 3)) * [step, 0, step]
    r, turn = polar(p)
    p = p[r < radius(np.full(len(p), BOTTOM), turn)]
    return p, np.tile([0.0, -1.0, 0.0], (len(p), 1)), np.full(len(p), 0.42)


def outward(p, n):
    """The points that are seen from outside; torn edges that curl inward hide nothing."""
    out = p - [0, 0.1, 0]
    out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
    return p[np.sum(n * out, axis=1) > 0.25]


def fill(scan, k, photo_path):
    """Skin, hair and shoulders where the scan has nothing."""
    skin, normal = shell(k, 0.029)
    thick, hairy = hair_thickness(skin)

    # Bare skin, running down into the shirt.
    p, n = skin[~hairy], normal[~hairy]
    keep = missing(p, scan)
    p, n = p[keep], n[keep]
    tone = np.full(len(p), 0.66)
    photo, mask = sculpt.portrait(photo_path)
    shirt = np.clip((-1.52 - p[:, 1]) / 0.12, 0, 1)
    worn = sculpt.project(p - [0, 0.1, 0], n, np.full(len(p), 0.42), photo, mask, 0.9, 2.5)
    tone = tone * (1 - shirt) + worn * shirt
    skin_part = ("skin", p, n, tone)

    # The dark under the curls.
    under = skin[hairy] + normal[hairy] * (thick[hairy] * 0.45)[:, None]
    keep = missing(under, scan)
    under, under_n = under[keep], normal[hairy][keep]

    roots, out, deep = skin[hairy], normal[hairy], thick[hairy]
    pick = RNG.choice(len(roots), 1100, replace=False)
    centres = roots[pick] + out[pick] * (deep[pick] * RNG.uniform(0.6, 0.95, len(pick)))[:, None]
    size = RNG.uniform(0.038, 0.07, len(pick)) * np.clip(0.4 + deep[pick] / 0.16, 0.5, 1)
    curls, curls_n = sculpt.torus_curls(centres, out[pick], size, 0.016, 1.5 * np.pi, 20)
    shade = np.repeat(RNG.choice([0.05, 0.09, 0.14, 0.22, 0.36], len(pick), p=[0.3, 0.3, 0.2, 0.13, 0.07]), 20)
    # A curl goes in whole or not at all.
    keep = np.repeat(missing(curls, scan).reshape(-1, 20).mean(axis=1) > 0.6, 20)
    hair_part = (
        "hair",
        np.concatenate([under, curls[keep]]),
        np.concatenate([under_n, curls_n[keep]]),
        np.concatenate([np.full(len(under), 0.07), shade[keep]]),
    )

    # Curls that only mend the small holes under the chin.
    p, n, tone = sculpt.beard()
    keep = near(p, scan, 0.17) & ~near(p, scan, 0.075) & (p[:, 1] > -1.45)
    return [skin_part, hair_part, ("beard", p[keep], n[keep], tone[keep]), ("base", *base())]


def glasses(scan, head):
    """Frames resting on the nose, with arms that lie along the sides of the head."""
    x, y, z = scan.T
    nose = np.percentile(z[(np.abs(x) < 0.08) & (np.abs(y - 0.14) < 0.06) & (z > 0)], 98)

    def front(across):
        return nose + 0.04 - 0.27 * np.asarray(across) ** 2

    def reach(side, height, depth):
        at = (np.abs(head[:, 1] - height) < 0.07) & (np.abs(head[:, 2] - depth) < 0.07) & (head[:, 0] * side > 0.3)
        return float(np.percentile(head[at, 0] * side, 93))

    parts = []
    for centre in (-0.47, 0.47):
        frame = sculpt.lens_frame(centre, 0.03, 0.34, 0.22)
        frame[:, 2] = front(frame[:, 0])
        parts.append(sculpt.tube(frame, 0.033))
    parts.append(sculpt.tube(
        [(-0.15, 0.14, front(0.15)), (0.0, 0.19, front(0) + 0.03), (0.15, 0.14, front(0.15))], 0.028,
    ))
    for side in (-1, 1):
        path = [(side * 0.8, 0.16, float(front(0.8)))]
        for height, depth, off in ((0.15, 0.62, 0.04), (0.13, 0.3, 0.03), (0.11, -0.02, 0.01), (-0.08, -0.22, -0.02)):
            path.append((side * (min(reach(side, height, depth), 1.08) + off), height, depth))
        parts.append(sculpt.tube(path, 0.028))
    p = np.concatenate([a for a, _ in parts])
    n = np.concatenate([b for _, b in parts])
    return "glasses", p, n, np.full(len(p), 0.04)


def build(scan_path, photo_path):
    """The head as named parts, each with its points, normals and tone."""
    p, n, tone = read_scan(scan_path)
    p, n, tone, _ = trim(p, n, tone)
    pick = even(p, 0.024)
    p, n, tone = p[pick], n[pick], tone[pick]
    tone = np.clip((contrast(p, tone) - 0.03) * 1.45, 0, 0.82)

    radii = scan_radii(p)
    k = meeting_field(radii)
    p = settle(p, k, radii)
    parts = [("scan", p, n, tone)] + fill(outward(p, n), k, photo_path)
    head = np.concatenate([part[1] for part in parts])
    parts.append(glasses(p, head))

    keep = largest_piece(np.concatenate([part[1] for part in parts]), 0.05)
    out, start = [], 0
    for name, p, n, t in parts:
        here = keep[start : start + len(p)]
        start += len(p)
        # Centre on the head, so it turns about its own neck.
        out.append((name, p[here] + [0, 0.02, 0.05], n[here], t[here]))
    return out


def main(scan_path, photo_path, target):
    parts = build(scan_path, photo_path)
    for name, p, _, _ in parts:
        print(f"  {name}: {len(p)}")
    p, n, t = (np.concatenate([part[i] for part in parts]) for i in (1, 2, 3))
    cloud.write(target, p, n, t)
    print(f"{len(p)} points -> {target}")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
