"""
Renders the coded burger films with Blender's Cycles ray tracer (free, `pip install bpy scipy`).

  python film.py still <burger> out.png  [--w 1200 --h 900 --spp 64]   the menu photo
  python film.py card  <burger> outdir   one sweep, played back and forth on the menu card
  python film.py hero  the-godfather outdir --w 800 --h 1000           the hero loop
  python film.py build the-godfather outdir --w 900 --h 1000 --frames 90   the scroll film (transparent)

`render-all.sh` runs everything and encodes it for the site.
"""
import argparse
import math
import os
import sys
import time

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import food as F
import recipes

TAU = math.tau


# ---------------------------------------------------------------- materials (colour comes from the mesh)
def material(name, rough=0.5, sss=0.0, radius=(1, 0.4, 0.2), scale=0.05, coat=0.0, coat_rough=0.15, spec=0.5, bumps=(), trans=0.0, rough_noise=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    a = nt.nodes.new('ShaderNodeAttribute')
    a.attribute_name = 'col'
    nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    b.inputs['Subsurface Weight'].default_value = sss
    b.inputs['Subsurface Radius'].default_value = radius
    b.inputs['Subsurface Scale'].default_value = scale
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = coat_rough
    b.inputs['Specular IOR Level'].default_value = spec
    co = nt.nodes.new('ShaderNodeTexCoord').outputs['Object']
    if rough_noise:
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = 7
        n.inputs['Detail'].default_value = 5
        nt.links.new(co, n.inputs['Vector'])
        r = nt.nodes.new('ShaderNodeMapRange')
        r.inputs['From Min'].default_value, r.inputs['From Max'].default_value = 0.35, 0.65
        r.inputs['To Min'].default_value, r.inputs['To Max'].default_value = max(0.05, rough - rough_noise), rough + rough_noise
        nt.links.new(n.outputs['Fac'] if 'Fac' in n.outputs else n.outputs[0], r.inputs['Value'])
        nt.links.new(r.outputs['Result'], b.inputs['Roughness'])
    prev = None
    for sc, dist in bumps:
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = sc
        n.inputs['Detail'].default_value = 4
        nt.links.new(co, n.inputs['Vector'])
        k = nt.nodes.new('ShaderNodeBump')
        k.inputs['Strength'].default_value = 1
        k.inputs['Distance'].default_value = dist
        nt.links.new(n.outputs[0], k.inputs['Height'])
        if prev:
            nt.links.new(prev.outputs['Normal'], k.inputs['Normal'])
        prev = k
    if prev:
        nt.links.new(prev.outputs['Normal'], b.inputs['Normal'])
    if trans:
        t = nt.nodes.new('ShaderNodeBsdfTranslucent')
        nt.links.new(a.outputs['Color'], t.inputs['Color'])
        mx = nt.nodes.new('ShaderNodeMixShader')
        mx.inputs[0].default_value = trans
        nt.links.new(b.outputs[0], mx.inputs[1])
        nt.links.new(t.outputs[0], mx.inputs[2])
        nt.links.new(mx.outputs[0], nt.nodes['Material Output'].inputs['Surface'])
    return m


def materials():
    return {
        'bun': material('bun', 0.46, 0.07, (1, 0.4, 0.12), 0.03, coat=0.20, coat_rough=0.30, bumps=((24, 0.006), (70, 0.005), (210, 0.0022)), rough_noise=0.12),
        'beef': material('beef', 0.42, 0.06, (1, 0.25, 0.1), 0.03, coat=0.38, coat_rough=0.22, bumps=((60, 0.008), (190, 0.003)), rough_noise=0.18),
        'fried': material('fried', 0.46, 0.14, (1, 0.45, 0.12), 0.035, coat=0.18, coat_rough=0.25, bumps=((90, 0.006), (260, 0.002)), rough_noise=0.14),
        'cheese': material('cheese', 0.30, 0.45, (1, 0.55, 0.10), 0.07, coat=0.30, coat_rough=0.18, bumps=((14, 0.004),), rough_noise=0.06),
        'sauce_light': material('sauce_light', 0.20, 0.40, (1, 0.75, 0.45), 0.06, coat=0.5, coat_rough=0.08, bumps=((9, 0.006),)),
        'sauce_dark': material('sauce_dark', 0.14, 0.12, (1, 0.2, 0.08), 0.04, coat=0.8, coat_rough=0.05, bumps=((9, 0.006),)),
        'leaf': material('leaf', 0.34, 0.12, (0.5, 1, 0.2), 0.03, coat=0.22, coat_rough=0.2, bumps=((38, 0.004),), trans=0.34),
        'tomato': material('tomato', 0.16, 0.35, (1, 0.18, 0.08), 0.07, coat=0.6, coat_rough=0.06, bumps=((40, 0.004),)),
        'pickle': material('pickle', 0.20, 0.25, (0.8, 1, 0.2), 0.04, coat=0.55, coat_rough=0.08, bumps=((45, 0.003),)),
        'chip': material('chip', 0.55, 0.12, (1, 0.4, 0.1), 0.02, bumps=((120, 0.004),)),
        'mushroom': material('mushroom', 0.36, 0.30, (1, 0.7, 0.4), 0.05, coat=0.22, coat_rough=0.2, bumps=((60, 0.003),)),
    }


def to_object(p, mats, parent=None):
    me = bpy.data.meshes.new(p.name)
    n, k = len(p.v), len(p.f)
    me.vertices.add(n)
    me.vertices.foreach_set('co', p.v.ravel())
    me.loops.add(k * 4)
    me.loops.foreach_set('vertex_index', p.f.ravel())
    me.polygons.add(k)
    me.polygons.foreach_set('loop_start', np.arange(0, k * 4, 4, dtype=np.int32))
    at = me.attributes.new('col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.concatenate([np.clip(p.c, 0, 1), np.ones((n, 1), np.float32)], 1).astype(np.float32).ravel())
    me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth', np.ones(k, bool))
    me.materials.append(mats[p.mat])
    o = bpy.data.objects.new(p.name, me)
    bpy.context.scene.collection.objects.link(o)
    if parent:
        o.parent = parent
    return o


def empty(name):
    o = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(o)
    return o


def build(burger, mats, res=1.0):
    """burger root (spins) -> one empty per layer (so layers can fly apart) -> meshes"""
    st = recipes.BURGERS[burger](res)
    root = empty('burger')
    layers = []
    for name, parts in st.layers:
        e = empty(name)
        e.parent = root
        bymat = {}
        for p in parts:
            bymat.setdefault(p.mat, []).append(p)
        for ps in bymat.values():
            to_object(F.join(ps), mats, e)
        layers.append(e)
    top = max(p.v[:, 2].max() for _, ps in st.layers for p in ps)
    return root, layers, float(top)


# ---------------------------------------------------------------- set, light, camera
def wood(dark):
    m = bpy.data.materials.new('wood')
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    N, Lk = nt.nodes.new, nt.links.new
    co = N('ShaderNodeTexCoord').outputs['Object']
    def noise(scale, detail, dist=0.0, vec=(1, 1, 1)):
        mp = N('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = vec
        Lk(co, mp.inputs['Vector'])
        n = N('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value, n.inputs['Detail'].default_value, n.inputs['Distortion'].default_value = scale, detail, dist
        Lk(mp.outputs[0], n.inputs['Vector'])
        return n.outputs[0]

    def math_(op, a, b):
        m_ = N('ShaderNodeMath')
        m_.operation = op
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                m_.inputs[i].default_value = v
            else:
                Lk(v, m_.inputs[i])
        return m_.outputs[0]

    band = noise(1.1, 3, 1.4, (0.35, 2.6, 1))
    rings = math_('PINGPONG', math_('MULTIPLY', band, 9.0), 1.0)
    fibre = noise(9.0, 8, 0.0, (0.9, 16.0, 1))
    grain = math_('ADD', math_('MULTIPLY', rings, 0.42), math_('MULTIPLY', fibre, 0.62))
    r = N('ShaderNodeValToRGB')
    a, c = ((0.010, 0.0046, 0.0022), (0.046, 0.021, 0.0095)) if dark else ((0.17, 0.075, 0.026), (0.47, 0.265, 0.115))
    r.color_ramp.elements[0].position, r.color_ramp.elements[1].position = 0.25, 0.80
    r.color_ramp.elements[0].color, r.color_ramp.elements[1].color = (*a, 1), (*c, 1)
    Lk(grain, r.inputs[0])
    Lk(r.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.42 if dark else 0.5
    k = N('ShaderNodeBump')
    k.inputs['Distance'].default_value = 0.008
    Lk(grain, k.inputs['Height'])
    Lk(k.outputs[0], b.inputs['Normal'])
    return m


def flat(name, col, rough=0.9):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value = rough
    return m


def plane(name, mat, size, loc, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_plane_add(size=size, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(mat)
    return o


def aim(o, target):
    d = [t - p for t, p in zip(target, o.location)]
    import mathutils
    o.rotation_euler = mathutils.Vector(d).to_track_quat('-Z', 'Y').to_euler()


def area(loc, target, size, power, col, size_y=None):
    l = bpy.data.lights.new('area', 'AREA')
    l.size, l.energy, l.color = size, power, col
    if size_y:
        l.shape, l.size_y = 'RECTANGLE', size_y
    o = bpy.data.objects.new('area', l)
    o.location = loc
    bpy.context.scene.collection.objects.link(o)
    aim(o, target)
    return o


def stage(dark, height):
    w = bpy.data.worlds.new('w')
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.9, 0.62, 0.42, 1)
    bg.inputs[1].default_value = 0.035 if dark else 0.10
    plane('table', wood(dark), 40, (0, 0, 0))
    plane('wall', flat('wall', (0.012, 0.0085, 0.006) if dark else (0.105, 0.062, 0.036)), 60, (0, 9, 0), (math.radians(90), 0, 0))
    mid = (0, 0, height * 0.5)
    if dark:
        area((-3.4, -2.6, 4.6), mid, 2.2, 330, (1.0, 0.80, 0.58))            # key: warm softbox, front left
        area((3.6, 2.6, 3.0), (0, 0, height * 0.6), 1.6, 300, (1.0, 0.70, 0.42))   # rim: back right, picks out the edges
        area((-3.6, 2.8, 2.2), (0, 0, height * 0.6), 1.2, 110, (1.0, 0.85, 0.7))
        area((2.6, -4.2, 1.3), mid, 2.4, 46, (1.0, 0.86, 0.72))              # low fill so the layers read
    else:
        area((-3.6, -2.8, 4.8), mid, 2.4, 420, (1.0, 0.82, 0.60))
        area((3.4, 2.8, 3.4), (0, 0, height * 0.6), 1.8, 250, (1.0, 0.74, 0.48))
        area((2.8, -4.4, 1.5), mid, 2.8, 95, (1.0, 0.86, 0.70))
        area((-2.0, 4.0, 5.5), (0.5, 9, 1.0), 2.5, 260, (1.0, 0.78, 0.52))    # wash on the back wall


def camera(lens, fstop):
    c = bpy.data.cameras.new('cam')
    c.lens, c.sensor_width, c.sensor_fit = lens, 36, 'AUTO'
    c.dof.use_dof, c.dof.aperture_fstop = True, fstop
    o = bpy.data.objects.new('cam', c)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.scene.camera = o
    return o


def look(cam, dist, elev, target, focus=None, side=0.0):
    e, s = math.radians(elev), math.radians(side)
    cam.location = (target[0] + dist * math.cos(e) * math.sin(s), target[1] - dist * math.cos(e) * math.cos(s), target[2] + dist * math.sin(e))
    aim(cam, target)
    cam.data.dof.focus_distance = focus if focus else dist - 0.95


def setup(w, h, spp, threads=0):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    c = s.cycles
    c.device, c.samples = 'CPU', spp
    c.use_adaptive_sampling, c.adaptive_threshold = True, 0.02
    c.use_denoising, c.denoiser = True, 'OPENIMAGEDENOISE'
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces = 6, 3, 2, 3
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect = 4
    s.render.use_persistent_data = True
    if threads:
        s.render.threads_mode, s.render.threads = 'FIXED', threads
    s.view_settings.view_transform = 'AgX'
    s.view_settings.exposure = 0.15
    try:
        s.view_settings.look = 'AgX - High Contrast'
    except TypeError:
        pass
    s.render.image_settings.file_format = 'PNG'


def shoot(path):
    t = time.time()
    bpy.context.scene.render.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)
    print(f'{os.path.basename(path)} {time.time() - t:.1f}s', flush=True)


PAGE = np.array([28, 24, 21], np.float32) / 255  # the site's background: the hero fades into it


def grade(src, dst, sat=1.06, bloom=0.10, vig=0.16, page=False, **save):
    from PIL import Image, ImageEnhance
    from scipy.ndimage import gaussian_filter
    im = ImageEnhance.Color(Image.open(src).convert('RGB')).enhance(sat)
    a = np.asarray(im, np.float32) / 255
    h, w = a.shape[:2]
    hot = np.clip(a - 0.72, 0, 1)
    a = a + bloom * 4 * np.stack([gaussian_filter(hot[..., k], w / 60) for k in range(3)], -1)
    y, x = np.mgrid[0:h, 0:w]
    r = np.hypot((x / w - 0.5) * 1.25, y / h - 0.5) / 0.75
    a = a * (1 - vig * np.clip(r, 0, 1.2) ** 2.4)[..., None]
    if page:
        a = np.clip(a, 0, 1)
        a = a + PAGE * (1 - a) ** 3
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(dst, **save)


def props(mats, res, keep=('l', 'r')):
    """the mushroom and pickled jalapenos from their posters"""
    if 'l' in keep:
        to_object(F.whole_mushroom(1, 0.36, res).moved(ry=-1.05, rz=0.55).moved(x=-1.62, y=0.38, z=0.31), mats)
        to_object(F.whole_pickle(1, res=res).moved(rz=0.35).moved(x=-1.50, y=-0.55), mats)
    if 'r' in keep:
        to_object(F.whole_pickle(4, 0.52, 0.15, res).moved(rz=2.5).moved(x=1.62, y=-0.25), mats)


# ---------------------------------------------------------------- shots
SWEEP = 30.0  # degrees a card burger turns, there and back


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def card_scene(a):
    """a menu card: their poster set (wood, brown wall, mushroom, pickled jalapenos)"""
    clear()
    setup(a.w, a.h, a.spp, a.threads)
    mats = materials()
    root, layers, top = build(a.burger, mats, a.res)
    stage(False, top)
    props(mats, a.res)
    cam = camera(70, 1.6)
    look(cam, max(top + 0.55, 2.35) * 3.05, 7, (0, 0, top * 0.5 - 0.02))
    return root


def hero_scene(a):
    """the hero: dark table that melts into the page, camera a little closer and lower"""
    clear()
    setup(a.w, a.h, a.spp, a.threads)
    mats = materials()
    root, layers, top = build('the-godfather', mats, a.res)
    stage(True, top)
    to_object(F.whole_mushroom(1, 0.36, a.res).moved(ry=-1.05, rz=0.55).moved(x=-1.35, y=0.85, z=0.31), mats)
    to_object(F.whole_pickle(1, res=a.res).moved(rz=0.5).moved(x=-1.12, y=-0.95), mats)
    cam = camera(85, 1.4)
    look(cam, 9.0, 6, (0.0, 0, top * 0.5 - 0.10))
    return root


# one entry per drop: how many recipe layers land together
DROPS = [1, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1]


def build_scene(a):
    """the scroll film: transparent background, layers land one by one while the burger turns"""
    clear()
    setup(a.w, a.h, a.spp, a.threads)
    bpy.context.scene.render.film_transparent = True
    bpy.context.scene.render.image_settings.color_mode = 'RGBA'
    mats = materials()
    root, layers, top = build('the-godfather', mats, a.res)
    stage(True, top)
    for n in ('table', 'wall'):
        bpy.data.objects.remove(bpy.data.objects[n])
    area((0, -3.0, -1.6), (0, 0, 0.6), 3.0, 26, (1.0, 0.78, 0.55))  # stands in for light bouncing off the table
    cam = camera(85, 5.6)
    look(cam, 8.8, 8, (0, 0, top * 0.5 + 0.12))
    groups, i = [], 0
    for n in DROPS:
        groups.append(layers[i:i + n])
        i += n
    assert i == len(layers), (i, len(layers))
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update()
    for g in groups:
        zs = [(o.matrix_world @ v.co).z for e in g for o in e.children for v in list(o.data.vertices)[::997]]
        import mathutils
        y = world_to_camera_view(bpy.context.scene, cam, mathutils.Vector((0, -1.0, sum(zs) / len(zs)))).y
        print('layer', g[-1].name, 'y=%.3f' % (1 - y), flush=True)

    def pose(f, total):
        p = f / (total - 1)
        root.rotation_euler[2] = math.radians(-60 + 130 * p)
        for k, g in enumerate(groups):
            t = 1.0 if k == 0 else (p - 0.03 - (k - 1) * 0.085) / 0.085  # each drop owns its slice of the scroll
            fall = 1.0 - min(max(t / 0.7, 0), 1) ** 2
            bounce = 0.035 * math.sin(math.pi * min(max((t - 0.7) / 0.3, 0), 1))
            for e in g:
                e.location.z = 2.9 * fall + bounce
                for o in e.children:
                    o.hide_render = t <= 0
    return pose


# the 3D showcase: layers that lift off together, top to bottom (counts of recipe layers)
SLABS = [1, 3, 2, 2, 4]


def relief(a):
    """colour cut-out, exact depth and layer cuts for "Take the Boss apart" (no estimating: the model knows them)"""
    import json
    from PIL import Image
    from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_filter1d
    clear()
    setup(a.w, a.h, a.spp, a.threads)
    sc = bpy.context.scene
    sc.render.film_transparent = True
    sc.render.image_settings.color_mode = 'RGBA'
    root, layers, top = build(a.burger, materials(), a.res)
    stage(True, top)
    for n in ('table', 'wall'):
        bpy.data.objects.remove(bpy.data.objects[n])
    area((0, -3.0, -1.6), (0, 0, 0.6), 3.0, 26, (1.0, 0.78, 0.55))
    cam = camera(85, 22)
    look(cam, 8.2, 3, (0, 0, top * 0.5))
    root.rotation_euler[2] = math.radians(-15)
    tmp = a.out + '-tmp.png'
    if not os.path.exists(tmp):
        shoot(tmp)

    # second pass: depth towards the camera in red, slab number in green
    order, k = layers[::-1], 0
    for i, n in enumerate(SLABS):
        m = bpy.data.materials.new(f'slab{i}')
        m.use_nodes = True
        nt = m.node_tree
        g = nt.nodes.new('ShaderNodeNewGeometry')
        sp = nt.nodes.new('ShaderNodeSeparateXYZ')
        cb = nt.nodes.new('ShaderNodeCombineColor')
        mr = nt.nodes.new('ShaderNodeMapRange')
        mr.inputs['From Min'].default_value, mr.inputs['From Max'].default_value = 2.0, -2.0
        em = nt.nodes.new('ShaderNodeEmission')
        nt.links.new(g.outputs['Position'], sp.inputs[0])
        nt.links.new(sp.outputs['Y'], mr.inputs['Value'])
        nt.links.new(mr.outputs['Result'], cb.inputs[0])
        cb.inputs[1].default_value = (i + 1) / 10
        nt.links.new(cb.outputs[0], em.inputs['Color'])
        nt.links.new(em.outputs[0], nt.nodes['Material Output'].inputs['Surface'])
        for e in order[k:k + n]:
            for o in e.children:
                o.data.materials[0] = m
        k += n
    assert k == len(layers)
    cam.data.dof.use_dof = False
    c = sc.cycles
    c.samples, c.use_denoising, c.use_adaptive_sampling, c.filter_width = 1, False, False, 0.01
    sc.view_settings.view_transform, sc.view_settings.exposure = 'Raw', 0
    sc.view_settings.look = 'None'
    sc.render.image_settings.file_format, sc.render.image_settings.color_depth = 'OPEN_EXR', '32'
    exr = a.out + '-tmp.exr'
    shoot(exr)
    im = bpy.data.images.load(os.path.abspath(exr))
    im.colorspace_settings.name = 'Non-Color'
    px = np.empty(a.w * a.h * 4, np.float32)
    im.pixels.foreach_get(px)
    px = px.reshape(a.h, a.w, 4)[::-1]
    col = np.asarray(Image.open(tmp).convert('RGBA'))
    ys, xs = np.where(col[..., 3] > 20)
    pad = 12
    box = (max(xs.min() - pad, 0), max(ys.min() - pad, 0), min(xs.max() + pad, a.w), min(ys.max() + pad, a.h))
    col, px = col[box[1]:box[3], box[0]:box[2]], px[box[1]:box[3], box[0]:box[2]]
    h, w = col.shape[:2]

    # colour bled past the outline, so no fringe shows at the seams
    solid = distance_transform_edt(col[..., 3] > 200) > 2
    near = distance_transform_edt(~solid, return_distances=False, return_indices=True)
    Image.fromarray(np.dstack([col[..., :3][tuple(near)], col[..., 3]])).save(a.out + '-color.webp', quality=88, method=6)

    # depth, as a fraction of the width (the frame is ~ world units / camera scale at the middle)
    W = 512
    H = round(h * W / w)
    hit = px[..., 3] > 0.5
    y = np.where(hit, (px[..., 0] - 0.5) * 4, 0)
    ppu = w / (np.percentile(np.abs(y[hit]), 99.5) * 2)  # pixels per unit: the burger is as deep as it is wide
    dn = lambda v: np.asarray(Image.fromarray(v.astype(np.float32)).resize((W, H), Image.BOX))
    m = dn(hit.astype(np.float32)) > 0.5
    z = np.where(m, dn(np.clip(y, 0, None)) * ppu / w, 0)
    z = z * np.sqrt(np.clip(distance_transform_edt(m) / (W * 0.012), 0, 1))
    z = gaussian_filter(z, 1.0) * m * 0.92
    q = np.round(z / z.max() * 65535).astype(np.uint16)
    Image.fromarray(np.dstack([(q >> 8).astype(np.uint8), (q & 255).astype(np.uint8), np.zeros((H, W), np.uint8)])).save(a.out + '-depth.png', optimize=True)

    # cuts: per column, the height that best separates the slabs above from those below
    slab = np.where(hit, np.round(px[..., 1] * 10), 0).astype(int)
    cuts = []
    for i in range(1, len(SLABS)):
        up, down = (slab > 0) & (slab <= i), slab > i
        err = np.cumsum(np.vstack([np.zeros((1, w)), down]), 0) + (up.sum(0)[None] - np.cumsum(np.vstack([np.zeros((1, w)), up]), 0))
        cut = err.argmin(0).astype(float)
        good = (up.sum(0) > 0) & (down.sum(0) > 0)
        cut = gaussian_filter1d(np.interp(np.arange(w), np.where(good)[0], cut[good]), w * 0.012)
        xs_ = np.linspace(0, w - 1, 42)
        cuts.append([[round(x / (w - 1), 4), round(float(np.interp(x, np.arange(w), cut)) / h, 4)] for x in xs_])
    json.dump({'aspect': round(H / W, 5), 'zmax': round(float(z.max()), 5), 'cuts': cuts}, open(a.out + '.json', 'w'), indent=1)
    print('relief', w, h, 'zmax', round(float(z.max()), 3), [c[21][1] for c in cuts], flush=True)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('what', choices=['still', 'card', 'hero', 'build', 'relief'])
    ap.add_argument('burger')
    ap.add_argument('out')
    ap.add_argument('--w', type=int, default=640)
    ap.add_argument('--h', type=int, default=480)
    ap.add_argument('--spp', type=int, default=32)
    ap.add_argument('--res', type=float, default=1.0)
    ap.add_argument('--threads', type=int, default=0)
    ap.add_argument('--turn', type=float, default=-SWEEP / 2)
    ap.add_argument('--sweep', type=float, default=SWEEP)
    ap.add_argument('--frames', type=int, default=24)
    ap.add_argument('--only', default='', help='comma list of frame numbers, for tests')
    a = ap.parse_args()
    if a.what == 'still':
        card_scene(a).rotation_euler[2] = math.radians(a.turn)
        shoot(a.out)
        grade(a.out, a.out)
        sys.exit()
    if a.what == 'relief':
        relief(a)
        sys.exit()
    os.makedirs(a.out, exist_ok=True)
    scene = {'card': card_scene, 'hero': hero_scene, 'build': build_scene}[a.what](a)
    for f in [int(x) for x in a.only.split(',')] if a.only else range(a.frames):
        path = os.path.join(a.out, f'{f:04d}.png')
        if os.path.exists(path):
            continue  # an interrupted render picks up where it stopped
        if a.what == 'build':
            scene(f, a.frames)
        else:
            scene.rotation_euler[2] = math.radians(-a.sweep / 2 + a.sweep * f / (a.frames - 1))
        shoot(path + '.tmp.png')
        if a.what == 'build':
            os.replace(path + '.tmp.png', path)
        else:
            grade(path + '.tmp.png', path, page=a.what == 'hero')
            os.remove(path + '.tmp.png')
