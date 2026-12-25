"""
Don of Burgers' menu as stacks of ingredients, bottom to top.

Read off their own 2019 menu posters (clients/don-of-burgers/assets/photos) wherever one exists.
The Django and Chota Don have no poster, so they follow the menu description: confirm them with the owner.
"""
import numpy as np
import food as F


class Stack:
    """adds layers bottom to top and remembers what the next one rests on"""

    def __init__(self, res=1.0):
        self.z, self.res, self.layers, self.sup = 0.0, res, [], None

    def add(self, name, parts, height=0.0, rest=None):
        parts = parts if isinstance(parts, list) else [parts]
        self.layers.append((name, parts))
        self.z += height
        if rest is not None:
            self.sup = F.Support(rest.v)
        return self

    def heel(self, seed=2):
        p = F.heel(seed, res=self.res)
        return self.add('heel', p, 0.33, p)

    def crown(self, seed=1, tilt=(0.0, 0.0), sink=0.06, spin=0.0, **k):
        p = F.crown(seed, res=self.res, **k).moved(rz=spin).moved(rx=tilt[0], ry=tilt[1], z=self.z - sink)
        return self.add('crown', p, 0.6)

    def beef(self, seed, sink=0.02, **k):
        p = F.beef(seed, res=self.res, **k).moved(z=self.z - sink)
        return self.add('beef', p, k.get('H', 0.27) - sink, p)

    def chicken(self, seed, sink=0.05, turn=0.0, **k):
        p = F.chicken(seed, res=self.res, **k).moved(rz=turn, z=self.z - sink)
        return self.add('chicken', p, k.get('H', 0.42) - sink, p)

    def cheese(self, seed=1, turn=0.3, half=1.0):
        return self.add('cheese', F.cheese(self.sup, seed, half, turn, res=self.res), 0.03)

    def sauce(self, kind, seed=1, height=0.02, **k):
        return self.add('sauce', F.sauce(self.sup, kind, seed, res=self.res, **k), height)

    def lettuce(self, seed=1, height=0.09, **k):
        p = F.lettuce(self.z + height * 0.45, seed, res=self.res, **k)
        # leaves lie on what's under them instead of sinking into it
        r, th = np.hypot(p.v[:, 0], p.v[:, 1]), np.arctan2(p.v[:, 1], p.v[:, 0])
        q = np.minimum(1, self.sup.outline(th) * 0.93 / np.maximum(r, 1e-6))
        floor = self.sup.top(p.v[:, 0] * q, p.v[:, 1] * q) + 0.012 - 6 * np.maximum(r - self.sup.outline(th) - 0.01, 0)
        p.v[:, 2] = np.maximum(p.v[:, 2], floor)
        return self.add('lettuce', p, height)

    def tomato(self, seed=1, n=3, spread=0.47, R=0.60, a0=0.0):
        ps = []
        for i in range(n):
            a = a0 + F.TAU * i / n
            ps.append(F.tomato(seed + i, R, res=self.res).moved(x=spread * np.cos(a), y=spread * np.sin(a), z=self.z + 0.022 * i, rx=0.05 * np.sin(a * 2 + i), ry=0.04))
        return self.add('tomato', ps, 0.11)

    def jalapenos(self, seed=1, n=34, height=0.12, spread=1.0, z=None):
        rng = np.random.default_rng(seed)
        ps = []
        for i in range(n):
            r, a = spread * np.sqrt(rng.uniform(0.2, 1)), F.TAU * i * 0.618 + rng.uniform(-0.3, 0.3)
            ps.append(F.jalapeno(seed * 50 + i, rng.uniform(0.15, 0.215), 0.065, res=self.res).moved(rx=rng.normal(0, 0.33), ry=rng.normal(0, 0.33)).moved(
                x=r * np.cos(a), y=r * np.sin(a), z=self.z + rng.uniform(0, height)))
        return self.add('jalapenos', ps, height)

    def rings(self, seed=8, layout=((0, 0, 0.74),), height=0.24, r=0.15):
        ps = [F.onion_ring(seed + i, R, r, res=self.res).moved(rx=0.05 * (i % 3 - 1), ry=0.06 * ((i + 1) % 2), x=x, y=y, z=self.z - 0.02 + 0.05 * i) for i, (x, y, R) in enumerate(layout)]
        return self.add('ring', ps, height, F.join(ps))

    def nachos(self, seed=1, n=11, height=0.17):
        rng = np.random.default_rng(seed)
        ps = []
        for i in range(n):
            a = F.TAU * i / n + rng.uniform(-0.2, 0.2)
            r = rng.uniform(0.55, 0.80)
            ps.append(F.nacho(seed * 30 + i, rng.uniform(0.40, 0.50), res=self.res).moved(rz=rng.uniform(0, 6), rx=np.clip(rng.normal(0, 0.16), -0.25, 0.25), ry=np.clip(rng.normal(0, 0.16), -0.25, 0.25)).moved(
                x=r * np.cos(a), y=r * np.sin(a), z=self.z + 0.02 + rng.uniform(0, height * 0.75)))
        lim = self.z + height - 0.01
        for q in ps:
            q.v[:, 2] = np.where(np.hypot(q.v[:, 0], q.v[:, 1]) < 1.12, lim - np.log1p(np.exp((lim - q.v[:, 2]) * 60)) / 60, q.v[:, 2]) + 0.0
        return self.add('nachos', ps, height)

    def mushrooms(self, seed=1, n=30, height=0.16):
        rng = np.random.default_rng(seed)
        ps = []
        for i in range(n):
            a, r = F.TAU * i * 0.618 + rng.uniform(-0.2, 0.2), 0.98 if i % 3 else rng.uniform(0.4, 0.75)
            r = r + rng.uniform(-0.10, 0.06)
            lean = rng.uniform(0.25, 0.75) if r > 0.8 else rng.normal(0, 0.15)
            ps.append(F.mushroom_slice(seed * 40 + i, rng.uniform(0.25, 0.33), 0.065, res=self.res).moved(rz=rng.uniform(0, 6)).moved(ry=lean).moved(rz=a).moved(
                x=r * np.cos(a), y=r * np.sin(a), z=self.z + 0.03 + rng.uniform(0, height)))
        return self.add('mushrooms', ps, height)


