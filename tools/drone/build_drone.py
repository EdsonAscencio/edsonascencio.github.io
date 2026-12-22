import math
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

OUT, DRAFT = sys.argv[1], "draft" in sys.argv
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# 1. MATERIALS -----------------------------------------------------------------
NAMES = ["shell", "lid", "dark", "rubber", "gloss", "glass", "coat", "alloy", "copper",
         "seam", "blade", "tip", "led_front", "led_rear", "led_dot", "ink"]
MATS = {n: bpy.data.materials.new(n) for n in NAMES}


# 2. GEOMETRY HELPERS ----------------------------------------------------------
def P(x, y, z):
    return Vector((x, -z, y))


def new_obj(name, bm, mat, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(MATS[mat])
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    for p in me.polygons:
        p.use_smooth = smooth
    return ob


def catmull(pts, f):
    n = len(pts) - 1
    s = min(max(f, 0), 1) * n
    i = min(int(s), n - 1)
    t = s - i
    p1, p2 = pts[i], pts[i + 1]
    p0 = pts[i - 1] if i else [2 * a - b for a, b in zip(p1, p2)]
    p3 = pts[i + 2] if i + 2 <= n else [2 * b - a for a, b in zip(p1, p2)]
    return [0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t
                   + (3 * b - a - 3 * c + d) * t ** 3) for a, b, c, d in zip(p0, p1, p2, p3)]


def loft(name, rows, mat, rings=60, seg=64, grow=0.0):
    bm = bmesh.new()
    up = Vector((0, 1, 0))
    loops = []
    for i in range(rings + 1):
        f = i / rings
        x, y, z, w, h, n = catmull(rows, f)
        a, b = catmull(rows, f - 0.002), catmull(rows, f + 0.002)
        t = (Vector(b[:3]) - Vector(a[:3])).normalized()
        s = up.cross(t).normalized()
        u = t.cross(s).normalized()
        w, h, e = max(0.001, w) + grow, max(0.001, h) + grow, 2 / max(2, n)
        ring = []
        for k in range(seg):
            q = k / seg * math.tau
            c, d = math.cos(q), math.sin(q)
            px = w * math.copysign(abs(c) ** e, c)
            py = h * math.copysign(abs(d) ** e, d)
            v = Vector((x, y, z)) + s * px + u * py
            ring.append(bm.verts.new(P(*v)))
        loops.append(ring)
    for i in range(rings):
        for k in range(seg):
            k2 = (k + 1) % seg
            bm.faces.new((loops[i][k], loops[i][k2], loops[i + 1][k2], loops[i + 1][k]))
    bm.faces.new(loops[0][::-1])
    bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return new_obj(name, bm, mat)


def apply_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    ob.data = me
    return ob


def box(name, size, loc, mat, bevel=0.01, seg=4, rot=(0, 0, 0), smooth=True):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(size[0], size[2], size[1]), verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, profile=0.5,
                        affect="EDGES", clamp_overlap=True)
    ob = new_obj(name, bm, mat, smooth)
    ob.rotation_euler = (rot[0], -rot[2], rot[1])
    ob.location = P(*loc)
    return bake_transform(ob)


def bake_transform(ob):
    bpy.context.view_layer.update()
    ob.data.transform(ob.matrix_world)
    ob.matrix_world = Matrix.Identity(4)
    return ob


def lathe(name, profile, loc, mat, seg=72, axis="y", spin=0.0):
    bm = bmesh.new()
    rings = []
    for r, y in profile:
        if r < 1e-5:
            rings.append([bm.verts.new((0, 0, y))])
        else:
            rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), y))
                          for a in [k / seg * math.tau + spin for k in range(seg)]])
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            k2 = (k + 1) % seg
            quad = [a[k % len(a)], a[k2 % len(a)], b[k2 % len(b)], b[k % len(b)]]
            uniq = list(dict.fromkeys(quad))
            if len(uniq) > 2:
                bm.faces.new(uniq)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = new_obj(name, bm, mat)
    if axis == "z":
        ob.rotation_euler = (math.pi / 2, 0, 0)
    if axis == "x":
        ob.rotation_euler = (0, math.pi / 2, 0)
    ob.location = P(*loc)
    return bake_transform(ob)


