"""The scan's photos with their camera poses, as RealityScan wrote them beside each."""
import re
from pathlib import Path

import numpy as np

# The photos are 3072 by 4080; the focal length is given for a frame 36 mm long.
WIDTH, HEIGHT = 3072, 4080


def read(folder):
    """Every photo of the folder with its camera, in name order."""
    cameras = []
    for xmp in sorted(Path(folder).glob("*.xmp")):
        text = xmp.read_text()

        def numbers(name):
            found = re.search(rf"<xcr:{name}>([^<]*)</xcr:{name}>", text) or re.search(rf'xcr:{name}="([^"]*)"', text)
            return np.array([float(v) for v in found.group(1).split()])

        cameras.append({
            "photo": xmp.with_suffix(".jpg"),
            "rotate": numbers("Rotation").reshape(3, 3),
            "centre": numbers("Position"),
            "focal": float(numbers("FocalLength35mm")[0]) / 36 * HEIGHT,
            "principal": np.array([WIDTH / 2, HEIGHT / 2])
            + np.array([numbers("PrincipalPointU")[0], numbers("PrincipalPointV")[0]]) * HEIGHT,
            "distortion": numbers("DistortionCoeficients")[:3],
        })
    return cameras


def project(camera, p):
    """Where points of the photos' world land: pixel across, pixel down, distance ahead."""
    q = (p - camera["centre"]) @ camera["rotate"].T
    ahead = q[:, 2]
    x, y = q[:, 0] / ahead, q[:, 1] / ahead
    r2 = x * x + y * y
    k1, k2, k3 = camera["distortion"]
    bend = 1 + r2 * (k1 + r2 * (k2 + r2 * k3))
    across = camera["principal"][0] + camera["focal"] * x * bend
    down = camera["principal"][1] + camera["focal"] * y * bend
    return across, down, ahead


def ray(camera, across, down):
    """The direction in the world that a pixel looks along."""
    x = (across - camera["principal"][0]) / camera["focal"]
    y = (down - camera["principal"][1]) / camera["focal"]
    k1, k2, k3 = camera["distortion"]
    u, v = x, y
    for _ in range(8):
        r2 = u * u + v * v
        bend = 1 + r2 * (k1 + r2 * (k2 + r2 * k3))
        u, v = x / bend, y / bend
    d = camera["rotate"].T @ np.array([u, v, 1.0])
    return d / np.linalg.norm(d)


def meet(origins, directions):
    """The point nearest to all of the rays."""
    a, b = np.zeros((3, 3)), np.zeros(3)
    for o, d in zip(origins, directions):
        m = np.eye(3) - np.outer(d, d)
        a += m
        b += m @ o
    return np.linalg.solve(a, b)
