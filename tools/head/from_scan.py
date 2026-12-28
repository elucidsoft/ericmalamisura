"""Build the head's point cloud from a phone scan, completed where it has no data.

The face, ears, beard and neck are the scan's own surface. The back of the head
and the crown, which a phone held in front does not see, are grown from the
sculpted head and fitted to meet the scan's edge. Glasses and shoulders come
from the sculpt too.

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


def warp(p, scan):
    """Draw the sculpt's points in or out, height by height and side by side, to meet the scan."""
    heights = np.linspace(-1.4, 1.9, 23)
    turns = np.linspace(-np.pi, np.pi, 33)

    def cells(q):
        h = np.clip(np.searchsorted(heights, q[:, 1]) - 1, 0, len(heights) - 2)
        a = np.clip(np.searchsorted(turns, np.arctan2(q[:, 0], q[:, 2])) - 1, 0, len(turns) - 2)
        return h, a

    def outer(q):
        out = np.full((len(heights) - 1, len(turns) - 1), np.nan)
        h, a = cells(q)
        radius = np.hypot(q[:, 0], q[:, 2])
        for i in range(out.shape[0]):
            for j in range(out.shape[1]):
                here = radius[(h == i) & (a == j)]
                if len(here) > 12:
                    out[i, j] = np.percentile(here, 90)
        return out

    ratio = outer(scan) / outer(p)
    known = np.isfinite(ratio)
    ratio = np.where(known, np.clip(ratio, 0.82, 1.18), 1.0)
    # Spread what the scan shows into what it does not, fading toward the sculpt's own shape.
    for _ in range(60):
        spread = (np.roll(ratio, 1, 1) + np.roll(ratio, -1, 1)
                  + np.vstack([ratio[:1], ratio[:-1]]) + np.vstack([ratio[1:], ratio[-1:]])) / 4
        ratio = np.where(known, ratio, 0.97 * spread + 0.03)
    h, a = cells(p)
    k = ratio[h, a]
    return p * np.stack([k, np.ones_like(k), k], axis=1)


def directions(q):
    """Which way each point lies from the head's upright axis: a height and a turn."""
    h = np.floor((q[:, 1] + 2.0) / 0.16).astype(int)
    a = np.floor((np.arctan2(q[:, 0], q[:, 2]) + np.pi) / (np.pi / 14)).astype(int) % 28
    return h * 100 + a


def nape(scan, step=0.028):
    """The back of the neck, as wide at each height as the scan shows the neck to be."""
    heights = np.arange(-1.9, -0.5, step)
    widths = []
    for y in heights:
        side = scan[(np.abs(scan[:, 1] - y) < 0.09) & (np.abs(scan[:, 2]) < 0.4), 0]
        widths.append(np.percentile(np.abs(side), 88) if len(side) > 20 else np.nan)
    widths = np.array(widths)
    known = np.isfinite(widths)
    widths = np.interp(heights, heights[known], widths[known])
    widths = np.convolve(np.pad(widths, 4, mode="edge"), np.ones(9) / 9, mode="valid") * 0.96
    points, normals = [], []
    for y, a in zip(heights, widths):
        b = 0.88
        turn = np.arange(np.pi / 2, np.pi * 1.5, step / max(a, b))
        turn = turn + RNG.uniform(-0.01, 0.01, len(turn))
        q = np.stack([a * np.sin(turn), np.full(len(turn), y) + RNG.uniform(-0.01, 0.01, len(turn)), b * np.cos(turn)], axis=1)
        m = q / [a * a, 1e9, b * b]
        points.append(q)
        normals.append(m / np.linalg.norm(m, axis=1, keepdims=True))
    q = np.concatenate(points)
    return q, np.concatenate(normals), np.full(len(q), 0.62)


