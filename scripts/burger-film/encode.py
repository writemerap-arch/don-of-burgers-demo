"""
Turns the rendered frames into what the site loads.

  python encode.py <render dir> clients/<slug>/assets

A sweep is rendered once, smoothed to 4x the frames, then played there and back with an
ease at each end, so the loop has no seam. Skips anything whose frames aren't all there yet.
"""
import glob
import math
import os
import shutil
import subprocess
import sys
import tempfile

from PIL import Image

src, assets = sys.argv[1], sys.argv[2]
film = os.path.join(assets, 'film')
os.makedirs(film, exist_ok=True)


def ff(*a):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *a], check=True)


def loop(frames, name, seconds, crf_mp4, crf_webm):
    with tempfile.TemporaryDirectory() as t:
        ff('-framerate', '10', '-i', f'{frames}/%04d.png', '-vf', 'tpad=stop_mode=clone:stop=2,minterpolate=fps=40:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1', f'{t}/i%04d.png')
        m = (len(glob.glob(f'{frames}/[0-9]*.png')) - 1) * 4  # drop the padding
        n = round(seconds * 30)
        for k in range(n):
            j = round((1 - math.cos(math.tau * k / n)) / 2 * (m - 1)) + 1
            os.symlink(f'{t}/i{j:04d}.png', f'{t}/o{k:04d}.png')
        inp = ['-framerate', '30', '-i', f'{t}/o%04d.png', '-pix_fmt', 'yuv420p', '-an']
        ff(*inp, '-c:v', 'libx264', '-preset', 'slow', '-crf', str(crf_mp4), '-movflags', '+faststart', f'{film}/{name}.mp4')
        ff(*inp, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', str(crf_webm), '-row-mt', '1', '-cpu-used', '2', f'{film}/{name}.webm')
    print(name, *(f'{os.path.getsize(f"{film}/{name}.{e}") // 1024} KB {e}' for e in ('mp4', 'webm')), flush=True)


def ready(d, n):
    return len(glob.glob(f'{d}/[0-9][0-9][0-9][0-9].png')) >= n


if ready(f'{src}/hero', 36):
    loop(f'{src}/hero', 'hero', 9, 25, 34)
    Image.open(f'{src}/hero/0000.png').convert('RGB').save(f'{film}/hero.webp', quality=82, method=6)

for d in sorted(glob.glob(f'{src}/card/*')):
    b = os.path.basename(d)
    if ready(d, 22):
        loop(d, b, 7, 26, 36)
    if os.path.exists(f'{src}/still/{b}.png'):
        Image.open(f'{src}/still/{b}.png').convert('RGB').resize((1040, 780), Image.LANCZOS).save(f'{film}/{b}.webp', quality=80, method=6)

if ready(f'{src}/build', 90):
    for size, w in (('desktop', 900), ('mobile', 540)):
        out = os.path.join(assets, 'sequence', size)
        shutil.rmtree(out, ignore_errors=True)
        os.makedirs(out)
        for f in sorted(glob.glob(f'{src}/build/[0-9]*.png')):
            im = Image.open(f)
            im.resize((w, round(w * im.height / im.width)), Image.LANCZOS).save(f'{out}/{int(os.path.basename(f)[:4]) + 1:04d}.webp', quality=74, method=5)
        print(size, sum(os.path.getsize(x) for x in glob.glob(f'{out}/*')) // 1024, 'KB')

if os.path.exists(f'{src}/relief/godfather.json'):
    os.makedirs(f'{assets}/3d', exist_ok=True)
    for x in ('-color.webp', '-depth.png', '.json'):
        shutil.copy(f'{src}/relief/godfather{x}', f'{assets}/3d/godfather{x}')
