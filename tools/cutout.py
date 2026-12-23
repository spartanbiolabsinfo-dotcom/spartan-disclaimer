#!/usr/bin/env python3
"""Cuts a product's vial out of its photo's background, for the stage at the top of the product page.

  pip install onnxruntime pillow numpy
  curl -L -o isnet.onnx https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx
  python3 tools/cutout.py isnet.onnx <photo file> <photo key> <name>

<photo key> is the photo's key@version in Admin's data (photos[0].k + "@" + photos[0].v), or its images/... path.
Writes images/cut/<name>.webp and adds it to images/cut/cuts.json. A product whose main photo has no cutout
(a new photo from Admin, for example) shows the photo itself on the stage instead.
"""
import json, os, sys
import numpy as np, onnxruntime as ort
from PIL import Image

model, src, key, name = sys.argv[1:5]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "images", "cut")
im = Image.open(src).convert("RGB")
s = ort.InferenceSession(model)
a = np.asarray(im.resize((1024, 1024), Image.BILINEAR)).astype("float32") / 255 - 0.5
m = s.run(None, {s.get_inputs()[0].name: a.transpose(2, 0, 1)[None]})[0][0][0]
m = (m - m.min()) / (m.max() - m.min())
mask = Image.fromarray((m * 255).astype("uint8")).resize(im.size, Image.LANCZOS).point(lambda v: 0 if v < 20 else v)
box = mask.point(lambda v: 255 * (v > 128)).getbbox()
im.putalpha(mask)
im = im.crop(box)
os.makedirs(out, exist_ok=True)
im.save(os.path.join(out, name + ".webp"), quality=90, method=6)
f = os.path.join(out, "cuts.json")
cuts = json.load(open(f)) if os.path.exists(f) else {}
cuts = {k: v for k, v in cuts.items() if v[0] != f"images/cut/{name}.webp"}
cuts[key] = [f"images/cut/{name}.webp", im.width, im.height]
json.dump(cuts, open(f, "w"), indent=1, sort_keys=True)
print(name, im.size)