def godfather(res=1.0):
    # poster: heel, shredded iceberg + house sauce, tomato, beef, cheese, onion ring, leaf + mayo, beef, cheese, nachos, crown
    s = Stack(res).heel()
    s.sauce('house', 4, over=-0.02, drips=6, drop=0.30, thick=0.05).lettuce(3, 0.12, tone=-0.22, reach=0.17)
    s.tomato(2, a0=0.5).beef(3).cheese(1, 0.35)
    s.rings(8, ((0.0, 0.0, 0.80),), 0.22, 0.135)
    s.lettuce(11, 0.05, reach=0.22, droop=0.20, amp=0.10, n=5, arc=(2.6, 5.0)).beef(14).cheese(5, 1.05)
    s.nachos(4, 14, 0.13).crown(1, tilt=(-0.06, 0.05), sink=0.05)
    return s


def zingoo_double(res=1.0):
    # poster: heel, house sauce, lettuce, fillet, cheese, fillet, jalapenos, lettuce + mayo, crown
    s = Stack(res).heel(12).sauce('spicy', 7, over=0.0, drips=6, drop=0.36).lettuce(5, 0.12, tone=0.0)
    s.chicken(5).cheese(2, 0.5, half=1.03).chicken(25, turn=1.3)
    s.jalapenos(3, 30, 0.10).sauce('mayo', 9, over=-0.12, drips=4, drop=0.22, height=0.05)
    s.lettuce(17, 0.08, reach=0.12).crown(3, tilt=(0.03, -0.04), sink=0.03)
    return s


