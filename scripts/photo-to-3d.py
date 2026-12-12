#!/usr/bin/env python3
"""
Turn ONE good photo of a dish into the 3D showcase assets.

  python3 scripts/photo-to-3d.py photo.jpg clients/<slug>/assets/3d/<name> [--cuts cuts.json]

What it does, all on the CPU, no accounts needed:
  1. cuts the dish out of its background (BiRefNet via rembg)
  2. estimates its depth (Depth Anything V2 Small, ONNX, Apache-2.0)
  3. turns that into a relief: a rounded volume from the outline, plus the real
     bumps from the depth (rings, drips, patties)

It writes:
  <name>-color.webp   the cut-out photo (RGBA)
  <name>-depth.png    depth, 16-bit packed into red (high byte) and green (low byte)
  <name>.json         sizes, depth scale, and the layer cuts
  <name>-grid.jpg     the cut-out with a 0..1 grid, for tracing layer cuts

Layer cuts split the dish into layers for the exploded view. Each cut is a polyline
from left to right in 0..1 coordinates of the cut-out, top cut first, for example
  [[[0, 0.42], [0.5, 0.33], [1, 0.31]], [[0, 0.64], [1, 0.54]]]
Run once without --cuts, trace the cuts on <name>-grid.jpg, then either re-run with
--cuts or paste them into "cuts" in <name>.json.

Setup (once):  pip install "rembg[cpu]" onnxruntime opencv-python-headless pillow numpy
The depth model (100 MB) downloads on first run to ~/.cache/photo-to-3d.
Licences: BiRefNet and rembg are MIT; Depth Anything V2 Small is Apache-2.0.
(The Base and Large models are CC BY-NC 4.0: not for client work.)
"""
import argparse, json, os, sys, urllib.request
import numpy as np, cv2
from PIL import Image, ImageDraw

DEPTH_URL = 'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/main/onnx/model.onnx'


def depth_model(path):
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        print('downloading depth model (100 MB) ...')
        urllib.request.urlretrieve(DEPTH_URL, path + '.part')
        os.rename(path + '.part', path)
    import onnxruntime as ort
    return ort.InferenceSession(path, providers=['CPUExecutionProvider'])


