"""
Ingredients for the coded burger films, built as dense meshes with numpy.

Every ingredient returns a Part: vertices, faces, per-vertex colour and a material name.
Units: 1.0 = the radius of a bun (about 5.5 cm). Z is up. Colours are linear RGB.
"""
import numpy as np
from scipy.ndimage import gaussian_filter, gaussian_filter1d
from scipy.spatial import cKDTree

TAU = 2 * np.pi


# ---------------------------------------------------------------- noise
_r = np.random.default_rng(7)
_PERM = np.concatenate([_r.permutation(256)] * 3).astype(np.int32)
_G = _r.normal(size=(256, 3))
_G = (_G / np.linalg.norm(_G, axis=1, keepdims=True)).astype(np.float32)


def perlin(p):
    """gradient noise, about -1..1, for points of shape (..., 3)"""
    p = np.asarray(p, np.float32)
    i = np.floor(p).astype(np.int32)
    f = p - i
    i &= 255
    w = f * f * f * (f * (f * 6 - 15) + 10)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = _PERM[_PERM[_PERM[i[..., 0] + dx] + i[..., 1] + dy] + i[..., 2] + dz]
                g = _G[h]
                d = g[..., 0] * (f[..., 0] - dx) + g[..., 1] * (f[..., 1] - dy) + g[..., 2] * (f[..., 2] - dz)
                k = (w[..., 0] if dx else 1 - w[..., 0]) * (w[..., 1] if dy else 1 - w[..., 1]) * (w[..., 2] if dz else 1 - w[..., 2])
                out = out + d * k
    return out * 1.6


def fbm(p, octaves=4, gain=0.5, lac=2.03):
    a, s, out = 1.0, 0.0, 0
    for k in range(octaves):
        out = out + a * perlin(p * lac**k + 17.3 * k)
        s += a
        a *= gain
    return out / s


def ridged(p, octaves=4, gain=0.5):
    a, s, out = 1.0, 0.0, 0
    for k in range(octaves):
        out = out + a * (1 - np.abs(perlin(p * 2.1**k + 31.7 * k)) * 2)
        s += a
        a *= gain
    return out / s


def worley(p, size, seed=0):
    """F1 and F2 distances to random cells of roughly `size`, in units of size"""
    q = p.reshape(-1, 3)
    lo, hi = q.min(0) - size, q.max(0) + size
    n = np.maximum(((hi - lo) / size).astype(int), 1)
    g = np.stack(np.meshgrid(*[np.arange(k) for k in n], indexing='ij'), -1).reshape(-1, 3)
    pts = lo + (g + np.random.default_rng(seed).random(g.shape)) * size
    d, idx = cKDTree(pts).query(q, k=2, workers=-1)
    return (d[:, 0] / size).reshape(p.shape[:-1]), (d[:, 1] / size).reshape(p.shape[:-1]), idx[:, 0].reshape(p.shape[:-1])


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return np.asarray(a) * (1 - t[..., None]) + np.asarray(b) * t[..., None]


def ramp(t, stops):
    """piecewise colour ramp: [(pos, (r,g,b)), ...]"""
    x = [s[0] for s in stops]
    return np.stack([np.interp(t, x, [s[1][c] for s in stops]) for c in range(3)], -1)


# ---------------------------------------------------------------- meshes
class Part:
    def __init__(self, v, f, c, mat, name='part'):
        self.v, self.f, self.c, self.mat, self.name = np.asarray(v, np.float32), np.asarray(f, np.int32), np.asarray(c, np.float32), mat, name

    def moved(self, x=0, y=0, z=0, rz=0.0, rx=0.0, ry=0.0, s=1.0):
        v = self.v * s
        for ang, (a, b) in ((rx, (1, 2)), (ry, (2, 0)), (rz, (0, 1))):
            if ang:
                c, n = np.cos(ang), np.sin(ang)
                va, vb = v[:, a] * c - v[:, b] * n, v[:, a] * n + v[:, b] * c
                v = v.copy()
                v[:, a], v[:, b] = va, vb
        return Part(v + np.array([x, y, z], np.float32), self.f, self.c, self.mat, self.name)


def join(parts, name=None):
    v, f, c, n = [], [], [], 0
    for p in parts:
        v.append(p.v), f.append(p.f + n), c.append(p.c)
        n += len(p.v)
    return Part(np.concatenate(v), np.concatenate(f), np.concatenate(c), parts[0].mat, name or parts[0].name)


def grid_faces(nv, nu, wrap=True):
    i = np.arange(nv - 1)[:, None]
    j = np.arange(nu if wrap else nu - 1)[None, :]
    k = (j + 1) % nu
    a, b, c, d = i * nu + j, i * nu + k, (i + 1) * nu + k, (i + 1) * nu + j
    return np.stack(np.broadcast_arrays(a, b, c, d), -1).reshape(-1, 4)


def grid_normals(P, wrap=True):
    if wrap:
        du = np.roll(P, -1, 1) - np.roll(P, 1, 1)
    else:
        du = np.gradient(P, axis=1)
    dv = np.gradient(P, axis=0)
    n = np.cross(dv, du)
    return n / (np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9)


def revolve(profile, nv, nu):
    """profile: (r, z) points from top centre, round the outside, to bottom centre"""
    pr = np.asarray(profile, float)
    t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pr, axis=0), axis=1))])
    q = np.linspace(0, t[-1], nv)
    fine = np.linspace(0, t[-1], 2000)
    r = gaussian_filter1d(np.interp(fine, t, pr[:, 0]), 18, mode='nearest')
    z = gaussian_filter1d(np.interp(fine, t, pr[:, 1]), 18, mode='nearest')
    r, z = np.interp(q, fine, r), np.interp(q, fine, z)
    r[0] = r[-1] = 1e-4
    th = np.linspace(0, TAU, nu, endpoint=False)
    P = np.stack([r[:, None] * np.cos(th), r[:, None] * np.sin(th), np.repeat(z[:, None], nu, 1)], -1)
    return P.astype(np.float32), th, q / t[-1]


