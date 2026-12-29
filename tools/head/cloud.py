"""The point cloud file the site renders: positions, normals and tone per point."""

import struct

import numpy as np

MAGIC = b"PTS1"


def write(path, position, normal, tone, seed=7):
    """Write points in random order, so that any prefix is an even, coarser cloud."""
    order = np.random.default_rng(seed).permutation(len(position))
    position, normal, tone = position[order], normal[order], tone[order]
    scale = float(np.abs(position).max()) / 32000.0
    unit = normal / np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)
    with open(path, "wb") as out:
        out.write(MAGIC)
        out.write(struct.pack("<If", len(position), scale))
        out.write(np.round(position / scale).astype("<i2").tobytes())
        out.write(np.round(unit * 127).astype("i1").tobytes())
        out.write(np.round(np.clip(tone, 0, 1) * 255).astype("u1").tobytes())