def disc(name, r, depth, loc, mat, bevel=0.004, axis="y", seg=56):
    b = min(bevel, depth / 2.2, r / 2.2)
    arc = [(r - b + b * math.sin(a), depth / 2 - b + b * math.cos(a))
           for a in [i / 3 * math.pi / 2 for i in range(4)]]
    prof = [(0, depth / 2)] + arc + [(a, -b2) for a, b2 in arc[::-1]] + [(0, -depth / 2)]
    return lathe(name, prof, loc, mat, seg, axis)


def cut(ob, cutter, mode="DIFFERENCE", keep=False):
    m = ob.modifiers.new("b", "BOOLEAN")
    m.object, m.operation, m.solver = cutter, mode, "EXACT"
    apply_mods(ob)
    if not keep:
        bpy.data.objects.remove(cutter)
    return ob


def smooth_from(ob, clean, mats):
    clean.data.calc_loop_triangles()
    verts = [v.co.copy() for v in clean.data.vertices]
    norms = [v.normal.copy() for v in clean.data.vertices]
    tris = [tuple(t.vertices) for t in clean.data.loop_triangles]
    tree = BVHTree.FromPolygons(verts, tris)
    me = ob.data
    keep = {i for i, m in enumerate(me.materials) if m and m.name in mats}
    out = [None] * len(me.loops)
    for p in me.polygons:
        for li in p.loop_indices:
            n = p.normal
            if p.material_index in keep:
                co = me.vertices[me.loops[li].vertex_index].co
                hit, _, idx, dist = tree.find_nearest(co)
                if idx is not None and dist < 0.004:
                    a, b, c = tris[idx]
                    s = barycentric_transform(hit, verts[a], verts[b], verts[c],
                                              norms[a], norms[b], norms[c]).normalized()
                    n = s if s.dot(p.normal) > 0.3 else p.normal
            out[li] = tuple(n)
    me.normals_split_custom_set(out)


def crisp(ob, angle=38):
    ob.data.set_sharp_from_angle(angle=math.radians(angle))
    return ob


def ring_band(rows, mat, slab, depth=0.013, rings=117, seg=100):
    outer = loft("o", rows, mat, rings, seg, 0.03)
    inner = loft("i", rows, mat, rings, seg, -depth)
    cut(outer, inner)
    return cut(slab, outer, "INTERSECT")


# 3. FUSELAGE ------------------------------------------------------------------
hull_rows = [
    (0, 0.0, -1.14, 0.05, 0.04, 2.4), (0, 0.0, -1.11, 0.24, 0.17, 2.8),
    (0, 0.0, -1.0, 0.35, 0.25, 3.2), (0, 0.0, -0.6, 0.41, 0.3, 3.5),
    (0, 0.0, -0.1, 0.43, 0.31, 3.5), (0, 0.02, 0.4, 0.41, 0.29, 3.4),
    (0, 0.07, 0.78, 0.365, 0.23, 3.3), (0, 0.105, 1.02, 0.32, 0.17, 3.2),
    (0, 0.115, 1.13, 0.25, 0.11, 2.8), (0, 0.115, 1.165, 0.06, 0.03, 2.4),
]
cap_rows = [
    (0, 0.2, -1.08, 0.1, 0.05, 2.6), (0, 0.21, -1.045, 0.235, 0.14, 3),
    (0, 0.22, -0.85, 0.29, 0.175, 3.8), (0, 0.225, -0.3, 0.31, 0.18, 4),
    (0, 0.225, 0.2, 0.3, 0.168, 3.8), (0, 0.22, 0.36, 0.25, 0.135, 3.2),
    (0, 0.2, 0.415, 0.1, 0.05, 2.6),
]
hull = loft("hull", hull_rows, "shell", 130, 112)
hull_clean = loft("hull_clean", hull_rows, "shell", 130, 112)
cut(hull, loft("pocket", cap_rows, "seam", 90, 80, 0.011))
cut(hull, ring_band(hull_rows, "seam", box("s", (1.4, 0.0075, 2.6), (0, 0.045, 0), "seam", 0)))
cut(hull, ring_band(hull_rows, "seam", box("s", (1.4, 1.0, 0.0075), (0, 0, 0.5), "seam", 0)))
cut(hull, ring_band(hull_rows, "seam", box("s", (0.42, 0.6, 0.007), (0, 0.4, 0.86), "seam", 0)))
cut(hull, box("bay", (0.58, 0.42, 0.62), (0, -0.22, 1.06), "dark", 0.07, 5))
for s in (-1, 1):
    for i in range(7):
        cut(hull, box("slot", (0.09, 0.15, 0.021), (s * 0.43, -0.075, -0.93 + i * 0.043),
                      "seam", 0.009, 3, (0.42, 0, 0)))
    for i in range(5):
        cut(hull, box("slot", (0.08, 0.018, 0.17), (s * 0.43, 0.095 + i * 0.03, 0.2 - i * 0.012),
                      "seam", 0.007, 3))
    cut(hull, disc("eyecut", 0.066, 0.12, (s * 0.2, 0.135, 1.115), "gloss", 0.01, "z"))
    cut(hull, disc("topcut", 0.043, 0.09, (s * 0.12, 0.29, 0.69), "gloss", 0.008))