def wobble(th, seed, amp, freq=1.0):
    """smooth periodic noise around a circle"""
    p = np.stack([np.cos(th) * freq, np.sin(th) * freq, np.full_like(th, seed * 3.7)], -1)
    return amp * fbm(p + seed * 1.9, 3)


# ---------------------------------------------------------------- what a layer rests on
class Support:
    """outline and height of everything stacked so far, so cheese and sauce can drape over it"""
    N = 180

    def __init__(self, v, limit=1.45):
        th = np.arctan2(v[:, 1], v[:, 0])
        r = np.hypot(v[:, 0], v[:, 1])
        b = ((th + np.pi) / TAU * 360).astype(int) % 360
        o = np.zeros(360)
        np.maximum.at(o, b, r)
        self.out = gaussian_filter1d(np.where(o == 0, 1, o), 5, mode='wrap')
        n = self.N
        self.lim = limit
        ij = np.clip(((v[:, :2] / limit + 1) / 2 * n).astype(int), 0, n - 1)
        h = np.full((n, n), -1.0)
        np.maximum.at(h, (ij[:, 0], ij[:, 1]), v[:, 2])
        ok = h > -1
        top = h[ok]
        base = np.median(top[top > np.percentile(top, 55)])
        h = np.where(ok & (h > base - 0.12), h, base)
        self.h = gaussian_filter(h, 4.0)
        self.base = base

    def outline(self, th):
        x = ((th + np.pi) / TAU * 360) % 360
        return np.interp(x, np.arange(361), np.append(self.out, self.out[0]))

    def top(self, x, y):
        n = self.N
        i = np.clip((x / self.lim + 1) / 2 * n - 0.5, 0, n - 1.001)
        j = np.clip((y / self.lim + 1) / 2 * n - 0.5, 0, n - 1.001)
        a, b = i.astype(int), j.astype(int)
        fa, fb = i - a, j - b
        h = self.h
        return (h[a, b] * (1 - fa) + h[a + 1, b] * fa) * (1 - fb) + (h[a, b + 1] * (1 - fa) + h[a + 1, b + 1] * fa) * fb


def drape(sup, L, thick, th, nv=150, bend=0.09, fall=1.35, lift=0.0, rim=8.0, seed=0, power=1.7, wave=0.0, bulb=None):
    """a sheet lying on `sup` that runs out to length L(theta) and hangs over the edge"""
    w = np.linspace(0.02, 1, nv)[:, None]
    u = 1 - (1 - w) ** power
    s = u * L[None, :]
    R = sup.outline(th)[None, :]
    inr = np.minimum(s, R * 0.93)
    x, y = inr * np.cos(th), inr * np.sin(th)
    z0 = sup.top(x, y)
    amax = np.clip(fall + wobble(th, seed + 3, 0.35, 1.6), 0.15, 1.62)[None, :]
    e = np.maximum(s - R, 0)
    a = np.minimum(e / bend, amax)
    l = np.maximum(e - bend * amax, 0)
    rad = np.where(s > R, R + bend * np.sin(a) + l * np.cos(amax), s)
    z = z0 - bend * (1 - np.cos(a)) - l * np.sin(amax) + lift
    if wave:
        k = smooth(0.55, 1.0, u)
        rad = rad + wave * k * wobble(th, seed + 9, 1.0, 3.2)[None, :]
    P = np.stack([rad * np.cos(th), rad * np.sin(th), z], -1)
    P = np.stack([gaussian_filter(P[..., k], (1.2, 1.2), mode=('nearest', 'wrap')) for k in range(3)], -1)
    N = grid_normals(P)
    N = np.where(N[..., 2:3] < -0.3, -N, N)
    rd = np.maximum(np.mean(thick) * rim, 1e-3)
    t = thick * np.sqrt(np.clip(1 - np.clip((s - (L[None, :] - rd)) / rd, 0, 1) ** 2, 0, 1))
    if bulb is not None:
        t = t * (1 + bulb[None, :] * np.exp(-(((u - 0.93) / 0.07) ** 2)))
    top = P + N * t[..., None]
    v = np.concatenate([top.reshape(-1, 3), P.reshape(-1, 3)])
    nu = len(th)
    f1 = grid_faces(nv, nu)
    f2 = grid_faces(nv, nu)[:, ::-1] + nv * nu
    last = (nv - 1) * nu
    j = np.arange(nu)
    k = (j + 1) % nu
    rimf = np.stack([last + j, last + k, nv * nu + last + k, nv * nu + last + j], -1)
    return v, np.concatenate([f1[:, ::-1], f2[:, ::-1], rimf[:, ::-1]]), u, s, R, top, N