def estimate_depth(sess, img, long_side=1008):
    W, H = img.size
    s = long_side / max(W, H)
    w14, h14 = int(round(W * s / 14)) * 14, int(round(H * s / 14)) * 14
    x = np.asarray(img.resize((w14, h14), Image.BICUBIC), np.float32) / 255
    x = ((x - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]).transpose(2, 0, 1)[None].astype(np.float32)
    out = sess.run(None, {sess.get_inputs()[0].name: x})[0]
    d = out[0] if out.ndim == 3 else out[0, 0]
    return (d - d.min()) / (d.max() - d.min() + 1e-6)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('photo'); ap.add_argument('out', help='output path prefix, e.g. clients/x/assets/3d/godfather')
    ap.add_argument('--cuts', help='JSON file with layer cuts (see above)')
    ap.add_argument('--color-width', type=int, default=1400)
    ap.add_argument('--depth-width', type=int, default=512)
    ap.add_argument('--roundness', type=float, default=0.85, help='how deep the volume is vs. its width')
    ap.add_argument('--detail', type=float, default=0.75, help='strength of the bumps from the depth model')
    ap.add_argument('--model', default=os.path.expanduser('~/.cache/photo-to-3d/depth-anything-v2-small.onnx'))
    a = ap.parse_args()

    from rembg import remove, new_session
    src = Image.open(a.photo).convert('RGB')
    print('cutting out ...')
    alpha_full = np.asarray(remove(src, session=new_session('birefnet-general')))[:, :, 3]
    ys, xs = np.where(alpha_full > 20)
    if not len(xs): sys.exit('nothing found in the photo')
    m = int(0.02 * max(src.size))
    box = (max(xs.min() - m, 0), max(ys.min() - m, 0), min(xs.max() + m, src.width), min(ys.max() + m, src.height))
    crop = src.crop(box); crop_a = Image.fromarray(alpha_full).crop(box)

    print('estimating depth ...')
    d_raw = estimate_depth(depth_model(a.model), crop)

    # ---- relief at depth resolution
    W = a.depth_width; H = round(crop.height * W / crop.width)
    al = np.asarray(crop_a.resize((W, H), Image.LANCZOS), np.float32) / 255
    mask = (al > 0.5).astype(np.uint8)
    d = cv2.resize(d_raw.astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC)
    xl = np.full(H, np.nan); xr = np.full(H, np.nan)
    for y in range(H):
        xs_ = np.where(mask[y])[0]
        if len(xs_) > 2: xl[y], xr[y] = xs_.min(), xs_.max()
    rows = ~np.isnan(xl); idx = np.where(rows)[0]

    def smooth(v, k=int(W * 0.03) | 1):
        out = v.copy(); out[idx] = cv2.GaussianBlur(v[idx].reshape(-1, 1).astype(np.float32), (1, k), 0).ravel(); return out

    xc = smooth((xl + xr) / 2); hw = smooth((xr - xl) / 2)
    u = (np.arange(W)[None, :] - xc[:, None]) / np.maximum(hw[:, None], 1)
    prior = np.where(rows[:, None], np.maximum(hw[:, None], 1) * np.sqrt(np.clip(1 - u ** 2, 0, 1)) * a.roundness, 0)
    hp = d - cv2.GaussianBlur(d, (0, 0), W / 40)
    mp = cv2.GaussianBlur(d, (0, 0), W / 40) - cv2.GaussianBlur(d, (0, 0), W / 10)
    dist = cv2.distanceTransform(mask, cv2.DIST_L2, 5)
    fade = np.clip(dist / (W * 0.03), 0, 1); fade = fade * fade * (3 - 2 * fade)
    edge = np.sqrt(np.clip(dist / (W * 0.012), 0, 1))  # front and back meet exactly at the outline
    z = (prior * edge + (hp * W * 0.35 + mp * W * 0.25) * a.detail * fade).clip(0) * mask
    z = cv2.GaussianBlur(z.astype(np.float32), (0, 0), 0.8) * mask
    zmax = float(z.max())
    q = np.round(z / zmax * 65535).astype(np.uint16)
    Image.fromarray(np.dstack([(q >> 8).astype(np.uint8), (q & 255).astype(np.uint8), np.zeros_like(mask)])).save(a.out + '-depth.png', optimize=True)

    # ---- colour: cut-out with interior colours bled past the outline (no background fringe at the seams)
    CW = a.color_width; CH = round(crop.height * CW / crop.width)
    col = np.asarray(crop.resize((CW, CH), Image.LANCZOS)).copy()
    ca = np.asarray(crop_a.resize((CW, CH), Image.LANCZOS))
    cdist = cv2.distanceTransform((ca > 127).astype(np.uint8), cv2.DIST_L2, 5)
    col = cv2.inpaint(col, (((cdist < 5) | (ca <= 127)) * 255).astype(np.uint8), 5, cv2.INPAINT_TELEA)
    Image.fromarray(np.dstack([col, ca])).save(a.out + '-color.webp', quality=88, method=6)

    # ---- grid helper for tracing cuts
    g = Image.new('RGBA', (CW, CH), (24, 19, 15, 255)); g.alpha_composite(Image.fromarray(np.dstack([col, ca])))
    dr = ImageDraw.Draw(g)
    for i in range(1, 20):
        t = i / 20; c = (0, 255, 255, 200) if i % 2 == 0 else (0, 255, 255, 80)
        dr.line([(t * CW, 0), (t * CW, CH)], fill=c); dr.line([(0, t * CH), (CW, t * CH)], fill=c)
        if i % 2 == 0: dr.text((t * CW + 3, 3), f'{t:.1f}', fill='cyan'); dr.text((3, t * CH + 2), f'{t:.1f}', fill='cyan')
    g.convert('RGB').save(a.out + '-grid.jpg', quality=85)

    meta_path = a.out + '.json'
    cuts = []
    if a.cuts: cuts = json.load(open(a.cuts))
    elif os.path.exists(meta_path): cuts = json.load(open(meta_path)).get('cuts', [])
    json.dump({'aspect': round(H / W, 5), 'zmax': round(zmax / W, 5), 'cuts': cuts}, open(meta_path, 'w'), indent=1)
    print(f'done: {a.out}-color.webp, -depth.png, .json ({len(cuts) + 1} layers). Depth {zmax / W:.2f}x width.')


if __name__ == '__main__':
    main()
