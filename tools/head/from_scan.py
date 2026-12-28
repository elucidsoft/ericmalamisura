"""Build the head's point cloud from a phone scan: its photos and its mesh.

The shape all round is what the photos' silhouettes leave standing (a visual
hull). Over the face and ears, where the mesh has the finer detail, the points
and their tone are the mesh's own; everywhere else the tone is read from the
photos that see the point. Only the glasses are drawn: the photos were taken
without them.

    python3 -I tools/head/from_scan.py MODEL.glb PHOTOS SILHOUETTES public/head.bin

PHOTOS holds the pictures with their camera poses, SILHOUETTES what
tools/head/silhouettes.py made of them. All of it stays on this machine; only
the point cloud is published.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
import cloud  # noqa: E402
import from_photo as sculpt  # noqa: E402
import glb  # noqa: E402
import photos  # noqa: E402

RNG = np.random.default_rng(11)
NAMES = ["eye_left", "eye_right", "nose", "ear_left", "mouth"]

# The surface is found along rays: level ones from an upright axis up to the
# middle of the head, and above that rays from that one middle point.
MIDDLE_HIGH, AXIS_DEPTH = 0.1, 0.12
BOTTOM = -1.95
COLUMNS, LOW_ROWS, HIGH_ROWS = 300, 74, 66
TURNS = -np.pi + np.arange(COLUMNS) * 2 * np.pi / COLUMNS
TOP_RISE = np.pi / 2 - 0.01

# How far the bust may reach at each height: half width, front, back. It keeps
# the shoulders small; above the neck it is wide of the head and cuts nothing.
BUST = np.array([
    [-1.95, 1.62, 1.12, 0.98],
    [-1.72, 1.34, 1.12, 0.92],
    [-1.50, 1.08, 1.70, 0.90],
    [-1.28, 1.00, 1.85, 0.92],
    [-0.95, 1.20, 1.75, 1.10],
    [-0.40, 1.60, 1.90, 1.60],
    [0.10, 1.70, 1.90, 1.80],
])

# How far the glasses' edge lies from their wire, and the two tones: a dark page
# shows the edge, paper the dark wire. The edge stays a middle grey: any brighter
# and, seen side on, it is a white line across the head.
EDGE = 0.062
WIRE_TONE, EDGE_TONE = 0.02, 0.42

# A point stands if no more than this many of the photos that have it in frame show empty air.
DOUBTS = 3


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


def even(p, size):
    """One point to a cell, picked at random."""
    order = RNG.permutation(len(p))
    _, first = np.unique(keys(p[order], size), return_index=True)
    return order[first]


def near(p, others, size):
    """Which points of p have one of the others in their own or a neighbouring cell."""
    taken = np.unique(keys(others, size))
    hit = np.zeros(len(p), dtype=bool)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                hit |= np.isin(keys(p + np.array([dx, dy, dz]) * size, size), taken)
    return hit


def contrast(p, tone, size, strength):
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


def setting():
    """What was measured by hand or fitted once: the marks and where the mesh sits among the cameras."""
    return json.loads((Path(__file__).parent / "landmarks.json").read_text())


def frames(marks):
    """How the mesh and the photos' world are turned into the head's own frame."""
    turn = np.array(marks["turn"], dtype=float)
    rotate, _, _ = fit(np.array([marks["marks"][n] for n in NAMES]), np.array([marks["targets"][n] for n in NAMES]))
    a = np.radians(marks["square"]["turn_degrees"])
    spin = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
    place = marks["photos"]["mesh_in_world"]
    turned, size, at = np.array(place["rotate"]), place["scale"], np.array(place["shift"])

    # Upright is the world's upright; which way is right comes from the face.
    up = np.array([0.0, 0.0, 1.0])
    right = turned @ (spin @ rotate).T @ [1.0, 0.0, 0.0]
    right -= up * (right @ up)
    right /= np.linalg.norm(right)
    axes = np.stack([right, up, np.cross(right, up)])
    eyes = (np.array(marks["marks"]["eye_left"]) + marks["marks"]["eye_right"]) / 2 @ (size * turned).T + at
    grow, seat = marks["photos"]["head_scale"], np.array(marks["photos"]["eyes_at"])

    def to_world(p):
        return (p - seat) @ axes / grow + eyes

    def from_mesh(p, n):
        world = p @ turn.T @ (size * turned).T + at
        return grow * (world - eyes) @ axes.T + seat, n @ turn.T @ turned.T @ axes.T

    return to_world, from_mesh


class Views:
    """The photos, asked about points of the head."""

    def __init__(self, folder, silhouettes, to_world):
        self.cameras = photos.read(folder)
        self.to_world = to_world
        self.masks = [
            np.asarray(Image.open(Path(silhouettes) / f"{c['photo'].stem}.png"), dtype=np.uint8)
            for c in self.cameras
        ]

    def doubts(self, p):
        """For each point, how many of the photos that have it in frame show no person there."""
        world = self.to_world(p)
        count = np.zeros(len(p), dtype=np.int16)
        for camera, mask in zip(self.cameras, self.masks):
            across, down, ahead = photos.project(camera, world)
            x = np.floor(across * mask.shape[1] / photos.WIDTH).astype(int)
            y = np.floor(down * mask.shape[0] / photos.HEIGHT).astype(int)
            seen = (ahead > 0) & (x >= 0) & (x < mask.shape[1]) & (y >= 0) & (y < mask.shape[0])
            count[seen] += mask[y[seen], x[seen]] < 128
        return count


def rays():
    """Where each ray of the surface starts and which way it goes, row by row from below."""
    heights = np.linspace(BOTTOM, MIDDLE_HIGH, LOW_ROWS, endpoint=False)
    rises = np.linspace(0, TOP_RISE, HIGH_ROWS)
    start = np.zeros((LOW_ROWS + HIGH_ROWS, COLUMNS, 3))
    way = np.zeros_like(start)
    start[..., 2] = AXIS_DEPTH
    start[:LOW_ROWS, :, 1] = heights[:, None]
    start[LOW_ROWS:, :, 1] = MIDDLE_HIGH
    way[:LOW_ROWS, :, 0] = np.sin(TURNS)
    way[:LOW_ROWS, :, 2] = np.cos(TURNS)
    way[LOW_ROWS:, :, 0] = np.cos(rises)[:, None] * np.sin(TURNS)
    way[LOW_ROWS:, :, 1] = np.sin(rises)[:, None]
    way[LOW_ROWS:, :, 2] = np.cos(rises)[:, None] * np.cos(TURNS)
    return start, way


def column_of(turn):
    return np.round((turn + np.pi) / (2 * np.pi) * COLUMNS).astype(int) % COLUMNS


def cell_of(p):
    """The ray each point lies on: its row and column in the grid of rays, and how far out."""
    q = p - [0, 0, AXIS_DEPTH]
    flat = np.hypot(q[:, 0], q[:, 2])
    below = q[:, 1] < MIDDLE_HIGH
    low = np.clip(np.round((q[:, 1] - BOTTOM) / (MIDDLE_HIGH - BOTTOM) * LOW_ROWS), 0, LOW_ROWS - 1)
    rise = np.arctan2(q[:, 1] - MIDDLE_HIGH, flat)
    high = LOW_ROWS + np.clip(np.round(rise / TOP_RISE * (HIGH_ROWS - 1)), 0, HIGH_ROWS - 1)
    reach = np.where(below, flat, np.hypot(flat, q[:, 1] - MIDDLE_HIGH))
    return np.where(below, low, high).astype(int), column_of(np.arctan2(q[:, 0], q[:, 2])), reach


def hull(views, start, way, step=0.018):
    """How far along each ray the outermost point stands that the photos allow."""
    s, w = start.reshape(-1, 3), way.reshape(-1, 3)
    half, front, back = (np.interp(s[:, 1], BUST[:, 0], BUST[:, i]) for i in (1, 2, 3))
    depth = np.where(w[:, 2] > 0, front, back)
    limit = 1 / np.sqrt((w[:, 0] / half) ** 2 + (w[:, 2] / depth) ** 2 + (w[:, 1] / 1.9) ** 2)
    found = np.zeros(len(s))
    open_ = np.arange(len(s))
    for reach in np.arange(2.2, 0.0, -step):
        ask = open_[limit[open_] >= reach]
        if not len(ask):
            continue
        stands = views.doubts(s[ask] + w[ask] * reach) <= DOUBTS
        found[ask[stands]] = reach
        open_ = np.setdiff1d(open_, ask[stands], assume_unique=True)
        if not len(open_):
            break
    # A ray that met the bust's limit ends on it.
    found = np.where(found > limit - step, limit, found)
    return found.reshape(start.shape[:2])


def around(a):
    """Each cell of a grid with its eight neighbours; columns run round, rows do not."""
    rows = np.pad(a, ((1, 1), (0, 0)), mode="edge")
    return np.stack([np.roll(rows[1 + dy : len(a) + 1 + dy], dx, axis=1) for dy in (-1, 0, 1) for dx in (-1, 0, 1)])


def blur(a, times):
    for _ in range(times):
        a = (a * 2 + np.roll(a, 1, 1) + np.roll(a, -1, 1)
             + np.vstack([a[:1], a[:-1]]) + np.vstack([a[1:], a[-1:]])) / 6
    return a


def round_off(radius):
    """No photo looks down on the crown, so what is left standing there is rough: smooth it."""
    rises = np.concatenate([np.zeros(LOW_ROWS), np.degrees(np.linspace(0, TOP_RISE, HIGH_ROWS))])
    share = np.clip((rises - 35) / 30, 0, 1)[:, None]
    radius = radius * (1 - share) + blur(radius, 60) * share
    # All the rays end in one point at the very top, so they must agree there.
    share = np.clip((rises - 72) / 16, 0, 1)[:, None]
    return radius * (1 - share) + radius.mean(axis=1, keepdims=True) * share


def lay_face(radius, p, start, way):
    """Draw the surface in to the mesh over the face, easing out to the hull round it."""
    row, column, reach = cell_of(p)
    flat = row * COLUMNS + column
    mesh = np.full(radius.size, np.nan)
    order = np.lexsort((reach, flat))
    cells, first = np.unique(flat[order], return_index=True)
    last = np.append(first[1:], len(order)) - 1
    # Nearly the outermost of the mesh's points on a ray, so that a stray one does not count.
    mesh[cells] = reach[order][first + ((last - first) * 0.85).astype(int)]
    mesh = mesh.reshape(radius.shape)
    for _ in range(3):
        near = around(mesh)
        count = np.sum(np.isfinite(near), axis=0)
        mean = np.nansum(near, axis=0) / np.maximum(count, 1)
        mesh = np.where(np.isfinite(mesh), mesh, np.where(count >= 5, mean, np.nan))

    # Where the mesh is trusted: the face, from the beard to the hairline, and the ears.
    y = (start + way * radius[..., None])[..., 1]
    aside = np.degrees(np.abs(TURNS))[None, :]
    face = np.clip((70 - aside) / 16, 0, 1) * np.clip((y + 1.1) / 0.2, 0, 1) * np.clip((0.95 - y) / 0.25, 0, 1)
    ears = np.clip((22 - np.abs(aside - 93)) / 8, 0, 1) * np.clip((y + 0.94) / 0.1, 0, 1) * np.clip((0.06 - y) / 0.1, 0, 1)
    fits = np.isfinite(mesh) & (np.abs(np.nan_to_num(mesh) - radius) < 0.4)
    weight = blur(np.where(fits, np.maximum(face, ears), 0), 4) * fits
    return radius + weight * (np.nan_to_num(mesh) - radius), weight


def surface(radius, start, way, size=0.025):
    """Points spread over the grid's surface, with their normals."""
    p = start + way * radius[..., None]
    up = np.vstack([p[1:], p[-1:]]) - np.vstack([p[:1], p[:-1]])
    round_ = np.roll(p, -1, 1) - np.roll(p, 1, 1)
    n = np.cross(round_, up)
    n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-12)

    right = np.roll(p, -1, 1)
    a, b, c, d = p[:-1], right[:-1], p[1:], right[1:]
    area = (np.linalg.norm(np.cross(b - a, c - a), axis=2) + np.linalg.norm(np.cross(b - d, c - d), axis=2)) / 2
    count = int(area.sum() / size**2 * 2.5)
    pick = RNG.choice(area.size, count, p=(area / area.sum()).ravel())
    row, column = np.unravel_index(pick, area.shape)
    u, v = RNG.random(count)[:, None], RNG.random(count)[:, None]
    nxt = (column + 1) % COLUMNS

    def mix(g):
        low = g[row, column] * (1 - u) + g[row, nxt] * u
        return low * (1 - v) + (g[row + 1, column] * (1 - u) + g[row + 1, nxt] * u) * v

    q, m = mix(p), mix(n)
    keep = even(q, size)
    return q[keep], m[keep] / np.maximum(np.linalg.norm(m[keep], axis=1, keepdims=True), 1e-12)