# ---------------------------------------------------------------- bread
def crown(seed=1, R=1.09, H=0.66, res=1.0):
    pr = [(0, H), (0.25 * R, H * 0.985), (0.5 * R, H * 0.91), (0.72 * R, H * 0.76), (0.89 * R, H * 0.55), (0.985 * R, H * 0.33), (R, H * 0.2),
          (0.985 * R, H * 0.09), (0.94 * R, 0.015), (0.88 * R, 0.0), (0.6 * R, 0.012), (0.3 * R, 0.015), (0, 0.015)]
    P, th, q = revolve(pr, int(420 * res), int(1000 * res))
    side = smooth(0.0, 0.2, P[..., 2])
    # soft hand-shaped unevenness and a couple of faint creases, like their bun
    P[..., :2] *= (1 + wobble(th, seed, 0.045, 0.9)[None, :] * 1.0)[..., None]
    P[..., 2] *= 1 + 0.05 * fbm(P * 0.9 + seed * 5, 2)
    N = grid_normals(P)
    big = fbm(P * 1.5 + seed * 11, 3)
    crease = np.zeros(P.shape[:2])
    rng = np.random.default_rng(seed)
    for k in range(3):
        a = rng.uniform(0, TAU)
        d = P[..., 0] * np.cos(a) + P[..., 1] * np.sin(a) - rng.uniform(-0.45, 0.45) + 0.30 * perlin(P * 1.6 + k * 9)
        crease += 0.6 * np.exp(-((d / 0.05) ** 2)) * smooth(0.1, 0.4, perlin(P * 1.1 + k * 21) + 0.25)
    wr = ridged(P * np.array([7, 7, 9], np.float32) + 0.6 * np.stack([perlin(P * 3 + k * 5) for k in range(3)], -1), 3)
    dim, _, idd = worley(P, 0.16, seed + 3)
    pit = np.exp(-((dim / 0.16) ** 2)) * (np.random.default_rng(seed).random(idd.max() + 1)[idd] > 0.72)
    d = 0.034 * big + side * (-0.012 * crease - 0.0055 * smooth(0.55, 0.95, wr) - 0.010 * pit) + 0.0030 * fbm(P * 20, 4)
    # the cut face: open crumb
    face = 1 - smooth(0.02, 0.05, P[..., 2])
    f1, f2, _ = worley(P * np.array([1, 1, 1.0], np.float32), 0.055, seed)
    d = d - face * (0.016 * np.exp(-((f1 / 0.35) ** 2)) - 0.012 * fbm(P * 9, 3))
    P = P + N * d[..., None]
    h = np.clip(P[..., 2] / H, 0, 1)
    tone = h * 0.95 + 0.26 * big + 0.13 * fbm(P * 4.5 + 3, 4) - 0.10 * crease * side + 0.10 * pit - 0.05 * smooth(0.5, 0.95, wr)
    c = ramp(tone, [(0.0, (0.78, 0.44, 0.15)), (0.14, (0.70, 0.345, 0.085)), (0.32, (0.58, 0.225, 0.038)), (0.55, (0.45, 0.140, 0.018)), (0.8, (0.33, 0.085, 0.010)), (1.05, (0.22, 0.050, 0.006))])
    c = c * (1 + 0.16 * fbm(P * 34, 3))[..., None]
    crumb = ramp(0.5 + 0.7 * fbm(P * 6 + 2, 3) - 0.5 * np.exp(-((f1 / 0.4) ** 2)), [(0, (0.55, 0.29, 0.09)), (0.5, (0.83, 0.60, 0.31)), (1, (0.90, 0.72, 0.43))])
    c = mix(c, crumb, face)
    return Part(P.reshape(-1, 3), grid_faces(*P.shape[:2])[:, ::-1], c.reshape(-1, 3), 'bun', 'crown')


def heel(seed=2, R=1.05, H=0.36, res=1.0):
    pr = [(0, H), (0.5 * R, H), (0.86 * R, H * 0.985), (0.955 * R, H * 0.93), (0.995 * R, H * 0.78), (R, H * 0.5), (0.975 * R, H * 0.2), (0.9 * R, 0.02), (0.8 * R, 0), (0.4 * R, 0), (0, 0)]
    P, th, q = revolve(pr, int(300 * res), int(1000 * res))
    P[..., :2] *= (1 + wobble(th, seed, 0.05, 1.0)[None, :])[..., None]
    P[..., 2] *= 1 + 0.10 * fbm(P * np.array([1.3, 1.3, 0.2], np.float32) + seed, 2)
    N = grid_normals(P)
    h = P[..., 2] / H
    face = smooth(0.80, 0.95, h + 0.10 * fbm(P * 7, 3))
    f1, _, _ = worley(P, 0.05, seed)
    big = fbm(P * 2.2 + seed, 3)
    d = 0.024 * big + 0.002 * fbm(P * 26, 3) - face * (0.020 * np.exp(-((f1 / 0.35) ** 2)) - 0.012 * fbm(P * 10, 3))
    P = P + N * d[..., None]
    tone = 1 - h + 0.28 * big + 0.16 * fbm(P * 6, 4)
    c = ramp(tone, [(0.0, (0.76, 0.44, 0.155)), (0.35, (0.66, 0.28, 0.062)), (0.7, (0.50, 0.155, 0.023)), (1.0, (0.33, 0.080, 0.010))])
    crumb = ramp(0.55 + 0.7 * fbm(P * 6 + 9, 3) - 0.5 * np.exp(-((f1 / 0.4) ** 2)), [(0, (0.58, 0.30, 0.09)), (0.5, (0.86, 0.63, 0.33)), (1, (0.92, 0.76, 0.48))])
    c = mix(c, crumb, face) * (1 + 0.08 * fbm(P * 30, 2))[..., None]
    return Part(P.reshape(-1, 3), grid_faces(*P.shape[:2])[:, ::-1], c.reshape(-1, 3), 'bun', 'heel')


