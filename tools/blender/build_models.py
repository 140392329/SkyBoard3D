"""Create the SkyBoard low-poly model kit. World coordinates below are Three.js Y-up."""

from math import cos, pi, sin
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

OUTPUT = Path(__file__).resolve().parents[2] / "assets" / "generated" / "models"
OUTPUT.mkdir(parents=True, exist_ok=True)


def coords(point):
    x, y, z = point
    return x, -z, y


def material(name, hex_color, roughness=0.46, metallic=0.0):
    existing = bpy.data.materials.get(name)
    if existing:
        return existing
    rgb = [int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    linear = tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in rgb)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = next(node for node in mat.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (*linear, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    return mat


PAINT = material("SquadronPaint", "e95a50", 0.32)
DARK_PAINT = material("SquadronDark", "b83e3a")
IVORY = material("Ivory", "fff4df")
GOLD = material("SafetyGold", "f9b83b")
GLASS = material("TowerGlass", "287aa0", 0.23, 0.12)
SUN_GLASS = material("CanopyGlass", "63c3df", 0.23, 0.12)
SLATE = material("Slate", "354457")
PAVEMENT = material("Pavement", "778392")
METAL = material("BrushedSteel", "a5acb6", 0.31, 0.2)


def group(name, parent=None, point=(0, 0, 0)):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = coords(point)
    return obj


def finish(obj, name, parent, mat, bevel=0, smooth=False):
    obj.name = name
    obj.parent = parent
    obj.data.materials.append(mat)
    if smooth:
        for face in obj.data.polygons:
            face.use_smooth = True
    if bevel:
        modifier = obj.modifiers.new("Soft edges", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2
        modifier.limit_method = "ANGLE"
        normals = obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
        normals.keep_sharp = True
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        bpy.ops.object.modifier_apply(modifier=normals.name)
    return obj


def box(parent, name, point, size, mat, bevel=0.03):
    bpy.ops.mesh.primitive_cube_add(size=1, location=coords(point))
    obj = bpy.context.object
    obj.scale = (size[0], size[2], size[1])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, name, parent, mat, bevel)


def oval(parent, name, point, size, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=10, radius=1, location=coords(point))
    obj = bpy.context.object
    obj.scale = (size[0], size[2], size[1])
    return finish(obj, name, parent, mat, smooth=True)


def cylinder(parent, name, point, radius, depth, mat, count=24, radius_top=None, axis=None, bevel=0.015):
    bpy.ops.mesh.primitive_cone_add(
        vertices=count, radius1=radius, radius2=radius if radius_top is None else radius_top,
        depth=depth, location=coords(point)
    )
    obj = bpy.context.object
    if axis:
        obj.rotation_euler = Vector(coords(axis)).to_track_quat("Z", "Y").to_euler()
    return finish(obj, name, parent, mat, bevel)


def beam(parent, name, a, b, radius, mat, count=10):
    axis = Vector(b) - Vector(a)
    return cylinder(parent, name, (Vector(a) + Vector(b)) / 2, radius, axis.length, mat, count, axis=axis, bevel=0)


def mesh(parent, name, points, faces, mat, bevel=0, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata([coords(p) for p in points], [], faces)
    data.update()
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(data)
    bm.free()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.select_set(True)
    return finish(obj, name, parent, mat, bevel, smooth)


def prism(parent, name, points, axis, mat, bevel=0.01):
    count = len(points)
    edges = [(i, (i + 1) % count, (i + 1) % count + count, i + count) for i in range(count)]
    caps = [tuple(reversed(range(count))), tuple(range(count, count * 2))]
    upper = [tuple(Vector(point) + Vector(axis)) for point in points]
    return mesh(parent, name, points + upper, caps + edges, mat, bevel)


def loft(parent, name, rings, mat, sides=24):
    points = [
        (rx * cos(2 * pi * k / sides), y + ry * sin(2 * pi * k / sides), z)
        for z, y, rx, ry in rings for k in range(sides)
    ]
    faces = [
        (base + k, base + (k + 1) % sides, base + sides + (k + 1) % sides, base + sides + k)
        for base in range(0, len(points) - sides, sides) for k in range(sides)
    ]
    return mesh(parent, name, points, [tuple(range(sides)), tuple(range(len(points) - sides, len(points)))] + faces, mat, smooth=True)


def join_materials(parent):
    for child in list(parent.children):
        if child.type == "EMPTY":
            join_materials(child)
    buckets = {}
    for child in parent.children:
        if child.type == "MESH":
            buckets.setdefault(child.data.materials[0].name, []).append(child)
    for name, objects in buckets.items():
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        if len(objects) > 1:
            bpy.ops.object.join()
        objects[0].name = parent.name + "_" + name


def build_plane():
    root = group("Plane")
    loft(root, "Fuselage", [
        (-0.64, 0.21, 0.042, 0.045), (-0.53, 0.23, 0.102, 0.09),
        (-0.22, 0.26, 0.183, 0.14), (0.02, 0.26, 0.22, 0.173),
        (0.29, 0.27, 0.219, 0.177), (0.43, 0.27, 0.181, 0.15)
    ], PAINT)
    loft(root, "Rounded engine cowling", [
        (0.33, 0.27, 0.207, 0.171), (0.39, 0.27, 0.213, 0.174),
        (0.46, 0.27, 0.188, 0.157), (0.49, 0.27, 0.142, 0.126)
    ], IVORY)
    oval(root, "Engine cap", (0, 0.27, 0.48), (0.131, 0.115, 0.039), SLATE)
    oval(root, "Cockpit seal", (0, 0.395, -0.117), (0.137, 0.085, 0.234), IVORY)
    oval(root, "Cockpit", (0, 0.431, -0.121), (0.116, 0.086, 0.191), SUN_GLASS)
    oval(root, "Cockpit frame", (0, 0.448, 0.015), (0.101, 0.057, 0.024), IVORY)
    for side in (-1, 1):
        wing = [(side * x, 0.197 + x * 0.04, z) for x, z in
                [(0.03, 0.189), (0.654, 0.053), (0.724, -0.02), (0.677, -0.153), (0.04, -0.255)]]
        prism(root, "Wing", wing, (0, 0.058, 0), PAINT, 0.025)
        stripe = [(side * x, 0.256 + x * 0.04, z) for x, z in
                  [(0.43, 0.095), (0.49, 0.08), (0.49, -0.176), (0.43, -0.19)]]
        prism(root, "Wing band", stripe, (0, 0.006, 0), IVORY, 0.002)
        oval(root, "Navigation light", (side * 0.67, 0.282, 0), (0.028, 0.014, 0.029), GOLD)
        beam(root, "Strut", (side * 0.105, 0.204, 0.18), (side * 0.175, 0.079, 0.13), 0.024, METAL)
        cylinder(root, "Main wheel", (side * 0.186, 0.079, 0.13), 0.079, 0.072, SLATE, axis=(1, 0, 0))
        cylinder(root, "Wheel hub", (side * 0.225, 0.079, 0.13), 0.033, 0.008, IVORY, axis=(1, 0, 0), bevel=0.003)
    prism(root, "Tailplane", [(-0.235, 0.257, -0.52), (-0.19, 0.257, -0.62), (0.19, 0.257, -0.62),
                             (0.235, 0.257, -0.52), (0, 0.257, -0.393)], (0, 0.04, 0), PAINT)
    prism(root, "Fin", [(-0.025, 0.238, -0.62), (-0.025, 0.5, -0.58), (-0.025, 0.52, -0.503),
                        (-0.025, 0.27, -0.361)], (0.05, 0, 0), PAINT, 0.018)
    cylinder(root, "Tail wheel", (0, 0.107, -0.51), 0.044, 0.055, SLATE, axis=(1, 0, 0), bevel=0.006)
    beam(root, "Tail wheel mount", (0, 0.108, -0.51), (0, 0.20, -0.5), 0.025, METAL)
    propeller = group("Propeller", root, (0, 0.27, 0.528))
    prism(propeller, "Propeller blades",
          [(-0.247, -0.045, 0), (-0.247, 0.031, 0), (0.228, 0.043, 0), (0.25, -0.034, 0)],
          (0, 0, 0.038), SLATE, 0.016)
    for side in (-1, 1):
        box(propeller, "Propeller tips", (side * 0.219, 0, 0.02), (0.07, 0.082, 0.042), GOLD, 0.015)
    oval(propeller, "Spinner", (0, 0, 0.04), (0.069, 0.069, 0.063), GOLD)
    join_materials(root)


def arch(parent, name, width, spring, rise, z, depth, thickness, mat):
    outside = [(-width, 0.24)] + [(width * cos(pi * i / 20), spring + rise * sin(pi * i / 20))
                                for i in range(20, -1, -1)] + [(width, 0.24)]
    inside = [(x * (1 - thickness / width), max(0.24, y - thickness)) for x, y in reversed(outside)]
    prism(parent, name, [(x, y, z) for x, y in outside + inside], (0, 0, depth), mat, 0.027)


def build_airport():
    root = group("Airport")
    box(root, "Taxiway foundation", (0, 0.059, 0.03), (5.65, 0.16, 4.19), IVORY, 0.075)
    box(root, "Paved apron", (0, 0.145, 0.03), (5.54, 0.14, 4.09), PAVEMENT, 0.065)
    hangar = group("Hangar", root, (0.19, 0, 0))
    arch(hangar, "Hangar barrel", 1.51, 0.68, 1.025, -1.86, 1.62, 0.17, PAINT)
    for z in (-1.83, -1.35, -0.84, -0.25):
        arch(hangar, "Roof ribs", 1.526, 0.68, 1.046, z, 0.057, 0.087, IVORY if z == -0.25 else DARK_PAINT)
    box(hangar, "Recessed hangar door", (0, 0.62, -0.43), (2.63, 0.82, 0.065), SLATE, 0.05)
    for y in (0.36, 0.49, 0.62, 0.75, 0.88):
        box(hangar, "Door slat", (0, y, -0.391), (2.59, 0.043, 0.018), PAVEMENT, 0.008)
    box(hangar, "Clerestory frame", (0, 1.174, -0.335), (1.57, 0.28, 0.12), IVORY, 0.06)
    for x in (-0.53, -0.18, 0.18, 0.53):
        box(hangar, "Clerestory glass", (x, 1.174, -0.269), (0.312, 0.164, 0.026), GLASS, 0.018)
    for x in (-1.23, 1.23):
        oval(hangar, "Hangar beacon", (x, 0.65, -0.327), (0.07, 0.095, 0.042), GOLD)

    tower = group("ControlTower", root, (-2.12, 0, -1.32))
    box(tower, "Tower annex", (0, 0.47, 0), (0.94, 0.56, 0.98), IVORY, 0.065)
    box(tower, "Tower door", (0, 0.43, 0.502), (0.27, 0.37, 0.048), DARK_PAINT)
    cylinder(tower, "Tower shaft", (0, 0.96, 0), 0.37, 0.79, IVORY, 8, 0.29)
    cylinder(tower, "Identification band", (0, 1.17, 0), 0.316, 0.17, PAINT, 8)
    cylinder(tower, "Cab base", (0, 1.37, 0), 0.364, 0.16, IVORY, 8, 0.42)
    cylinder(tower, "Cab windows", (0, 1.59, 0), 0.354, 0.335, GLASS, 8, 0.487, bevel=0.007)
    for i in range(8):
        a = 2 * pi * i / 8
        beam(tower, "Cab mullion", (0.36 * cos(a), 1.44, 0.36 * sin(a)),
             (0.492 * cos(a), 1.75, 0.492 * sin(a)), 0.024, IVORY)
    cylinder(tower, "Tower roof", (0, 1.8, 0), 0.497, 0.116, IVORY, 8)
    cylinder(tower, "Roof trim", (0, 1.865, 0), 0.4, 0.033, PAINT, 8)
    beam(tower, "Flag pole", (0, 1.865, 0), (0, 2.35, 0), 0.025, METAL)
    oval(tower, "Pole top", (0, 2.36, 0), (0.045, 0.045, 0.045), GOLD)
    prism(tower, "Pennant", [(0.025, 2.32, 0), (0.41, 2.23, 0.04), (0.025, 2.12, 0)],
          (0, 0, 0.025), PAINT, 0.006)

    for x in (-2.13, -0.71, 0.71, 2.13):
        for offset in (-0.652, 0.652):
            box(root, "Bay divider", (x + offset, 0.221, 0.65), (0.029, 0.009, 1.44), IVORY, 0.003)
        box(root, "Bay baseline", (x, 0.219, 1.382), (1.33, 0.01, 0.029), IVORY, 0.004)
        box(root, "Bay center mark", (x, 0.221, 1.08), (0.041, 0.009, 0.29), IVORY, 0.006)
        box(root, "Wheel stop", (x, 0.243, -0.109), (0.45, 0.046, 0.075), GOLD, 0.02)
    for x in (-2.41, -1.46, -0.49, 0.49, 1.46, 2.41):
        box(root, "Runway stripe", (x, 0.22, 1.76), (0.49, 0.01, 0.055), IVORY, 0.004)
    for x in (-2.6, 2.6):
        cylinder(root, "Runway light base", (x, 0.252, 1.91), 0.091, 0.075, SLATE, 12)
        oval(root, "Runway light", (x, 0.316, 1.91), (0.071, 0.071, 0.071), GOLD)
    beam(root, "Windsock stand", (2.39, 0.2, -1.11), (2.39, 1.38, -1.11), 0.037, IVORY)
    for i in range(5):
        cylinder(root, "Windsock stripe", (2.45 + i * 0.104, 1.321 - i * 0.025, -1.11),
                 0.145 - i * 0.018, 0.108, PAINT if i % 2 == 0 else IVORY, 14,
                 0.128 - i * 0.018, (1, -0.24, 0), 0.009)
    join_materials(root)


def star(parent, name, radius, y, depth, mat):
    points = []
    for index in range(10):
        angle = index * pi / 5
        r = radius if index % 2 == 0 else radius * 0.48
        points.append((r * sin(angle), y, r * cos(angle)))
    return prism(parent, name, points, (0, depth, 0), mat, 0.007)


def build_board():
    for kind in ("TrackTile", "TakeoffTile", "LaneTile", "FinishTile"):
        root = group(kind)
        box(root, "Tile frame", (0, 0.05, 0), (0.994, 0.275, 0.972), IVORY, 0.112)
        box(root, "Molded surface", (0, 0.188, 0), (0.948, 0.24, 0.927), PAINT, 0.103)
        if kind == "FinishTile":
            star(root, "Finish star", 0.273, 0.309, 0.027, IVORY)
        elif kind == "TakeoffTile":
            outline = [(0, 0.34), (0.048, 0.235), (0.066, 0.106), (0.34, -0.017),
                       (0.34, -0.097), (0.066, -0.053), (0.057, -0.20), (0.13, -0.26),
                       (0.12, -0.302), (0, -0.268), (-0.12, -0.302), (-0.13, -0.26),
                       (-0.057, -0.20), (-0.066, -0.053), (-0.34, -0.097),
                       (-0.34, -0.017), (-0.066, 0.106), (-0.048, 0.235)]
            prism(root, "Aircraft symbol", [(x, 0.31, z) for x, z in outline], (0, 0.025, 0), IVORY, 0.009)
        else:
            cylinder(root, "Ivory roundel", (0, 0.318, 0), 0.14 if kind == "TrackTile" else 0.117,
                     0.035, IVORY, 24, bevel=0.008)
        join_materials(root)

    hub = group("ArrivalHub")
    cylinder(hub, "Stone dais", (0, 0.015, 0), 1.18, 0.33, METAL, 40, bevel=0.075)
    cylinder(hub, "Ivory dais", (0, 0.216, 0), 1.045, 0.18, IVORY, 40, bevel=0.04)
    cylinder(hub, "Gold inlay", (0, 0.326, 0), 0.912, 0.078, GOLD, 48, bevel=0.027)
    star(hub, "Arrival star", 0.635, 0.366, 0.027, IVORY)
    for i in range(12):
        a = i * pi / 6
        cylinder(hub, "Dais marker", (0.788 * cos(a), 0.378, 0.788 * sin(a)), 0.032, 0.018, IVORY, 10, bevel=0.004)
    join_materials(hub)


def export(name, build):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    bpy.context.scene.unit_settings.system = "METRIC"
    build()
    bpy.ops.export_scene.gltf(filepath=str(OUTPUT / (name + ".glb")), export_format="GLB", export_yup=True)


for filename, builder in [("plane", build_plane), ("airport", build_airport), ("board", build_board)]:
    export(filename, builder)