for i in range(4):
    cut(hull, box("grille", (0.16, 0.008, 0.06), (0, 0.092 + i * 0.0175, 1.16), "seam", 0.0035, 3))
smooth_from(hull, hull_clean, {"shell"})
bpy.data.objects.remove(hull_clean)

cap = loft("cap", cap_rows, "lid", 100, 96)
cap_clean = loft("cap_clean", cap_rows, "lid", 100, 96)
cut(cap, disc("pw", 0.07, 0.06, (0, 0.405, -0.5), "seam", 0.006))
for i in range(4):
    cut(cap, disc("d", 0.0125, 0.05, (-0.0675 + i * 0.045, 0.405, -0.36), "seam", 0.003, "y", 24))
for s in (-1, 1):
    cut(cap, box("latch", (0.05, 0.085, 0.3), (s * 0.312, 0.3, -0.62), "seam", 0.018, 4))
cut(cap, ring_band(cap_rows, "seam", box("s", (0.9, 0.9, 0.0065), (0, 0.4, 0.13), "seam", 0), 0.009, 90, 80))
smooth_from(cap, cap_clean, {"lid"})
bpy.data.objects.remove(cap_clean)

body = [hull, cap]
body.append(disc("power", 0.06, 0.03, (0, 0.398, -0.5), "lid", 0.007))
body.append(lathe("powering", [(0.043, 0.0), (0.043, 0.0035), (0.0475, 0.0035), (0.0475, 0.0)], (0, 0.4128, -0.5), "led_dot", 64))
for i in range(4):
    body.append(disc("dot", 0.0095, 0.012, (-0.0675 + i * 0.045, 0.397, -0.36), "led_dot", 0.003, "y", 20))
for s in (-1, 1):
    body.append(box("latchkey", (0.034, 0.066, 0.28), (s * 0.302, 0.3, -0.62), "dark", 0.014, 4))
    for i in range(9):
        body.append(box("rib", (0.012, 0.052, 0.011), (s * 0.3195, 0.3, -0.72 + i * 0.025), "dark", 0.004, 2))
    body.append(lathe("eyebez", [(0.0655, -0.03), (0.0655, 0.026), (0.058, 0.03), (0.05, 0.018), (0.047, -0.02), (0, -0.022)],
                      (s * 0.2, 0.135, 1.102), "gloss", 56, "z"))
    body.append(lathe("eyelens", [(0.046, -0.004), (0.041, 0.011), (0.03, 0.021), (0.015, 0.027), (0, 0.0285)],
                      (s * 0.2, 0.135, 1.095), "glass", 48, "z"))
    body.append(lathe("topbez", [(0.0425, -0.02), (0.0425, 0.012), (0.037, 0.014), (0.032, 0.004), (0, 0.002)],
                      (s * 0.12, 0.288, 0.69), "gloss", 40))
    body.append(lathe("toplens", [(0.031, 0), (0.024, 0.01), (0.012, 0.0145), (0, 0.0155)],
                      (s * 0.12, 0.291, 0.69), "glass", 36))
