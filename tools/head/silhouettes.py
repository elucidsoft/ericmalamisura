"""Cut the person out of every photo of the scan.

Writes a grey picture for each photo, white where the person is. They come from
private photos, so they belong in an ignored folder. Needs onnxruntime and a
BiRefNet portrait model (both installed beside the project, not in it). The
model is BiRefNet-portrait-epoch_150.onnx from the v0.0.0 release of
github.com/danielgatis/rembg.

    venv/bin/python -I tools/head/silhouettes.py PHOTOS MODEL.onnx OUT
"""
import sys
from pathlib import Path

import numpy as np
import onnxruntime
from PIL import Image

# The model's own input size, and the size the silhouettes are kept at.
SIDE, KEPT = 1024, (768, 1020)
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
SPREAD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def main(photos, model, out):
    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = 14
    session = onnxruntime.InferenceSession(model, options, providers=["CPUExecutionProvider"])
    name = session.get_inputs()[0].name
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    for photo in sorted(Path(photos).glob("*.jpg")):
        target = out / f"{photo.stem}.png"
        if target.exists():
            continue
        image = Image.open(photo).convert("RGB").resize((SIDE, SIDE), Image.LANCZOS)
        data = (np.asarray(image, dtype=np.float32) / 255 - MEAN) / SPREAD
        logits = session.run(None, {name: data.transpose(2, 0, 1)[None]})[-1][0, 0]
        mask = 1 / (1 + np.exp(-logits))
        Image.fromarray(np.round(mask * 255).astype(np.uint8)).resize(KEPT, Image.LANCZOS).save(target)
        print(photo.stem[:8], flush=True)


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
