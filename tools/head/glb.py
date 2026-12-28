"""Read a textured mesh from a .glb and spread points over its surface."""
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image

KINDS = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTHS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def read(path):
    """Return corner positions, normals, texture places (all per triangle) and the texture."""
    path = Path(path)
    data = path.read_bytes()
    if data[:4] != b"glTF":
        raise SystemExit(f"{path} is not a .glb file")
    json_length = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20 : 20 + json_length])
    blob = data[20 + json_length + 8 :]

    def accessor(index):
        a = doc["accessors"][index]
        view = doc["bufferViews"][a["bufferView"]]
        width = WIDTHS[a["type"]]
        kind = KINDS[a["componentType"]]
        offset = view.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = view.get("byteStride", 0)
        if stride and stride != width * np.dtype(kind).itemsize:
            raise SystemExit("interleaved buffers are not handled")
        out = np.frombuffer(blob, kind, a["count"] * width, offset)
        return out.reshape(a["count"], width) if width > 1 else out

    primitive = doc["meshes"][0]["primitives"][0]
    faces = accessor(primitive["indices"]).astype(np.int64).reshape(-1, 3)
    attributes = primitive["attributes"]
    position = accessor(attributes["POSITION"]).astype(np.float64)
    # Scans often sit far from the origin; bring this one home before anything else.
    position = position - (position.max(axis=0) + position.min(axis=0)) / 2
    normal = accessor(attributes["NORMAL"]).astype(np.float64)
    uv = accessor(attributes["TEXCOORD_0"]).astype(np.float64)

    material = doc["materials"][primitive["material"]]
    texture = doc["textures"][material["pbrMetallicRoughness"]["baseColorTexture"]["index"]]
    image = doc["images"][texture["source"]]
    if "uri" not in image:
        raise SystemExit("textures packed inside the .glb are not handled")
    name = Path(image["uri"]).name
    picture = Image.open(path.parent / name)
    return position[faces], normal[faces], uv[faces], picture


def sample(corners, normals, uvs, picture, count, rng):
    """Points spread evenly by area, each with its normal and its grey from the texture."""
    a, b, c = corners[:, 0], corners[:, 1], corners[:, 2]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    faces = rng.choice(len(area), count, p=area / area.sum())
    r1 = np.sqrt(rng.random(count))
    r2 = rng.random(count)
    weight = np.stack([1 - r1, r1 * (1 - r2), r1 * r2], axis=1)

    def mix(values):
        return np.einsum("ij,ijk->ik", weight, values[faces])

    position = mix(corners)
    normal = mix(normals)
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9)
    uv = mix(uvs)
    grey = np.asarray(picture.convert("L"), dtype=float) / 255
    height, width = grey.shape
    x = np.clip((uv[:, 0] * width).astype(int), 0, width - 1)
    y = np.clip((uv[:, 1] * height).astype(int), 0, height - 1)
    return position, normal, grey[y, x]