body.append(disc("tail", 0.022, 0.03, (0, 0.05, -1.135), "led_rear", 0.006, "z", 28))

# 4. ARMS, LEGS AND MOTOR PODS ---------------------------------------------------
arms = [
    dict(at=(1.25, 0.14, 1.2), hinge=(0.43, 0.03, 0.62), leg=True, path=[
        (0.33, 0.02, 0.55, 0.085, 0.1, 3.2), (0.5, 0.04, 0.655, 0.105, 0.088, 3.4),
        (0.68, 0.063, 0.77, 0.088, 0.074, 3.4), (0.98, 0.1, 0.985, 0.074, 0.06, 3.2),
        (1.25, 0.128, 1.2, 0.086, 0.056, 3)]),
    dict(at=(1.22, 0.0, -1.2), hinge=(0.42, -0.125, -0.6), leg=False, path=[
        (0.31, -0.13, -0.52, 0.085, 0.1, 3.2), (0.5, -0.115, -0.655, 0.105, 0.088, 3.4),
        (0.68, -0.09, -0.79, 0.088, 0.074, 3.4), (0.98, -0.045, -1.01, 0.074, 0.06, 3.2),
        (1.22, -0.012, -1.2, 0.086, 0.056, 3)]),
]
for s in (-1, 1):
    for a in arms:
        rows = [(x * s, y, z, w, h, n) for x, y, z, w, h, n in a["path"]]
        arm = loft("arm", rows, "shell", 64, 56)
        clean = loft("armc", rows, "shell", 64, 56)
        for f in (0.36, 0.79):
            x, y, z = catmull(rows, f)[:3]
            q = catmull(rows, f + 0.01)
            yaw = math.atan2(q[0] - x, q[2] - z)
            cut(arm, ring_band(rows, "seam", box("s", (0.4, 0.4, 0.0065), (x, y, z), "seam", 0, 1, (0, yaw, 0)), 0.009, 64, 56))
        x, y, z = catmull(rows, 0.58)[:3]
        q = catmull(rows, 0.59)
        yaw = math.atan2(q[0] - x, q[2] - z)
        cut(arm, box("inlay", (0.05, 0.05, 0.3), (x, y + 0.083, z), "dark", 0.016, 4, (-0.075, yaw, 0)))
        smooth_from(arm, clean, {"shell"})
        bpy.data.objects.remove(clean)
        hx, hy, hz = a["hinge"][0] * s, a["hinge"][1], a["hinge"][2]
        body += [arm,
                 disc("hinge", 0.108, 0.235, (hx, hy, hz), "dark", 0.016, "y", 64),
                 disc("hingecap", 0.082, 0.252, (hx, hy, hz), "shell", 0.008, "y", 56)]
        screw = disc("screw", 0.021, 0.262, (hx, hy, hz), "alloy", 0.004, "y", 28)
        for r in range(3):
            screw = cut(screw, box("hex", (0.0235, 0.03, 0.0135), (hx, hy + 0.133, hz), "seam", 0, 1, (0, r * math.pi / 3, 0)))
        body.append(screw)
        mx, my, mz = a["at"][0] * s, a["at"][1], a["at"][2]
        body.append(lathe("pod", [(0, -0.172), (0.07, -0.171), (0.1, -0.16), (0.12, -0.135), (0.137, -0.06),
                                  (0.139, -0.012), (0.135, 0.004), (0.128, 0.008), (0.122, 0.004), (0.118, -0.008), (0, -0.008)],
                          (mx, my, mz), "shell", 72))
        for k in range(4):
            t = k * math.pi / 2 + 0.6
            body.append(disc("podscrew", 0.0105, 0.012, (mx + 0.075 * math.cos(t), my - 0.171, mz + 0.075 * math.sin(t)), "alloy", 0.002, "y", 18))
        if a["leg"]:
            leg = [(mx, my - 0.11, mz, 0.07, 0.05, 2.8), (mx + s * 0.012, my - 0.24, mz + 0.012, 0.046, 0.037, 2.8),
                   (mx + s * 0.024, my - 0.45, mz + 0.02, 0.036, 0.03, 2.8), (mx + s * 0.03, my - 0.58, mz + 0.024, 0.033, 0.028, 2.8)]
            foot = [(mx + s * 0.03, my - 0.575, mz + 0.024, 0.037, 0.032, 2.8), (mx + s * 0.032, my - 0.63, mz + 0.025, 0.036, 0.031, 2.8),
                    (mx + s * 0.033, my - 0.655, mz + 0.026, 0.02, 0.016, 2.5)]
            body += [loft("leg", leg, "shell", 30, 32), loft("foot", foot, "rubber", 14, 32)]
            body.append(box("ledf", (0.02, 0.055, 0.016), (mx, my - 0.075, mz + 0.133), "led_front", 0.006, 3))
        else:
            foot = [(mx, my - 0.15, mz, 0.05, 0.05, 2.4), (mx, my - 0.23, mz, 0.034, 0.034, 2.4), (mx, my - 0.255, mz, 0.018, 0.018, 2.2)]
            body.append(loft("nub", foot, "rubber", 12, 28))
            body.append(box("ledr", (0.02, 0.055, 0.016), (mx, my - 0.075, mz - 0.133), "led_rear", 0.006, 3))
        for k in range(12):
            t = k / 12 * math.tau
            body.append(box("coil", (0.03, 0.05, 0.022), (mx + 0.078 * math.cos(t), my + 0.026, mz + 0.078 * math.sin(t)), "copper", 0.008, 3, (0, -t, 0)))
        body.append(disc("stator", 0.06, 0.06, (mx, my + 0.02, mz), "seam", 0.004, "y", 40))