# ---------------------------------------------------------------- meat
def beef(seed=3, R=1.06, H=0.27, res=1.0):
    pr = [(0, H), (0.6 * R, H * 0.99), (0.86 * R, H * 0.93), (0.965 * R, H * 0.76), (R, H * 0.48), (0.965 * R, H * 0.2), (0.88 * R, 0.03), (0.6 * R, 0), (0, 0)]
    P, th, _ = revolve(pr, int(340 * res), int(1300 * res))
    P[..., :2] *= (1 + wobble(th, seed, 0.12, 1.5)[None, :])[..., None]
    P[..., 2] += 0.055 * fbm(P * np.array([1.4, 1.4, 0], np.float32) + seed * 3, 2)
    N = grid_normals(P)
    q = P + 0.05 * np.stack([perlin(P * 5 + k * 13 + seed) for k in range(3)], -1)
    a1, a2, ida = worley(q, 0.135, seed)       # coarse mince clods
    b1, b2, _ = worley(q, 0.052, seed + 1)     # fine grain
    clod = smooth(0.0, 0.42, a2 - a1)
    grain = smooth(0.0, 0.5, b2 - b1)
    rng = np.random.default_rng(seed)
    lift = rng.uniform(-1, 1, ida.max() + 1)[ida]
    d = 0.036 * clod + 0.013 * grain + 0.012 * lift * clod + 0.030 * fbm(P * 3.2 + seed, 3) + 0.004 * fbm(P * 40, 2) - 0.03
    P = P + N * d[..., None]
    char = np.clip(0.5 + 0.9 * fbm(P * 2.6 + seed * 7, 4) + 0.30 * (P[..., 2] / H - 0.5), 0, 1)
    c = ramp(clod * 0.6 + grain * 0.4, [(0, (0.030, 0.0085, 0.004)), (0.5, (0.105, 0.030, 0.012)), (1, (0.200, 0.063, 0.024))])
    c = c * (1.25 - 0.72 * char)[..., None] * (1 + 0.25 * lift * clod)[..., None]
    c = c * (1 + 0.25 * fbm(P * 22, 2))[..., None]
    return Part(P.reshape(-1, 3), grid_faces(*P.shape[:2])[:, ::-1], np.clip(c, 0, 1).reshape(-1, 3), 'beef', 'beef')


def flakes(P, N, n, size, seed, colour, mat, stand=0.9, fat=0.17):
    """little curled crumbs of batter stuck on a surface"""
    rng = np.random.default_rng(seed)
    P, N = P.reshape(-1, 3), N.reshape(-1, 3)
    i = rng.choice(len(P), n)
    k = 5
    g = np.linspace(-1, 1, k)
    gx, gy = np.meshgrid(g, g, indexing='ij')
    pos, nor = P[i], N[i]
    t = np.cross(nor, rng.normal(size=(n, 3)))
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    b = np.cross(nor, t)
    sz = size * rng.lognormal(0, 0.45, n)
    asp = rng.uniform(0.45, 1.0, n)
    curl = rng.uniform(0.2, 1.1, n) * rng.choice([-1, 1], n)
    tilt = rng.uniform(0, stand, n)
    jag = rng.uniform(0.65, 1.2, (n, k, k))
    rr = np.maximum(np.abs(gx), np.abs(gy))
    X = gx[None] * jag * sz[:, None, None]
    Y = gy[None] * jag * (sz * asp)[:, None, None]
    Z = curl[:, None, None] * (gx[None] ** 2) * sz[:, None, None] * 0.7 + rng.normal(0, 0.12, (n, k, k)) * sz[:, None, None]
    c, s = np.cos(tilt)[:, None, None], np.sin(tilt)[:, None, None]
    X, Z = X * c - Z * s, X * s + Z * c
    th = (sz * fat * rng.uniform(0.7, 1.5, n))[:, None, None] * (1 - 0.7 * rr[None] ** 2)
    vs = []
    for sg in (1, -1):
        q = pos[:, None, None] + t[:, None, None] * X[..., None] + b[:, None, None] * Y[..., None] + nor[:, None, None] * (Z + sg * th + sz[:, None, None] * 0.25)[..., None]
        vs.append(q.reshape(n, -1, 3))
    v = np.concatenate(vs, 1).reshape(-1, 3)
    f0 = grid_faces(k, k, False)
    ring = [(0, j) for j in range(k)] + [(j, k - 1) for j in range(1, k)] + [(k - 1, j) for j in range(k - 2, -1, -1)] + [(j, 0) for j in range(k - 2, 0, -1)]
    ri = np.array([a * k + b_ for a, b_ in ring])
    side = np.stack([ri, np.roll(ri, -1), np.roll(ri, -1) + k * k, ri + k * k], -1)
    fb = np.concatenate([f0, f0[:, ::-1] + k * k, side])
    f = (fb[None] + (np.arange(n) * 2 * k * k)[:, None, None]).reshape(-1, 4)
    base = np.asarray(colour)[rng.integers(0, len(colour), n)] * rng.uniform(0.75, 1.2, (n, 1))
    col = np.repeat(base[:, None], 2 * k * k, 1).reshape(-1, 3)
    edge = np.tile(np.concatenate([rr.ravel()] * 2), n)
    col = col * (1.12 - 0.30 * edge)[:, None]
    return Part(v, f, np.clip(col, 0, 1), mat, 'flakes')


FRY = [(0.72, 0.33, 0.070), (0.62, 0.23, 0.040), (0.78, 0.43, 0.12), (0.52, 0.155, 0.026), (0.66, 0.28, 0.055)]


