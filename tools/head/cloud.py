"""The point cloud file the site renders: positions, normals and tone per point."""

import struct
from pathlib import Path

import numpy as np

MAGIC = b"PTS1"


# The page draws the first file alone; the show's giant head, several times as
# large on a wide screen, adds the second.
PAGE = 36000


def write(path, position, normal, tone, seed=7):
    """Write points in random order, so that the page's share is an even, coarser cloud."""
    order = np.random.default_rng(seed).permutation(len(position))
    scale = float(np.abs(position).max()) / 32000.0
    path = Path(path)
    for name, share in ((path, order[:PAGE]), (path.with_stem(path.stem + "-more"), order[PAGE:])):
        unit = normal[share] / np.maximum(np.linalg.norm(normal[share], axis=1, keepdims=True), 1e-9)
        with open(name, "wb") as out:
            out.write(MAGIC)
            out.write(struct.pack("<If", len(share), scale))
            out.write(np.round(position[share] / scale).astype("<i2").tobytes())
            out.write(np.round(unit * 127).astype("i1").tobytes())
            out.write(np.round(np.clip(tone[share], 0, 1) * 255).astype("u1").tobytes())