# 5. GIMBAL AND CAMERA -----------------------------------------------------------
gx, gy, gz = 0, -0.205, 0.97
body += [box("mount", (0.34, 0.03, 0.3), (0, 0.0, 0.92), "alloy", 0.012, 4)]
for s in (-1, 1):
    for z in (0.82, 1.02):
        body.append(lathe("damper", [(0.018, 0.02), (0.027, 0.01), (0.03, 0), (0.027, -0.01), (0.018, -0.02)], (s * 0.14, -0.022, z), "rubber", 28))
yoke = [disc("yawmotor", 0.088, 0.075, (0, -0.045, 0.86), "dark", 0.01),
        disc("yawring", 0.09, 0.012, (0, -0.05, 0.86), "alloy", 0.003),
        loft("yarm", [(0, -0.075, 0.86, 0.05, 0.026, 3.4), (0.11, -0.078, 0.845, 0.055, 0.028, 3.4), (0.215, -0.09, 0.85, 0.052, 0.03, 3.2),
                      (0.262, -0.13, 0.89, 0.024, 0.056, 3.2), (0.27, -0.175, 0.94, 0.022, 0.062, 3.2), (0.27, gy, gz, 0.022, 0.066, 3.2)], "alloy", 60, 40),
        disc("pitchmotor", 0.078, 0.05, (0.262, gy, gz), "dark", 0.008, "x"),
        disc("pitchcap", 0.058, 0.062, (0.264, gy, gz), "alloy", 0.006, "x")]
cam = [box("cam", (0.42, 0.33, 0.27), (gx - 0.01, gy, gz), "dark", 0.062, 7)]
cut(cam[0], box("face", (0.345, 0.255, 0.05), (gx - 0.01, gy, gz + 0.135), "seam", 0.045, 6))
cam.append(box("plate", (0.332, 0.242, 0.045), (gx - 0.01, gy, gz + 0.128), "gloss", 0.04, 6))
for i in range(6):
    cam.append(box("fin", (0.26, 0.012, 0.018), (gx - 0.01, gy - 0.075 + i * 0.03, gz - 0.135), "dark", 0.004, 2))
lx, ly, lz = gx - 0.05, gy - 0.012, gz + 0.15
cam.append(lathe("barrel", [(0.112, -0.02), (0.112, 0.03), (0.108, 0.036), (0.101, 0.037), (0.098, 0.033), (0.0965, 0.02), (0.09, 0.018),
                            (0.088, 0.006), (0.08, 0.004), (0.078, -0.01), (0.068, -0.012), (0.066, -0.026), (0, -0.028)], (lx, ly, lz), "alloy", 96, "z"))