def chicken(seed=5, R=1.10, H=0.42, res=1.0):
    """a craggy zinger fillet: big lumps, sharp ridges, then thousands of loose flakes"""
    pr = [(0, H), (0.55 * R, H * 0.98), (0.83 * R, H * 0.88), (0.96 * R, H * 0.68), (R, H * 0.45), (0.95 * R, H * 0.22), (0.84 * R, 0.04), (0.5 * R, 0), (0, 0)]
    P, th, _ = revolve(pr, int(420 * res), int(1300 * res))
    P[..., :2] *= (1 + wobble(th, seed, 0.24, 1.8)[None, :])[..., None]
    N = grid_normals(P)
    q = P + 0.09 * np.stack([perlin(P * 4 + k * 13 + seed) for k in range(3)], -1)
    a1, a2, ida = worley(q, 0.21, seed)
    b1, b2, idb = worley(q, 0.085, seed + 4)
    rng = np.random.default_rng(seed)
    la, lb = rng.uniform(-1, 1, ida.max() + 1)[ida], rng.uniform(-1, 1, idb.max() + 1)[idb]
    ca, cb = smooth(0, 0.35, a2 - a1), smooth(0, 0.4, b2 - b1)
    rg = ridged(q * 5.5 + seed, 4)
    side = 0.45 + 0.55 * smooth(0.45 * R, 0.85 * R, np.hypot(P[..., 0], P[..., 1]))
    d = side * (0.095 * ca * (0.7 + 0.6 * la) + 0.042 * cb * (0.8 + 0.8 * lb) + 0.062 * rg + 0.022 * ridged(q * 14 + seed, 3) + 0.055 * fbm(P * 2.6 + seed, 3)) + 0.006 * fbm(P * 40, 2) - 0.06
    P = P + N * d[..., None]
    N2 = grid_normals(P)
    t = np.clip(0.30 * ca + 0.25 * cb + 0.35 * rg + 0.18 + 0.30 * fbm(P * 3 + 5, 3), 0, 1)
    c = ramp(t, [(0, (0.235, 0.050, 0.010)), (0.3, (0.45, 0.120, 0.020)), (0.6, (0.64, 0.245, 0.043)), (1, (0.80, 0.42, 0.105))])
    c = c * (1 + 0.22 * fbm(P * 24, 2))[..., None]
    body = Part(P.reshape(-1, 3), grid_faces(*P.shape[:2])[:, ::-1], np.clip(c, 0, 1).reshape(-1, 3), 'fried', 'chicken')
    keep = side > 0.7
    fl = flakes(P[keep], N2[keep], int(7000 * res), 0.0165, seed + 1, FRY, 'fried', 1.1, 0.42)
    big = flakes(P[keep], N2[keep], int(420 * res), 0.040, seed + 2, FRY, 'fried', 1.2, 0.36)
    return join([body, fl, big], 'chicken')


def onion_ring(seed=8, R=0.72, r=0.15, res=1.0, flat=0.85):
    nu, nv = int(1100 * res), int(230 * res)
    th = np.linspace(0, TAU, nu, endpoint=False)
    ph = np.linspace(0, TAU, nv, endpoint=False)[:, None]
    Rt = R * (1 + wobble(th, seed, 0.16, 1.2))
    rt = r * (1 + wobble(th, seed + 5, 0.35, 2.2))
    x = Rt + rt * np.cos(ph)
    P = np.stack([x * np.cos(th), x * np.sin(th), rt * flat * np.sin(ph) + r * flat], -1).astype(np.float32)
    P = np.concatenate([P, P[:1]], 0)
    N = grid_normals(P)
    C = np.stack([Rt * np.cos(th), Rt * np.sin(th), np.full_like(th, r * flat)], -1)
    N = np.where(((P - C[None]) * N).sum(-1, keepdims=True) < 0, -N, N)
    a1, a2, ida = worley(P, 0.062, seed)
    la = np.random.default_rng(seed).uniform(-1, 1, ida.max() + 1)[ida]
    cr = smooth(0, 0.45, a2 - a1)
    d = 0.022 * cr * (1 + 0.8 * la) + 0.020 * ridged(P * 8, 3) + 0.030 * fbm(P * 3.5 + seed, 3) - 0.015
    P = P + N * d[..., None]
    P[-1] = P[0]
    t = np.clip(0.35 + 0.4 * cr + 0.25 * la + 0.4 * fbm(P * 3, 3), 0, 1)
    c = ramp(t, [(0, (0.38, 0.115, 0.020)), (0.5, (0.63, 0.265, 0.050)), (1, (0.80, 0.46, 0.13))])
    body = Part(P.reshape(-1, 3), grid_faces(*P.shape[:2]), c.reshape(-1, 3), 'fried', 'ring')
    fl = flakes(P[:-1], N[:-1], int(11000 * res), 0.0125, seed + 1, [(0.70, 0.31, 0.062), (0.62, 0.23, 0.038), (0.76, 0.42, 0.11)], 'fried', 1.0, 0.42)
    return join([body, fl], 'ring')


# ---------------------------------------------------------------- cheese, sauce, leaves
def cheese(sup, seed=1, half=1.0, turn=0.3, thick=0.034, res=1.0):
    th = np.linspace(-np.pi, np.pi, int(1000 * res), endpoint=False)
    a = th - turn
    p = 9.0
    L = half / (np.abs(np.cos(a)) ** p + np.abs(np.sin(a)) ** p) ** (1 / p)
    L = L * (1 + wobble(th, seed, 0.05, 1.3))
    L = np.maximum(L, sup.outline(th) + 0.035)
    v, f, u, s, R, top, N = drape(sup, L, thick, th, nv=int(170 * res), bend=0.10, fall=1.18, rim=0.7, seed=seed, wave=0.045)
    n = len(v) // 2
    c = np.tile(np.array([0.95, 0.40, 0.012]), (len(v), 1))
    k = (1 + 0.05 * fbm(v * 3.0 + seed, 2))[:, None]
    return Part(v, f, c * k, 'cheese', 'cheese')


SAUCES = {
    'mayo': (0.78, 0.64, 0.40), 'garlic': (0.80, 0.69, 0.47), 'house': (0.90, 0.40, 0.11), 'bbq': (0.105, 0.016, 0.006),
    'ketchup': (0.42, 0.018, 0.006), 'spicy': (0.90, 0.36, 0.08), 'mushroom': (0.20, 0.070, 0.022), 'cheese': (0.90, 0.62, 0.16),
}