def base(radius, step=0.03):
    """The flat cut under the bust, so that it is not open from below."""
    x, z = (a.ravel() for a in np.meshgrid(np.arange(-1.5, 1.5, step), np.arange(-1.3, 1.5, step)))
    keep = np.hypot(x, z - AXIS_DEPTH) < radius[0][column_of(np.arctan2(x, z - AXIS_DEPTH))]
    p = np.stack([x[keep], np.full(keep.sum(), BOTTOM), z[keep]], axis=1)
    p = p + RNG.uniform(-0.25, 0.25, p.shape) * [step, 0, step]
    return p, np.tile([0.0, -1.0, 0.0], (len(p), 1))


def greys(views, p, n):
    """Each point's grey, from the photos that look straight at it and have nothing in the way.

    Where none looks straight at it, one that sees it at a slant will do; where
    none sees it at all, the greys round it.
    """
    world = views.to_world(p)
    out_of = views.to_world(p + n) - world
    out_of /= np.linalg.norm(out_of, axis=1, keepdims=True)
    total, weight = np.zeros(len(p)), np.zeros(len(p))
    slant_total, slant_weight = np.zeros(len(p)), np.zeros(len(p))
    for camera, mask in zip(views.cameras, views.masks):
        across, down, ahead = photos.project(camera, world)
        seen = (ahead > 0) & (across >= 0) & (across < photos.WIDTH - 1) & (down >= 0) & (down < photos.HEIGHT - 1)
        x, y = np.where(seen, across, 0).astype(int), np.where(seen, down, 0).astype(int)
        # The nearest of the head's own points in each patch of the photo hides those behind it.
        nearest = np.full((photos.HEIGHT // 24 + 1, photos.WIDTH // 24 + 1), np.inf)
        np.minimum.at(nearest, (y[seen] // 24, x[seen] // 24), ahead[seen])
        to = camera["centre"] - world
        facing = np.sum(out_of * to, axis=1) / np.linalg.norm(to, axis=1)
        person = seen & (ahead < nearest[y // 24, x // 24] + 0.012) & (mask[y // 4, x // 4] > 200)
        picture = Image.open(camera["photo"]).convert("L").resize((768, 1020), Image.LANCZOS)
        picture = np.asarray(picture, dtype=float) / 255
        for use, share, sums, weights in (
            (person & (facing > 0.3), facing**16, total, weight),
            (person & (facing > -0.1), np.clip(facing + 0.1, 0, 1) ** 2 + 1e-6, slant_total, slant_weight),
        ):
            sums[use] += picture[y[use] // 4, x[use] // 4] * share[use]
            weights[use] += share[use]
    grey = np.where(weight > 0, total / np.maximum(weight, 1e-12), np.nan)
    slant = slant_total / np.maximum(slant_weight, 1e-12)
    grey = np.where(np.isfinite(grey), grey, np.where(slant_weight > 0, slant, np.nan))

    # Spread what is known into the rest, a small cell at a time.
    for size in (0.06, 0.12, 0.24, 0.6):
        known = np.isfinite(grey)
        if known.all():
            break
        cells, inverse = np.unique(keys(p, size), return_inverse=True)
        sums = np.bincount(inverse[known], weights=grey[known], minlength=len(cells))
        counts = np.bincount(inverse[known], minlength=len(cells))
        near = np.where(counts > 0, sums / np.maximum(counts, 1), np.nan)
        grey = np.where(known, grey, near[inverse])
    return grey


def matched(grey, p, mesh_p, mesh_grey, share):
    """The photos' greys, brought to the range of the mesh's where both show the same skin."""
    cells, inverse = np.unique(keys(mesh_p, 0.05), return_inverse=True)
    mean = np.bincount(inverse, weights=mesh_grey) / np.bincount(inverse)
    at = np.clip(np.searchsorted(cells, keys(p, 0.05)), 0, len(cells) - 1)
    both = (cells[at] == keys(p, 0.05)) & (share > 0.5) & np.isfinite(grey)
    gain = np.std(mean[at][both]) / np.std(grey[both])
    return np.mean(mean[at][both]) + (grey - np.mean(grey[both])) * gain


def curls(p, n, grey, tone):
    """Let the hair and beard read as curls: their own lights lifted, and raised a little.

    Hair lies where the grey round a point is dark, away from the eyes, nose and ears.
    Its tones are kept clear of black, or it vanishes on a dark page.
    """
    local = contrast(p, grey, 0.1, -1.0)
    face = (np.abs(p[:, 0]) < 0.68) & (p[:, 1] > -0.55) & (p[:, 1] < 0.55) & (p[:, 2] > 0.6)
    ears = (np.abs(p[:, 0]) > 0.8) & (p[:, 1] > -0.85) & (p[:, 1] < -0.05) & (np.abs(p[:, 2]) < 0.34)
    hair = np.clip((0.42 - local) / 0.14, 0, 1) * ~(face | ears)
    detail = grey - contrast(p, grey, 0.06, -1.0)
    lit = np.clip(0.23 + 2.6 * detail + 0.4 * (local - 0.2), 0.13, 0.66)
    raised = p + n * (0.055 * hair * np.clip(detail / 0.09, -1, 1))[:, None]
    return raised, tone * (1 - hair) + lit * hair


def tones(p, grey):
    """Set features apart and spread the greys over the range the characters can show."""
    grey = np.where(np.isfinite(grey), grey, np.nanmedian(grey))
    return grey, np.clip((contrast(p, grey, 0.11, 1.1) - 0.02) * 1.28, 0.02, 0.84)


def features(p, tone):
    """Set the eyes and mouth further apart: they are what a face is read by."""
    x, y, front = np.abs(p[:, 0]), p[:, 1], p[:, 2] > 0.7
    eyes = front * np.clip((0.82 - x) / 0.1, 0, 1) * np.clip((y + 0.2) / 0.08, 0, 1) * np.clip((0.45 - y) / 0.08, 0, 1)
    mouth = front * np.clip((0.55 - x) / 0.1, 0, 1) * np.clip((y + 1.05) / 0.08, 0, 1) * np.clip((-0.5 - y) / 0.08, 0, 1)
    stretched = contrast(p, tone, 0.08, 1.2)
    return np.clip(tone + np.maximum(eyes, mouth) * (stretched - tone), 0.02, 0.9)


def glasses(lenses, radius):
    """Wire frames at the lens places, with arms that lie along the sides of the head."""
    def front(across):
        return 1.36 - 0.14 * np.asarray(across) ** 2

    def reach(side, height, depth):
        """How far out to one side the head stands here."""
        turn = np.arctan2(side, depth - AXIS_DEPTH)
        row = int(min(round((height - BOTTOM) / (MIDDLE_HIGH - BOTTOM) * LOW_ROWS), LOW_ROWS + 2))
        return float(radius[row, column_of(turn)] * abs(np.sin(turn)))

    wires, edges, shades = [], [], []

    def wire(path, radius, edge=None, shade=EDGE_TONE):
        wires.append(sculpt.tube(path, radius, around=8, step=0.014))
        edges.append(sculpt.tube(np.asarray(path, dtype=float) + [0, EDGE, 0] if edge is None else edge, 0.02, around=6, step=0.014))
        shades.append(np.full(len(edges[-1][0]), shade))

    def frame(x, y, grow):
        points = sculpt.lens_frame(x, y, 0.36 + grow, 0.235 + grow)
        points[:, 2] = front(points[:, 0])
        return points

    for x, y, _ in lenses:
        wire(frame(x, y, 0), 0.034, edge=frame(x, y, EDGE))
    (left, high, _), (right, _, _) = lenses
    inner = (left + 0.36, right - 0.36)
    wire([(inner[0], high + 0.1, front(inner[0])), ((inner[0] + inner[1]) / 2, high + 0.16, front(0) + 0.02),
          (inner[1], high + 0.1, front(inner[1]))], 0.03)
    for side, edge in ((-1, left - 0.36), (1, right + 0.36)):
        path = [(edge, high + 0.12, float(front(edge)))]
        for height, depth in ((0.15, 0.85), (0.13, 0.5), (0.1, 0.2), (0.06, -0.05)):
            # Sunk a little into the hair, so that no arm stands out past the head.
            path.append((side * float(np.clip(reach(side, height, depth) - 0.015, 0.85, 1.5)), height, depth))
        path.append((path[-1][0] * 0.97, -0.12, -0.3))
        # No edge to see on an arm: over hair it would be a stripe right across the head.
        wire(path, 0.028, shade=WIRE_TONE)
    p = np.concatenate([a for a, _ in wires + edges])
    n = np.concatenate([b for _, b in wires + edges])
    dark = sum(len(a) for a, _ in wires)
    return p, n, np.concatenate([np.full(dark, WIRE_TONE), *shades])


def build(scan_path, photo_folder, silhouettes):
    """The head as named parts, each with its points, normals and tone."""
    marks = setting()
    to_world, from_mesh = frames(marks)
    views = Views(photo_folder, silhouettes, to_world)

    corners, normals, uvs, picture = glb.read(scan_path)
    mesh_p, mesh_n, mesh_grey = glb.sample(corners, normals, uvs, picture, 600_000, RNG)
    mesh_p, mesh_n = from_mesh(mesh_p, mesh_n)
    keep = views.doubts(mesh_p) <= DOUBTS + 2
    mesh_p, mesh_n, mesh_grey = mesh_p[keep], mesh_n[keep], mesh_grey[keep]

    start, way = rays()
    radius = hull(views, start, way)
    # Spikes and pinholes go; what a single ray says alone is not the head's shape.
    radius = blur(np.median(around(radius), axis=0), 1)
    radius, trust = lay_face(round_off(radius), mesh_p, start, way)

    # Over the face the mesh's own points stand in for the surface's, shading off round it.
    p, n = surface(radius, start, way)
    row, column, _ = cell_of(p)
    share = trust[row, column]
    grey = matched(greys(views, p, n), p, mesh_p, mesh_grey, share)
    pick = even(mesh_p, 0.024)
    row, column, reach = cell_of(mesh_p[pick])
    keep = (RNG.random(len(pick)) < trust[row, column]) & (np.abs(reach - radius[row, column]) < 0.2)
    pick = pick[keep]
    # Where the mesh has a hole, the surface's own point stays.
    keep = (RNG.random(len(p)) >= share) | ~near(p, mesh_p[pick], 0.04)
    p, n, grey = p[keep], n[keep], grey[keep]

    q, m = base(radius)
    shirt = np.median(grey[p[:, 1] < BOTTOM + 0.1])
    grey, tone = tones(np.concatenate([p, mesh_p[pick], q]), np.concatenate([grey, mesh_grey[pick], np.full(len(q), shirt)]))
    first, second = len(p), len(p) + len(pick)
    both, facing = np.concatenate([p, mesh_p[pick]]), np.concatenate([n, mesh_n[pick]])
    both, tone[:second] = curls(both, facing, grey[:second], tone[:second])
    tone[:second] = features(both, tone[:second])
    p, mesh_part = both[:first], both[first:]
    return [
        ("hull", p, n, tone[:first]),
        ("face", mesh_part, mesh_n[pick], tone[first:second]),
        ("base", q, m, tone[second:]),
        ("glasses", *glasses(marks["photos"]["lenses"], radius)),
    ]


def main(scan_path, photo_folder, silhouettes, target):
    parts = build(scan_path, photo_folder, silhouettes)
    for name, p, _, _ in parts:
        print(f"  {name}: {len(p)}")
    p, n, t = (np.concatenate([part[i] for part in parts]) for i in (1, 2, 3))
    cloud.write(target, p, n, t)
    print(f"{len(p)} points -> {target}")


if __name__ == "__main__":
    if len(sys.argv) != 5:
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