cam.append(lathe("inner", [(0.0962, 0.0195), (0.0895, 0.0186), (0.0875, 0.0066), (0.0795, 0.0046), (0.0775, -0.0094), (0.0675, -0.0114), (0.0655, -0.0254), (0, -0.0274)],
                 (lx, ly, lz + 0.0006), "seam", 96, "z"))
cam.append(lathe("knurl", [(0.1125, 0.004), (0.1155, 0.006), (0.1155, 0.02), (0.1125, 0.022)], (lx, ly, lz), "dark", 96, "z"))
cam.append(lathe("iris", [(0.064, 0), (0.026, 0.004), (0.024, -0.004), (0, -0.006)], (lx, ly, lz - 0.024), "coat", 7, "z"))
cam.append(lathe("rearglass", [(0.066, 0), (0.05, 0.009), (0.028, 0.0145), (0, 0.0165)], (lx, ly, lz - 0.016), "coat", 64, "z"))
cam.append(lathe("lens", [(0.094, 0), (0.082, 0.0125), (0.06, 0.0235), (0.034, 0.03), (0, 0.0325)], (lx, ly, lz + 0.012), "glass", 96, "z"))
tx, ty = gx + 0.108, gy + 0.062
cam.append(lathe("tele", [(0.041, -0.02), (0.041, 0.012), (0.037, 0.0145), (0.032, 0.012), (0.03, -0.004), (0, -0.006)], (tx, ty, lz), "alloy", 56, "z"))
cam.append(lathe("telelens", [(0.0315, 0), (0.024, 0.0065), (0.012, 0.01), (0, 0.011)], (tx, ty, lz), "glass", 48, "z"))
cam.append(disc("sensor", 0.013, 0.012, (tx, gy - 0.05, lz), "coat", 0.003, "z", 24))
for k, ch in enumerate("24 mm  1:2.8"):
    t = math.radians(172 - k * 10.6)
    cu = bpy.data.curves.new("t", "FONT")
    cu.body, cu.size, cu.align_x, cu.align_y, cu.resolution_u = ch, 0.0155, "CENTER", "CENTER", 2
    if ch == " ":
        continue
    tmp = bpy.data.objects.new("t", cu)
    scene.collection.objects.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    ob = bpy.data.objects.new("t", me)
    me.materials.clear()
    me.materials.append(MATS["ink"])
    scene.collection.objects.link(ob)
    r = 0.1255
    ob.matrix_world = (Matrix.Translation(P(lx + r * math.cos(t), ly + r * math.sin(t), gz + 0.1512))
                       @ Matrix.Rotation(math.pi / 2, 4, "X") @ Matrix.Rotation(t - math.pi / 2, 4, "Z"))
    cam.append(bake_transform(ob))

# 6. PROPELLER -------------------------------------------------------------------
prop = []
bell = lathe("bell", [(0, 0.074), (0.045, 0.074), (0.1, 0.066), (0.121, 0.052), (0.126, 0.036), (0.126, -0.052), (0.121, -0.058),
                      (0.114, -0.056), (0.114, 0.03), (0.095, 0.046), (0, 0.046)], (0, 0, 0), "alloy", 96)
for k in range(9):
    t = k / 9 * math.tau
    cut(bell, box("w", (0.05, 0.08, 0.034), (0.083 * math.cos(t), 0.055, 0.083 * math.sin(t)), "seam", 0.012, 3, (0, -t, 0)))