def sauce(sup, kind, seed=1, over=0.02, drips=5, drop=0.35, thick=0.05, inner=False, res=1.0, spots=False):
    th = np.linspace(-np.pi, np.pi, int(1700 * res), endpoint=False)
    rng = np.random.default_rng(seed)
    L = sup.outline(th) + over + wobble(th, seed, 0.11, 2.6)
    bulb, hang = np.zeros_like(th), np.zeros_like(th)
    for a in rng.uniform(-np.pi, np.pi, drips):
        w = rng.uniform(0.055, 0.100)
        d = np.angle(np.exp(1j * (th - a)))
        amt = rng.uniform(0.35, 1.0)
        hang = np.maximum(hang, drop * amt * np.clip(1 - np.abs(d / w) ** 2.2, 0, 1) ** 0.42 + 0.05 * np.exp(-((d / (w * 2.2)) ** 2)))
        bulb = np.maximum(bulb, 0.7 * amt * np.clip(1 - (d / w) ** 2, 0, 1))
    L = gaussian_filter1d(L + hang, 5 * res, mode='wrap')
    tk = thick * (1 + 0.35 * wobble(th, seed + 2, 1.0, 3)[None, :])
    v, f, u, s, R, top, N = drape(sup, L, tk, th, nv=int(190 * res), bend=0.055, fall=1.5, rim=1.1, seed=seed, power=1.5, bulb=bulb)
    c = np.tile(np.array(SAUCES[kind]), (len(v), 1)) * (1 + 0.06 * fbm(v * 5, 2))[:, None]
    if spots:
        f1, _, idx = worley(v[None], 0.055, seed)
        sp = (smooth(0.20, 0.12, f1[0]) if False else 1 - smooth(0.10, 0.20, f1[0])) * (np.random.default_rng(seed).random(idx.max() + 1)[idx[0]] > 0.55)
        c = mix(c, (0.10, 0.12, 0.025), sp * 0.85)
    return Part(v, f, np.clip(c, 0, 1), 'sauce_' + ('dark' if kind in ('bbq', 'ketchup', 'mushroom') else 'light'), 'sauce')


def lettuce(z, seed=1, R=1.0, n=9, amp=0.085, reach=0.20, res=1.0, droop=0.10, tone=0.0, arc=(0, TAU)):
    """overlapping iceberg pieces that ruffle where they stick out"""
    rng = np.random.default_rng(seed)
    parts = []
    for k in range(n):
        a0 = arc[0] + (arc[1] - arc[0]) * k / n + rng.uniform(-0.2, 0.2)
        span = rng.uniform(0.75, 1.15)
        nu, nv = int(230 * res), int(90 * res)
        x = np.linspace(-1, 1, nu)[None, :]
        s = np.linspace(0, 1, nv)[:, None]
        edge = 1 - 0.30 * np.abs(x) ** 3 + 0.20 * fbm(np.stack([x * 3.2, x * 0 + k, x * 0 + seed], -1), 4)
        r = 0.02 + (R + reach * rng.uniform(0.5, 1.1) - 0.02) * s * edge
        a = a0 + x * span * 0.5 * (1.15 - 0.15 * s)
        grow = smooth(0.62, 1.0, s)
        ph = rng.uniform(0, 9)
        q = np.stack(np.broadcast_arrays(x * 3.1 + ph, s * 1.3, np.full_like(x, seed + k * 7.0)), -1)
        r = r + 0.10 * grow * perlin(q * 1.6 + 40)
        W = np.stack(np.broadcast_arrays(r * np.cos(a), r * np.sin(a), np.full_like(r, seed * 2.3 + k * 1.7)), -1)
        W2 = W + 0.10 * np.stack([perlin(W * 3 + 5), perlin(W * 3 + 25), 0 * r], -1)
        fold = 1.05 * perlin(W2 * 3.6) + 0.60 * perlin(W2 * 7.5 + 9) + 0.22 * perlin(W2 * 16)
        curl = np.sin(x * rng.uniform(5, 8) + 5 * perlin(q * 0.8) + ph) * smooth(0.80, 1.0, s) * 0.55
        ruff = fold + curl
        zz = z + rng.uniform(-0.012, 0.03) + amp * grow * ruff * 1.15 - droop * grow**2 * rng.uniform(0.2, 1.2) + 0.012 * perlin(q * 4)
        r = r + 0.05 * grow * perlin(W2 * 9 + 70)
        P = np.stack(np.broadcast_arrays(r * np.cos(a), r * np.sin(a), zz), -1)
        N = grid_normals(P, False)
        P = P + N * (0.005 * ridged(W * 7, 3))[..., None]
        t = 0.0075 * (1.8 - s)
        v = np.concatenate([(P + N * t[..., None]).reshape(-1, 3), (P - N * t[..., None]).reshape(-1, 3)])
        f1 = grid_faces(nv, nu, False)
        m = nv * nu
        rim = np.concatenate([np.arange(nu), np.arange(1, nv) * nu + nu - 1, (nv - 1) * nu + np.arange(nu - 2, -1, -1), np.arange(nv - 2, 0, -1) * nu])
        side = np.stack([rim, np.roll(rim, -1), np.roll(rim, -1) + m, rim + m], -1)
        g = np.clip(s * 0.95 + 0.25 * perlin(q * 1.5) + 0.18 * ruff * grow + tone + rng.uniform(-0.30, 0.20), 0, 1)
        vein = smooth(0.72, 0.95, ridged(q * np.array([2.4, 0.5, 1]), 2))
        c = ramp(g, [(0, (0.78, 0.82, 0.50)), (0.45, (0.60, 0.72, 0.27)), (0.8, (0.32, 0.50, 0.085)), (1, (0.17, 0.34, 0.035))])
        c = mix(c, (0.80, 0.85, 0.55), vein * 0.45)
        c = np.concatenate([c.reshape(-1, 3)] * 2)
        parts.append(Part(v, np.concatenate([f1, f1[:, ::-1] + m, side[:, ::-1]]), np.clip(c, 0, 1), 'leaf', 'lettuce'))
    return join(parts, 'lettuce')