def main(scan_path, photo_path, target):
    marks = json.loads((Path(__file__).parent / "landmarks.json").read_text())
    turn = np.array(marks["turn"], dtype=float)
    rotate, scale, shift = fit(
        np.array([marks["marks"][n] for n in NAMES]), np.array([marks["targets"][n] for n in NAMES])
    )

    corners, normals, uvs, picture = glb.read(scan_path)
    p, n, tone = glb.sample(corners, normals, uvs, picture, 600_000, RNG)
    p = p @ (scale * rotate @ turn).T + shift
    n = n @ (rotate @ turn).T

    # The wall behind the head came along as bright flaps: keep what is head.
    radius = np.hypot(p[:, 0], p[:, 2])
    wall = (p[:, 2] < -0.3) & (tone > 0.58)
    stray = (radius > 1.42) & (p[:, 1] > -1.2) | (p[:, 2] < -1.45)
    keep = ~(wall | stray)
    p, n, tone = p[keep], n[keep], tone[keep]
    keep = largest_piece(p)
    p, n, tone = p[keep], n[keep], tone[keep]
    pick = even(p, 0.024)
    p, n, tone = p[pick], n[pick], tone[pick]
    tone = np.clip((contrast(p, tone) - 0.03) * 1.45, 0, 0.82)
    print(f"  scan: {len(p)}")
    parts = [(p, n, tone)]

    # What the scan did not see, from the sculpt.
    cells, counts = np.unique(directions(p), return_counts=True)
    seen = cells[counts > 20]
    radius = np.hypot(p[:, 0], p[:, 2])
    reach = {c: np.percentile(radius[directions(p) == c], 70) for c in seen}
    for build in (sculpt.hair, sculpt.skin, sculpt.neck, sculpt.beard):
        q, m, t = build()
        if build is sculpt.beard:
            # The beard only mends the holes under the chin.
            missing = ~near(q, p, 0.085)
        else:
            q = warp(q, p)
            # The crown the scan lacks sits a little flatter than the sculpt's.
            q[:, 1] = np.where(q[:, 1] > 1.15, 1.15 + (q[:, 1] - 1.15) * 0.7, q[:, 1])
            # Nothing is added where the scan looked, nor anywhere on the face.
            face = (q[:, 2] > 0.25) & (q[:, 1] < 0.85) & (q[:, 1] > -1.6)
            # A hole in the scan's own surface is mended from just behind it.
            inside = np.hypot(q[:, 0], q[:, 2]) < np.array([reach.get(c, 0) for c in directions(q)])
            hole = inside & (q[:, 2] < 0.1)
            missing = (~np.isin(directions(q), seen) | hole) & ~face & ~near(q, p, 0.085)
        print(f"  {build.__name__}, filling in: {missing.sum()}")
        parts.append((q[missing], m[missing], t[missing]))

    q, m, t = nape(p)
    missing = ~near(q, p, 0.085)
    print(f"  nape, filling in: {missing.sum()}")
    parts.append((q[missing], m[missing], t[missing]))

    # Glasses sit on the nose, far enough off the face to be drawn on their own.
    q, m, t = sculpt.glasses(0.035)
    behind = p[(np.abs(p[:, 0]) > 0.15) & (np.abs(p[:, 0]) < 0.9) & (np.abs(p[:, 1] - 0.04) < 0.24), 2]
    forward = max(0.0, np.percentile(behind, 99) + 0.15 - 1.14)
    q[:, 2] += forward * np.clip((q[:, 2] - 0.2) / 0.8, 0, 1)
    print(f"  glasses moved forward by {forward:.2f}")
    parts.append((q, m, t))

    q, m, t = sculpt.trunk(0.038)
    photo, mask = sculpt.portrait(photo_path)
    t = sculpt.project(q, m, t, photo, mask, 0.9, 2.5)
    q = q + [0, 0.1, 0]
    parts.append((q, m, t))

    p = np.concatenate([x[0] for x in parts])
    n = np.concatenate([x[1] for x in parts])
    t = np.concatenate([x[2] for x in parts])
    # Centre on the head, so it turns about its own neck.
    p = p + [0, 0.02, 0.05]
    cloud.write(target, p, n, t)
    print(f"{len(p)} points -> {target}")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