def django(res=1.0):
    s = Stack(res).heel(22).sauce('bbq', 5, over=0.0, drips=6, drop=0.34).lettuce(8, 0.11)
    s.chicken(35).cheese(3, 0.2, half=1.03).chicken(45, turn=2.2).cheese(7, 0.95, half=1.03)
    s.jalapenos(6, 26, 0.08).rings(18, ((0.0, 0.0, 0.78),), 0.23)
    s.sauce('bbq', 15, over=0.0, drips=7, drop=0.40, height=0.02).crown(5, tilt=(-0.03, 0.04), sink=0.05)
    return s


def smokey_brando(res=1.0):
    # poster: heel, lettuce, beef glazed in BBQ, cheese, tomato, onion rings, BBQ, crown tipped back
    s = Stack(res).heel(32).lettuce(9, 0.10, tone=-0.3, reach=0.12).beef(23)
    s.sauce('bbq', 21, over=0.01, drips=5, drop=0.26, thick=0.035).cheese(4, 0.75).tomato(6, a0=1.2)
    s.rings(28, ((0.22, 0.10, 0.62), (-0.26, -0.14, 0.58)), 0.27).sauce('bbq', 31, over=-0.12, drips=6, drop=0.30, thick=0.035)
    s.crown(7, tilt=(-0.07, 0.03), sink=0.05)
    return s


def montana(res=1.0):
    # poster: heel, ketchup, iceberg, beef, cheese, a pile of jalapenos, garlic mayo, crown
    s = Stack(res).heel(42).sauce('ketchup', 3, over=0.0, drips=4, drop=0.28, thick=0.04).lettuce(13, 0.11, tone=-0.35, reach=0.16)
    s.beef(33).cheese(6, 0.15).jalapenos(9, 46, 0.17)
    s.sauce('garlic', 11, over=-0.06, drips=6, drop=0.36, height=0.05, spots=True).crown(9, tilt=(-0.06, -0.02), sink=0.04)
    return s


def carlo(res=1.0):
    # their mushroom poster: heel, sauce, leaf, beef, cheese, mushrooms in gravy, crown
    s = Stack(res).heel(52).sauce('garlic', 13, over=0.0, drips=6, drop=0.34).lettuce(15, 0.10, tone=0.0)
    s.beef(43).cheese(8, 0.6).sauce('mushroom', 41, over=-0.04, drips=5, drop=0.24, thick=0.045, height=0.02)
    s.mushrooms(3, 34, 0.17).crown(11, tilt=(-0.05, 0.03), sink=0.03)
    return s


def juicy_joe(res=1.0):
    # poster: heel, iceberg, beef, cheese, tomato, crispy fried topper, mayo running everywhere, crown
    s = Stack(res).heel(62).lettuce(19, 0.10, tone=-0.35, reach=0.14).beef(53).cheese(9, 0.45).tomato(9, a0=0.2)
    s.chicken(55, R=0.72, H=0.26).sauce('garlic', 17, over=0.10, drips=8, drop=0.42, thick=0.065, height=0.03)
    s.crown(13, tilt=(-0.07, 0.0), sink=0.05)
    return s


def zingoo(res=1.0):
    # poster: heel, sauce, lettuce, one big fillet dripping spicy mayo, cheese, crown
    s = Stack(res).heel(72).sauce('ketchup', 23, over=-0.04, drips=3, drop=0.2, thick=0.035).lettuce(21, 0.13, tone=0.18, reach=0.16)
    s.chicken(65, R=1.14).sauce('spicy', 27, over=0.0, drips=9, drop=0.42, thick=0.05).cheese(10, 0.9, half=0.97)
    s.crown(15, tilt=(-0.05, 0.03), sink=0.04)
    return s


def chota(res=1.0):
    s = Stack(res).heel(82).sauce('house', 33, over=0.0, drips=5, drop=0.3).beef(63).cheese(12, 0.4)
    s.sauce('house', 35, over=-0.10, drips=4, drop=0.22, thick=0.035).crown(17, sink=0.06)
    return s


BURGERS = {
    'the-godfather': godfather, 'don-of-zingoo': zingoo_double, 'the-django': django, 'smokey-brando': smokey_brando,
    'don-montana': montana, 'don-carlo': carlo, 'juicy-joe': juicy_joe, 'premium-zingoo': zingoo, 'chota-don': chota,
}