def tomato(seed=1, R=0.60, H=0.085, res=1.0):
    pr = [(0, H), (0.8 * R, H), (0.96 * R, H * 0.93), (R, H * 0.5), (0.96 * R, H * 0.07), (0.8 * R, 0), (0, 0)]
    P, th, _ = revolve(pr, int(170 * res), int(420 * res))
    rr = np.hypot(P[..., 0], P[..., 1]) / R
    ang = np.broadcast_to(th, rr.shape)
    n = 6
    cell = np.abs(np.sin(ang * n / 2 + 0.5 * perlin(P * 3 + seed)))
    gel = smooth(0.30, 0.55, cell) * smooth(0.22, 0.34, rr) * (1 - smooth(0.74, 0.82, rr))
    N = grid_normals(P)
    P[..., :2] *= (1 + wobble(th, seed, 0.05, 1.3)[None, :])[..., None]
    P = P + N * (-0.012 * gel + 0.004 * fbm(P * 16, 3))[..., None]
    P[..., 2] += 0.05 * fbm(P * np.array([1.2, 1.2, 0]) + seed, 2)
    c = mix(np.broadcast_to((0.62, 0.050, 0.020), P.shape), (0.52, 0.065, 0.012), gel)
    c = mix(c, (0.40, 0.012, 0.006), smooth(0.955, 0.985, rr))
    c = c * (1 + 0.16 * fbm(P * 14, 3))[..., None]
    return Part(P.reshape(-1, 3), grid_faces(*P.shape[:2])[:, ::-1], np.clip(c, 0, 1).reshape(-1, 3), 'tomato', 'tomato')


def jalapeno(seed=1, R=0.17, H=0.055, res=1.0):
    """one pickled ring: olive green, waxy, with the hollow middle and pale ribs"""
    rng = np.random.default_rng(seed)
    wall = R * rng.uniform(0.60, 0.74)
    pr = [(R - wall, H * 0.85), (R - wall * 0.75, H), (R - wall * 0.2, H), (R, H * 0.8), (R, H * 0.2), (R - wall * 0.2, 0), (R - wall * 0.75, 0), (R - wall, H * 0.15), (R - wall, H * 0.85)]
    pr = np.array(pr)
    t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pr, axis=0), axis=1))])
    nv, nu = int(56 * res), int(130 * res)
    q = np.linspace(0, t[-1], nv)
    r, z = np.interp(q, t, pr[:, 0]), np.interp(q, t, pr[:, 1])
    th = np.linspace(0, TAU, nu, endpoint=False)
    k = 1 + wobble(th, seed, 0.16, 1.1)
    P = np.stack([r[:, None] * k * np.cos(th), r[:, None] * k * np.sin(th) * rng.uniform(0.8, 1), np.repeat(z[:, None], nu, 1)], -1)
    P[..., 2] += 0.32 * R * (P[..., 0] / R) ** 2 * rng.uniform(-0.6, 0.9) + 0.2 * R * perlin(P / R * 0.9 + seed)
    skin = smooth(R - wall * 0.24, R - wall * 0.04, np.repeat(r[:, None], nu, 1))
    c = mix(np.broadcast_to((0.40, 0.33, 0.060), P.shape), (0.130, 0.125, 0.012), skin) * (rng.uniform(0.8, 1.15) + 0.2 * fbm(P * 12 + seed, 2))[..., None]
    parts = [Part(P.reshape(-1, 3), grid_faces(nv, nu), np.clip(c, 0, 1).reshape(-1, 3), 'pickle', 'jalapeno')]
    # inner membrane: two thin ribs
    a = rng.uniform(0, TAU)
    for b in (a, a + rng.uniform(1.7, 2.4)):
        m = 24
        u = np.linspace(0, 1, m)[:, None]
        w = np.linspace(-1, 1, 8)[None, :]
        rr = (R - wall * 0.8) * u
        zz = H * 0.5 + w * H * 0.42 * (1 - 0.3 * u)
        for sg in (1, -1):
            off = sg * wall * 0.22
            Q = np.stack(np.broadcast_arrays(rr * np.cos(b) - off * np.sin(b), rr * np.sin(b) + off * np.cos(b), zz), -1)
            Q[..., 2] += 0.32 * R * (Q[..., 0] / R) ** 2 * 0.2
            parts.append(Part(Q.reshape(-1, 3), grid_faces(m, 8, False), np.tile((0.46, 0.45, 0.16), (m * 8, 1)), 'pickle'))
    return join(parts, 'jalapeno')


def nacho(seed=1, size=0.46, res=1.0):
    """a curled red-dusted corn chip, like the ones on the Godfather poster"""
    rng = np.random.default_rng(seed)
    n = int(80 * res)
    th = np.linspace(0, TAU, n * 3, endpoint=False)
    s = np.linspace(0.01, 1, n)[:, None]
    tri = 0.58 / np.cos((th + np.pi / 3) % (TAU / 3) - np.pi / 3)
    L = np.minimum(tri, 0.93) * size * (1 + wobble(th, seed, 0.07, 3))
    x, y = s * L * np.cos(th), s * L * np.sin(th)
    p = np.stack(np.broadcast_arrays(x, y, np.full_like(x, seed * 2.2)), -1)
    z = rng.uniform(0.5, 1.1) * (x**2) / size * 0.8 - rng.uniform(0.1, 0.5) * y**2 / size + 0.045 * fbm(p * 4, 3)
    f1, _, _ = worley(p, 0.09, seed)
    z = z + 0.014 * np.exp(-((f1 / 0.35) ** 2))
    P = np.stack([x, y, z], -1)
    N = grid_normals(P)
    t = 0.013 * np.sqrt(np.clip(1 - s**14, 0, 1))
    m = n * 3 * n
    v = np.concatenate([(P + N * t[..., None]).reshape(-1, 3), (P - N * t[..., None]).reshape(-1, 3)])
    fa = grid_faces(n, n * 3)
    dust = np.clip(0.5 + 0.8 * fbm(p * 7, 4), 0, 1)
    c = ramp(dust, [(0, (0.70, 0.26, 0.040)), (0.5, (0.60, 0.125, 0.018)), (1, (0.42, 0.045, 0.010))]) * (1 + 0.3 * perlin(p * 50))[..., None]
    c = np.concatenate([np.clip(c, 0, 1).reshape(-1, 3)] * 2)
    return Part(v, np.concatenate([fa, fa[:, ::-1] + m]), c, 'chip', 'nacho')