prop.append(crisp(bell))
prop.append(lathe("hub", [(0, 0.135), (0.026, 0.134), (0.037, 0.128), (0.043, 0.112), (0.045, 0.074), (0, 0.074)], (0, 0, 0), "dark", 56))
prop.append(lathe("mark", [(0.0435, 0.108), (0.0462, 0.107), (0.0462, 0.1), (0.0442, 0.099)], (0, 0, 0), "tip", 56))
for s in (0, 1):
    rot = Matrix.Rotation(s * math.pi, 4, "Z")
    parts = [box("fork", (0.12, 0.042, 0.066), (0.082, 0.1, 0), "dark", 0.014, 4), disc("pin", 0.018, 0.052, (0.105, 0.1, 0), "alloy", 0.004, "y", 28)]
    for mat, f0, f1 in (("blade", 0.0, 0.93), ("tip", 0.93, 1.0)):
        bm = bmesh.new()
        n, seg, loops = (34 if mat == "blade" else 6), 14, []
        for i in range(n + 1):
            f = f0 + (f1 - f0) * i / n
            r = 0.1 + 1.045 * f
            chord = (0.03 + 0.093 * math.sin(math.pi * min(1, f * 0.98 + 0.06)) ** 0.62) * (1 - 0.75 * max(0, (f - 0.9) / 0.1) ** 2.2)
            tw, back, th = 0.44 - 0.33 * f ** 0.8, -0.03 * math.sin(f * 2.6) - 0.05 * f ** 3, 0.0125 * (1 - 0.72 * f)
            ring = []
            for k in range(seg):
                a = k / seg * math.tau
                c = math.cos(a)
                z = c * chord
                y = math.sin(a) * th * (1 + 0.55 * c) + 0.022 * (1 - c * c) * (1 - 0.5 * f)
                ring.append(bm.verts.new(P(r, 0.1 + y * math.cos(tw) + z * math.sin(tw) + 0.028 * f * f, z * math.cos(tw) - y * math.sin(tw) + back)))
            loops.append(ring)
        for i in range(n):
            for k in range(seg):
                bm.faces.new((loops[i][k], loops[i][(k + 1) % seg], loops[i + 1][(k + 1) % seg], loops[i + 1][k]))
        bm.faces.new(loops[0][::-1])
        bm.faces.new(loops[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        parts.append(new_obj(mat, bm, mat))
    for p in parts:
        p.data.transform(rot)
    prop += parts


# 7. JOIN, UNWRAP AND BAKE OCCLUSION ---------------------------------------------
def join(name, obs, crease=True):
    for ob in obs:
        if crease and not ob.data.has_custom_normals:
            crisp(ob, 42)
    bpy.ops.object.select_all(action="DESELECT")
    for ob in obs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    obs[0].name = obs[0].data.name = name
    return obs[0]


groups = {"body": join("body", body), "yoke": join("yoke", yoke), "cam": join("cam", cam), "prop": join("prop", prop)}
groups["prop"].location = P(1.25, 0.14 + 0.066, 1.2)
bpy.context.view_layer.update()
for ob in groups.values():
    while ob.data.uv_layers:
        ob.data.uv_layers.remove(ob.data.uv_layers[0])
    ob.data.uv_layers.new(name="AO")
bpy.ops.object.select_all(action="DESELECT")
for ob in groups.values():
    ob.select_set(True)
bpy.context.view_layer.objects.active = groups["body"]
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0012, area_weight=0.6)
bpy.ops.object.mode_set(mode="OBJECT")
image = bpy.data.images.new("ao", 512 if DRAFT else 2048, 512 if DRAFT else 2048, float_buffer=False)
for m in MATS.values():
    m.use_nodes = True
    node = m.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = image
    m.node_tree.nodes.active = node
scene.render.engine = "CYCLES"
scene.cycles.samples = 8 if DRAFT else 96
scene.cycles.use_denoising = False
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "METAL"
prefs.get_devices()
for d in prefs.devices:
    d.use = True
scene.cycles.device = "GPU"
scene.world = bpy.data.worlds.new("w")
scene.world.light_settings.distance = 0.55
scene.render.bake.margin = 6
bpy.ops.object.bake(type="AO")
image.filepath_raw, image.file_format = OUT + "/ao.png", "PNG"
image.save()

# 8. EXPORT ----------------------------------------------------------------------
groups["prop"].location = (0, 0, 0)
for m in MATS.values():
    m.node_tree.nodes.remove(m.node_tree.nodes.active)
for name, ob in groups.items():
    print("TRIS", name, sum(len(p.vertices) - 2 for p in ob.data.polygons), "verts", len(ob.data.vertices))
bpy.ops.export_scene.gltf(filepath=OUT + "/raw.glb", export_format="GLB", export_yup=True, export_apply=False,
                          export_texcoords=True, export_normals=True, export_materials="EXPORT", export_animations=False)
