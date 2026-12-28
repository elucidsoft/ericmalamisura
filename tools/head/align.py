"""Find where the scan's mesh sits among the photos' cameras.

A first guess comes from features marked by hand in a few photos
(landmarks.json), then the mesh's own texture is matched against the photos.
Prints the values that go into landmarks.json; run it again only for a new scan.

    python3 -I tools/head/align.py MODEL.glb PHOTOS
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, str(Path(__file__).parent))
import from_scan  # noqa: E402
import glb  # noqa: E402
import photos  # noqa: E402

# Photos that look at the face.
FACING = [
    "e7948355", "197db7a3", "0888956f", "ae78b2da", "4323b10b", "c68f1180",
    "95b2f9ee", "16c513e7", "5f1ff328", "95543414", "c8ab3c0e", "041a8afa",
]


def rodrigues(v):
    angle = np.linalg.norm(v)
    if angle < 1e-12:
        return np.eye(3)
    k = v / angle
    kx = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + np.sin(angle) * kx + (1 - np.cos(angle)) * kx @ kx


def main(scan_path, folder):
    marks = from_scan.setting()
    cameras = {c["photo"].name[:8]: c for c in photos.read(folder)}
    turn = np.array(marks["turn"], dtype=float)

    # Where the marked features lie in the photos' world, and the mesh put on them.
    world, local = [], []
    for name, views in marks["photo_marks"].items():
        chosen = [cameras[k] for k in views]
        directions = [photos.ray(cameras[k], *views[k]) for k in views]
        world.append(photos.meet([c["centre"] for c in chosen], directions))
        local.append(marks["marks"][name])
    rotate, scale, shift = from_scan.fit(np.array(local), np.array(world))

    rng = np.random.default_rng(5)
    corners, normals, uvs, picture = glb.read(scan_path)
    p, n, tone = glb.sample(corners, normals, uvs, picture, 200_000, rng)
    p, n = p @ turn.T, n @ turn.T
    face = (p[:, 2] > 0.07) & (np.abs(p[:, 0]) < 0.075) & (p[:, 1] > -0.07) & (p[:, 1] < 0.08)
    pick = rng.choice(int(face.sum()), 6000, replace=False)
    p, n, tone = p[face][pick], n[face][pick], tone[face][pick]
    centre = p.mean(axis=0)

    def place(x):
        r = rodrigues(x[:3]) @ rotate
        s = scale * np.exp(x[6])
        return r, s, scale * rotate @ centre + shift + x[3:6] - s * r @ centre

    def score(x, pictures):
        """How well the mesh's greys agree with each photo's, over the points it sees."""
        r, s, t = place(x)
        q, m = p @ (s * r).T + t, n @ r.T
        total, weight = 0.0, 0.0
        for key, grey in pictures.items():
            camera = cameras[key]
            to = camera["centre"] - q
            facing = np.sum(m * to, axis=1) / np.linalg.norm(to, axis=1)
            a, d, _ = photos.project(camera, q)
            ok = (facing > 0.5) & (a > 1) & (a < photos.WIDTH - 2) & (d > 1) & (d < photos.HEIGHT - 2)
            if ok.sum() < 500:
                continue
            ix, iy = a[ok].astype(int), d[ok].astype(int)
            u, v = a[ok] - ix, d[ok] - iy
            value = (grey[iy, ix] * (1 - u) * (1 - v) + grey[iy, ix + 1] * u * (1 - v)
                     + grey[iy + 1, ix] * (1 - u) * v + grey[iy + 1, ix + 1] * u * v)
            e, f = value - value.mean(), tone[ok] - tone[ok].mean()
            total += ok.sum() * float(e @ f / np.sqrt((e @ e) * (f @ f)))
            weight += ok.sum()
        return total / weight

    # From coarse to fine: blurred photos and long steps first.
    x = np.zeros(7)
    for softness, steps in ((12, (0.08, 0.008, 0.04)), (6, (0.03, 0.003, 0.015)), (3, (0.012, 0.0012, 0.006)), (1, (0.004, 0.0004, 0.002))):
        pictures = {
            key: np.asarray(Image.open(cameras[key]["photo"]).convert("L").filter(ImageFilter.GaussianBlur(softness)), dtype=np.float32)
            for key in FACING
        }
        best = score(x, pictures)
        size = np.array([steps[0]] * 3 + [steps[1]] * 3 + [steps[2]])
        for _ in range(5):
            for _ in range(12):
                moved = False
                for k in range(7):
                    for way in (1, -1):
                        y = x.copy()
                        y[k] += way * size[k]
                        value = score(y, pictures)
                        if value > best + 1e-5:
                            x, best, moved = y, value, True
                            break
                if not moved:
                    break
            size /= 2
        print(f"blur {softness}: match {best:.4f}")

    r, s, t = place(x)
    print(json.dumps({"scale": round(float(s), 6), "rotate": np.round(r, 6).tolist(), "shift": np.round(t, 6).tolist()}))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