def mushroom_slice(seed=1, size=0.26, H=0.055, res=1.0):
    """a cooked slice: cap and stem outline, pale flesh, browned edge"""
    rng = np.random.default_rng(seed)
    n = int(260 * res)
    th = np.linspace(0, TAU, n, endpoint=False)
    # outline as max of a cap ellipse and a stem box, in polar form
    cap = 1 / np.sqrt((np.cos(th) / 1.0) ** 2 + (np.sin(th) / 0.62) ** 2)
    under = np.where(np.sin(th) < 0, 0.30 / np.maximum(-np.sin(th), 1e-3), 9)
    stem = np.minimum(0.24 / np.maximum(np.abs(np.cos(th)), 1e-3), 0.86 / np.maximum(-np.sin(th), 1e-3)) * (np.sin(th) < 0)
    L = gaussian_filter1d(np.maximum(np.minimum(cap, under), stem), 3, mode='wrap') * size
    s = np.concatenate([np.linspace(0.01, 0.9, int(40 * res)), np.linspace(0.92, 1, 10)])[:, None]
    x, y = s * L * np.cos(th), s * L * np.sin(th)
    p = np.stack(np.broadcast_arrays(x, y, np.full_like(x, seed)), -1)
    bend = rng.uniform(-0.7, 0.7) * x**2 / size + 0.10 * size * perlin(p / size)
    t = H / 2 * np.sqrt(np.clip(1 - s**9, 0, 1))
    top, bot = np.stack([x, y, bend + t], -1), np.stack([x, y, bend - t], -1)
    nv = len(s)
    fa = grid_faces(nv, n)
    v = np.concatenate([top.reshape(-1, 3), bot.reshape(-1, 3)])
    e = smooth(0.80, 1.0, np.broadcast_to(s, x.shape))
    gill = np.exp(-(((y / size + 0.20) / 0.055) ** 2)) * (np.abs(x) < size * 0.8)
    c = mix(np.broadcast_to((0.56, 0.35, 0.155), top.shape), (0.235, 0.090, 0.024), np.clip(e * 0.9 + 0.35 * fbm(p * 12, 3), 0, 1))
    c = mix(c, (0.22, 0.09, 0.03), gill * 0.7)
    return Part(v, np.concatenate([fa, fa[:, ::-1] + nv * n]), np.concatenate([np.clip(c, 0, 1).reshape(-1, 3)] * 2), 'mushroom', 'mushroom')


# ---------------------------------------------------------------- table props from their posters
def whole_mushroom(seed=1, S=0.36, res=1.0):
    pr = np.array([(0, 0.98), (0.45, 0.93), (0.8, 0.74), (0.98, 0.45), (0.97, 0.28), (0.8, 0.20), (0.5, 0.26), (0.33, 0.24), (0.30, 0.05), (0.33, -0.25), (0.30, -0.38), (0, -0.40)]) * S
    P, th, _ = revolve(pr, int(260 * res), int(420 * res))
    P[..., :2] *= (1 + wobble(th, seed, 0.09, 1.0)[None, :])[..., None]
    P = P + grid_normals(P) * (0.02 * S * fbm(P * 5 / S * 0.4, 3))[..., None]
    c = ramp(np.clip(P[..., 2] / S + 0.3 * fbm(P * 7, 3), 0, 1), [(0, (0.72, 0.52, 0.30)), (0.35, (0.66, 0.42, 0.20)), (1, (0.60, 0.35, 0.145))])
    c = mix(c, (0.20, 0.10, 0.045), (1 - smooth(0.30 * S, 0.34 * S, np.abs(P[..., 2] - 0.0) + 0.07 * S)) * smooth(0.33 * S, 0.45 * S, np.hypot(P[..., 0], P[..., 1])) * 0.8)
    return Part(P.reshape(-1, 3), grid_faces(*P.shape[:2])[:, ::-1], np.clip(c, 0, 1).reshape(-1, 3), 'mushroom', 'prop')


def whole_pickle(seed=1, L=0.62, R=0.17, res=1.0):
    """a whole pickled jalapeno lying on the table (axis along X)"""
    nv, nu = int(260 * res), int(220 * res)
    s = np.linspace(0, 1, nv)
    r = R * (np.clip(s / 0.10, 0, 1) ** 0.5) * (1 - 0.35 * s) * np.clip((1 - s) / 0.22, 0, 1) ** 0.55
    th = np.linspace(0, TAU, nu, endpoint=False)
    x = (s - 0.5) * L
    P = np.stack([np.repeat(x[:, None], nu, 1), r[:, None] * np.cos(th), r[:, None] * np.sin(th)], -1)
    P[..., 1] += (0.30 * (s - 0.5) ** 2 * L)[:, None]
    N = grid_normals(P)
    N = N * np.sign((N[..., 1] * np.cos(th) + N[..., 2] * np.sin(th)).mean() + 1e-9)
    P = P + N * (0.020 * fbm(P * 4 + seed, 3) + 0.006 * ridged(P * np.array([3, 14, 14]), 2))[..., None]
    P[..., 2] += R * 0.86
    c = ramp(np.clip(0.5 + fbm(P * 5 + seed, 3), 0, 1), [(0, (0.060, 0.062, 0.010)), (0.6, (0.125, 0.115, 0.016)), (1, (0.21, 0.17, 0.028))])
    return Part(P.reshape(-1, 3), grid_faces(nv, nu), c.reshape(-1, 3), 'pickle', 'prop')
