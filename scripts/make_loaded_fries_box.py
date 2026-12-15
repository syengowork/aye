import math
import os
import struct
import tempfile
import zlib
import bpy  # type: ignore
import bmesh  # type: ignore
import numpy as np  # type: ignore
from mathutils import Euler, Quaternion, Vector  # type: ignore
from mathutils.bvhtree import BVHTree  # type: ignore

# ---------------------------------------------------------------------------
# 1. Clean scene
# ---------------------------------------------------------------------------
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for block in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.node_groups):
    for item in list(block):
        block.remove(item)

# ---------------------------------------------------------------------------
# 2. Vectorized tileable PBR texture helpers + deterministic PNG packing
# ---------------------------------------------------------------------------
def value_noise_2d(h, w, grid_y, grid_x, seed):
    rng = np.random.default_rng(seed)
    g = rng.random((grid_y, grid_x), dtype=np.float32)
    y = np.linspace(0.0, grid_y, h, endpoint=False, dtype=np.float32)
    x = np.linspace(0.0, grid_x, w, endpoint=False, dtype=np.float32)
    yi = np.floor(y).astype(np.int32)
    xi = np.floor(x).astype(np.int32)
    yf = y - yi
    xf = x - xi
    sy = yf * yf * (3.0 - 2.0 * yf)
    sx = xf * xf * (3.0 - 2.0 * xf)
    y0 = yi % grid_y
    y1 = (yi + 1) % grid_y
    x0 = xi % grid_x
    x1 = (xi + 1) % grid_x
    c00 = g[np.ix_(y0, x0)]
    c10 = g[np.ix_(y0, x1)]
    c01 = g[np.ix_(y1, x0)]
    c11 = g[np.ix_(y1, x1)]
    top = c00 * (1.0 - sx[None, :]) + c10 * sx[None, :]
    bot = c01 * (1.0 - sx[None, :]) + c11 * sx[None, :]
    return top * (1.0 - sy[:, None]) + bot * sy[:, None]

def fbm_2d(h, w, base_grid, octaves=4, seed=1):
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    norm = 0.0
    for i in range(octaves):
        gy = max(2, int(base_grid * (2 ** i)))
        gx = max(2, int(base_grid * (2 ** i)))
        acc += amp * value_noise_2d(h, w, gy, gx, seed + i * 37)
        norm += amp
        amp *= 0.5
    return acc / max(norm, 1e-6)

def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0 + 1e-8), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)

def height_to_normal(height_map, strength=2.0):
    dx = (np.roll(height_map, -1, axis=1) - np.roll(height_map, 1, axis=1)) * 0.5 * strength
    dy = np.zeros_like(height_map)
    dy[1:-1, :] = (height_map[2:, :] - height_map[:-2, :]) * 0.5 * strength
    dy[0, :] = (height_map[1, :] - height_map[0, :]) * strength
    dy[-1, :] = (height_map[-1, :] - height_map[-2, :]) * strength
    nx = -dx
    ny = -dy
    nz = np.ones_like(height_map)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([
        nx * inv_len * 0.5 + 0.5,
        ny * inv_len * 0.5 + 0.5,
        nz * inv_len * 0.5 + 0.5,
    ], axis=-1)
    return np.clip(rgb, 0.0, 1.0).astype(np.float32)

def write_png_rgb(filepath, rgb_float):
    arr = np.clip(np.round(rgb_float * 255.0), 0, 255).astype(np.uint8)
    arr = np.ascontiguousarray(arr[::-1, :, :])
    h, w, _ = arr.shape
    raw = np.empty((h, w * 3 + 1), dtype=np.uint8)
    raw[:, 0] = 0
    raw[:, 1:] = arr.reshape(h, w * 3)
    compressed = zlib.compress(raw.tobytes(), level=6)

    def png_chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    png_bytes = (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(b"IHDR", ihdr)
        + png_chunk(b"IDAT", compressed)
        + png_chunk(b"IEND", b"")
    )
    with open(filepath, "wb") as f:
        f.write(png_bytes)
    return len(png_bytes)

def pack_image(name, rgb_array, colorspace='sRGB'):
    fd, tmp_path = tempfile.mkstemp(prefix=f"{name}_", suffix=".png")
    os.close(fd)
    try:
        byte_len = write_png_rgb(tmp_path, rgb_array)
        img = bpy.data.images.load(tmp_path, check_existing=False)
        img.name = name
        img.colorspace_settings.name = colorspace
        img.pack()
        mean_rgb = np.mean(rgb_array, axis=(0, 1))
        print(f"  Packed {name} ({rgb_array.shape[1]}x{rgb_array.shape[0]}, {byte_len // 1024} KB, mean RGB={mean_rgb.round(3)})")
        return img
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)

def get_gltf_ao_group():
    name = "glTF Settings"
    if name in bpy.data.node_groups:
        return bpy.data.node_groups[name]
    ng = bpy.data.node_groups.new(name, "ShaderNodeTree")
    ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return ng

def set_bsdf(bsdf, name, value):
    if name in bsdf.inputs:
        bsdf.inputs[name].default_value = value

def build_pbr_material(name, base_rgb, normal_rgb, orm_rgb, normal_strength=1.0, coat_weight=0.0, coat_rough=0.15):
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    nodes = nt.nodes
    links = nt.links

    img_col = pack_image(f"{name}_BaseColor", base_rgb, 'sRGB')
    img_nrm = pack_image(f"{name}_Normal", normal_rgb, 'Non-Color')
    img_orm = pack_image(f"{name}_ORM", orm_rgb, 'Non-Color')

    n_col = nodes.new("ShaderNodeTexImage")
    n_col.image = img_col
    n_col.location = (-600, 300)
    links.new(n_col.outputs["Color"], bsdf.inputs["Base Color"])

    n_orm = nodes.new("ShaderNodeTexImage")
    n_orm.image = img_orm
    n_orm.location = (-600, 0)

    n_sep = nodes.new("ShaderNodeSeparateColor")
    n_sep.mode = 'RGB'
    n_sep.location = (-300, 0)
    links.new(n_orm.outputs["Color"], n_sep.inputs["Color"])
    links.new(n_sep.outputs["Green"], bsdf.inputs["Roughness"])
    links.new(n_sep.outputs["Blue"], bsdf.inputs["Metallic"])

    n_ao = nodes.new("ShaderNodeGroup")
    n_ao.node_tree = get_gltf_ao_group()
    n_ao.location = (0, -260)
    links.new(n_sep.outputs["Red"], n_ao.inputs["Occlusion"])

    n_nrm_tex = nodes.new("ShaderNodeTexImage")
    n_nrm_tex.image = img_nrm
    n_nrm_tex.location = (-600, -320)

    n_nrm = nodes.new("ShaderNodeNormalMap")
    n_nrm.inputs["Strength"].default_value = normal_strength
    n_nrm.location = (-280, -320)
    links.new(n_nrm_tex.outputs["Color"], n_nrm.inputs["Color"])
    links.new(n_nrm.outputs["Normal"], bsdf.inputs["Normal"])

    set_bsdf(bsdf, "Coat Weight", coat_weight)
    set_bsdf(bsdf, "Coat Roughness", coat_rough)
    set_bsdf(bsdf, "Specular IOR Level", 0.5)
    return mat

def build_bvh(meshes):
    verts = []
    polys = []
    offset = 0
    for m in meshes:
        for v in m.vertices:
            verts.append((v.co.x, v.co.y, v.co.z))
        for p in m.polygons:
            polys.append(tuple(idx + offset for idx in p.vertices))
        offset += len(m.vertices)
    return BVHTree.FromPolygons(verts, polys)

def raycast_down(bvh, x, y, fallback_z=0.72):
    loc, norm, _, _ = bvh.ray_cast(Vector((x, y, 5.0)), Vector((0.0, 0.0, -1.0)))
    if loc is not None:
        if norm.z < 0.0:
            norm = -norm
        return loc.z, norm, True
    return fallback_z, Vector((0.0, 0.0, 1.0)), False

# ---------------------------------------------------------------------------
# 3. Authentic #3/#8 Fold-Top Brown Kraft Takeout Box (Blender -Y = Front)
# ---------------------------------------------------------------------------
BX, BY = 0.80, 0.58
TX, TY = 0.98, 0.72
H_BOX = 0.56
THICK = 0.022

def box_inner_xy(z):
    t = max(0.0, min(1.0, z / H_BOX))
    hx = BX + (TX - BX) * t - THICK * 1.15
    hy = BY + (TY - BY) * t - THICK * 1.15
    return hx, hy

def add_cardboard_slab(bm, uv_layer, pts_3d, uvs_2d, thickness=THICK):
    vecs = [Vector(p) for p in pts_3d]
    n = (vecs[1] - vecs[0]).cross(vecs[2] - vecs[0])
    if n.length < 1e-8:
        return
    n.normalize()
    half = n * (thickness * 0.5)

    front_v = [bm.verts.new(v + half) for v in vecs]
    back_v = [bm.verts.new(v - half) for v in vecs]

    f_front = bm.faces.new(front_v)
    for loop, uv in zip(f_front.loops, uvs_2d):
        loop[uv_layer].uv = uv

    f_back = bm.faces.new(list(reversed(back_v)))
    for loop, uv in zip(f_back.loops, reversed(uvs_2d)):
        loop[uv_layer].uv = uv

    count = len(vecs)
    for i in range(count):
        ni = (i + 1) % count
        f_rim = bm.faces.new((front_v[i], back_v[i], back_v[ni], front_v[ni]))
        u0, v0 = uvs_2d[i]
        u1, v1 = uvs_2d[ni]
        f_rim.loops[0][uv_layer].uv = (u0, v0)
        f_rim.loops[1][uv_layer].uv = (u0, v0)
        f_rim.loops[2][uv_layer].uv = (u1, v1)
        f_rim.loops[3][uv_layer].uv = (u1, v1)

kraft_mesh = bpy.data.meshes.new("KraftBoxMesh")
kraft_obj = bpy.data.objects.new("KraftBox", kraft_mesh)
bpy.context.collection.objects.link(kraft_obj)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()

add_cardboard_slab(
    bm, uv_layer,
    [(-BX, -BY, THICK * 0.5), (BX, -BY, THICK * 0.5), (BX, BY, THICK * 0.5), (-BX, BY, THICK * 0.5)],
    [(0.10, 0.02), (0.90, 0.02), (0.90, 0.24), (0.10, 0.24)],
)
add_cardboard_slab(
    bm, uv_layer,
    [(-BX, -BY, 0.01), (BX, -BY, 0.01), (TX, -TY, H_BOX), (-TX, -TY, H_BOX)],
    [(0.06, 0.06), (0.94, 0.06), (0.98, 0.58), (0.02, 0.58)],
)
add_cardboard_slab(
    bm, uv_layer,
    [(BX, BY, 0.01), (-BX, BY, 0.01), (-TX, TY, H_BOX), (TX, TY, H_BOX)],
    [(0.06, 0.06), (0.94, 0.06), (0.98, 0.58), (0.02, 0.58)],
)
add_cardboard_slab(
    bm, uv_layer,
    [(-BX, BY, 0.01), (-BX, -BY, 0.01), (-TX, -TY, H_BOX), (-TX, TY, H_BOX)],
    [(0.08, 0.06), (0.92, 0.06), (0.96, 0.58), (0.04, 0.58)],
)
add_cardboard_slab(
    bm, uv_layer,
    [(BX, -BY, 0.01), (BX, BY, 0.01), (TX, TY, H_BOX), (TX, -TY, H_BOX)],
    [(0.08, 0.06), (0.92, 0.06), (0.96, 0.58), (0.04, 0.58)],
)
for sx in (-1.0, 1.0):
    for sy in (-1.0, 1.0):
        add_cardboard_slab(
            bm, uv_layer,
            [
                (sx * (BX + 0.010), sy * (BY + 0.010), 0.02),
                (sx * (TX + 0.012), sy * (TY + 0.012), H_BOX - 0.01),
                (sx * (TX - 0.16), sy * (TY + 0.016), H_BOX - 0.01),
            ],
            [(0.14, 0.08), (0.28, 0.56), (0.08, 0.56)],
            thickness=THICK * 0.65,
        )

FLAP_H = 0.50
FLAP_ANG = math.radians(32.0)
for sx in (-1.0, 1.0):
    dx_out = sx * math.sin(FLAP_ANG) * FLAP_H
    dz_up = math.cos(FLAP_ANG) * FLAP_H
    pts = [
        (sx * TX, -TY * 0.96, H_BOX),
        (sx * TX, TY * 0.96, H_BOX),
        (sx * TX + dx_out * 0.55, TY * 0.90, H_BOX + dz_up * 0.55),
        (sx * TX + dx_out * 0.90, TY * 0.64, H_BOX + dz_up * 0.90),
        (sx * TX + dx_out, TY * 0.34, H_BOX + dz_up),
        (sx * TX + dx_out, -TY * 0.34, H_BOX + dz_up),
        (sx * TX + dx_out * 0.90, -TY * 0.64, H_BOX + dz_up * 0.90),
        (sx * TX + dx_out * 0.55, -TY * 0.90, H_BOX + dz_up * 0.55),
    ]
    uvs = [
        (0.06, 0.60), (0.94, 0.60), (0.90, 0.78), (0.78, 0.90),
        (0.64, 0.96), (0.36, 0.96), (0.22, 0.90), (0.10, 0.78),
    ]
    add_cardboard_slab(bm, uv_layer, pts, uvs, thickness=THICK * 0.90)

LID_LEN = 1.04
LID_ANG = math.radians(28.0)
lid_dy = math.sin(LID_ANG) * LID_LEN
lid_dz = math.cos(LID_ANG) * LID_LEN
LID_TOP_X = TX * 0.86

add_cardboard_slab(
    bm, uv_layer,
    [
        (-TX * 0.99, TY, H_BOX),
        (TX * 0.99, TY, H_BOX),
        (LID_TOP_X, TY + lid_dy, H_BOX + lid_dz),
        (-LID_TOP_X, TY + lid_dy, H_BOX + lid_dz),
    ],
    [(0.04, 0.60), (0.96, 0.60), (0.90, 0.91), (0.10, 0.91)],
    thickness=THICK * 0.95,
)

TAB_LEN = 0.24
TAB_ANG = math.radians(12.0)
tab_dy = math.sin(TAB_ANG) * TAB_LEN
tab_dz = math.cos(TAB_ANG) * TAB_LEN
TAB_BASE_X = LID_TOP_X * 0.58
TAB_TIP_X = LID_TOP_X * 0.34
add_cardboard_slab(
    bm, uv_layer,
    [
        (-TAB_BASE_X, TY + lid_dy, H_BOX + lid_dz),
        (TAB_BASE_X, TY + lid_dy, H_BOX + lid_dz),
        (TAB_TIP_X, TY + lid_dy + tab_dy, H_BOX + lid_dz + tab_dz),
        (-TAB_TIP_X, TY + lid_dy + tab_dy, H_BOX + lid_dz + tab_dz),
    ],
    [(0.24, 0.91), (0.76, 0.91), (0.66, 0.99), (0.34, 0.99)],
    thickness=THICK * 0.88,
)

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(kraft_mesh)
bm.free()

# Kraft Cardboard PBR Maps
KH = KW = 512
kv = np.linspace(0.0, 1.0, KH, dtype=np.float32)[:, None]
ku = np.linspace(0.0, 1.0, KW, dtype=np.float32)[None, :]

n_paper = fbm_2d(KH, KW, 8, octaves=4, seed=101)
n_fiber = fbm_2d(KH, KW, 40, octaves=3, seed=107)
n_speck = value_noise_2d(KH, KW, 96, 96, seed=113)
n_grease = fbm_2d(KH, KW, 6, octaves=3, seed=127)

kraft_base = np.array([0.71, 0.54, 0.34], dtype=np.float32)
kraft_light = np.array([0.78, 0.62, 0.42], dtype=np.float32)
kraft_dark = np.array([0.56, 0.40, 0.24], dtype=np.float32)
pulp_fleck = np.array([0.40, 0.27, 0.15], dtype=np.float32)
grease_tint = np.array([0.48, 0.33, 0.18], dtype=np.float32)

kraft_col = kraft_base * (1.0 - n_paper[:, :, None] * 0.55) + kraft_light * (n_paper[:, :, None] * 0.55)
kraft_col = kraft_col * (1.0 - n_fiber[:, :, None] * 0.16) + kraft_dark * (n_fiber[:, :, None] * 0.16)
flecks = smoothstep(0.76, 0.92, n_speck)[:, :, None]
kraft_col = kraft_col * (1.0 - flecks * 0.42) + pulp_fleck * (flecks * 0.42)

grease_mask = smoothstep(0.55, 0.80, n_grease) * (1.0 - smoothstep(0.22, 0.48, kv))
kraft_col = kraft_col * (1.0 - grease_mask[:, :, None] * 0.20) + grease_tint * (grease_mask[:, :, None] * 0.20)

crease = np.exp(-((kv - 0.59) / 0.011) ** 2) * 0.18 + np.exp(-((kv - 0.91) / 0.009) ** 2) * 0.14
slit = np.exp(-((kv - 0.47) / 0.007) ** 2) * (1.0 - smoothstep(0.14, 0.18, np.abs(ku - 0.5))) * 0.55
kraft_col = kraft_col * (1.0 - crease[:, :, None] - slit[:, :, None])

kraft_ao = np.clip(0.85 + 0.15 * smoothstep(0.05, 0.52, kv) - crease * 0.45 - slit * 0.4, 0.55, 1.0)
kraft_ao = np.broadcast_to(kraft_ao, (KH, KW)).copy()
kraft_height = n_fiber * 0.55 + n_paper * 0.30 + n_speck * 0.15 - crease * 0.5 - slit * 0.9
kraft_normal = height_to_normal(kraft_height, strength=1.5)
kraft_rough = np.clip(0.84 + 0.10 * n_fiber - grease_mask * 0.26, 0.50, 0.96)
kraft_orm = np.stack([kraft_ao, kraft_rough, np.zeros((KH, KW), dtype=np.float32)], axis=-1)

kraft_mat = build_pbr_material(
    "KraftTakeoutCardboard",
    kraft_col, kraft_normal, kraft_orm,
    normal_strength=0.65, coat_weight=0.0, coat_rough=0.65
)
kraft_obj.data.materials.append(kraft_mat)

# ---------------------------------------------------------------------------
# 4. Crinkled Greaseproof Wax Paper Liner (LinerPaper)
# ---------------------------------------------------------------------------
liner_mesh = bpy.data.meshes.new("LinerPaperMesh")
liner_obj = bpy.data.objects.new("LinerPaper", liner_mesh)
bpy.context.collection.objects.link(liner_obj)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()

LINER_SEGS = 48
LINER_RINGS = 8
l_rings = []
for j in range(LINER_RINGS + 1):
    t = j / LINER_RINGS
    z_base = 0.05 + t * (H_BOX + 0.08)
    hx, hy = box_inner_xy(min(z_base, H_BOX))
    ring = []
    for i in range(LINER_SEGS):
        a = (i / LINER_SEGS) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        sq = (abs(ca) ** 4.0 + abs(sa) ** 4.0) ** (-0.25)
        x = ca * sq * (hx - 0.006)
        y = min(sa * sq * (hy - 0.006), TY - 0.030)
        crinkle = (
            0.022 * math.sin(a * 7.0 + t * 5.0) * (t ** 1.4)
            + 0.013 * math.cos(a * 13.0 - t * 3.0) * (t ** 1.6)
        )
        corner_peak = 0.090 * (abs(ca * sa) * 2.0) ** 1.2 * (t ** 2.0)
        flare = 1.0 + 0.06 * max(0.0, t - 0.72) / 0.28
        ring.append(bm.verts.new((x * flare + crinkle * ca, y * flare + crinkle * sa, z_base + corner_peak + crinkle * 0.5)))
    l_rings.append(ring)

for j in range(LINER_RINGS):
    v0, v1 = j / LINER_RINGS, (j + 1) / LINER_RINGS
    for i in range(LINER_SEGS):
        ni = (i + 1) % LINER_SEGS
        f = bm.faces.new((l_rings[j][i], l_rings[j][ni], l_rings[j + 1][ni], l_rings[j + 1][i]))
        u0, u1 = i / LINER_SEGS, (i + 1) / LINER_SEGS
        f.loops[0][uv_layer].uv = (u0, v0)
        f.loops[1][uv_layer].uv = (u1, v0)
        f.loops[2][uv_layer].uv = (u1, v1)
        f.loops[3][uv_layer].uv = (u0, v1)

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(liner_mesh)
bm.free()
for p in liner_mesh.polygons:
    p.use_smooth = True

LH = LW = 256
lv = np.linspace(0.0, 1.0, LH, dtype=np.float32)[:, None]
lu = np.linspace(0.0, 1.0, LW, dtype=np.float32)[None, :]
n_wax = fbm_2d(LH, LW, 10, octaves=4, seed=211)
check = (np.sin(lu * 18.0 * math.pi) * np.sin(lv * 10.0 * math.pi) > 0.25).astype(np.float32) * 0.12
cream_paper = np.array([0.94, 0.90, 0.82], dtype=np.float32)
deli_ink = np.array([0.66, 0.16, 0.14], dtype=np.float32)
liner_col = cream_paper * (1.0 - n_wax[:, :, None] * 0.08) * (1.0 - check[:, :, None]) + deli_ink * check[:, :, None]
liner_normal = height_to_normal(n_wax, strength=1.8)
liner_rough = np.clip(0.55 + 0.18 * n_wax, 0.35, 0.80)
liner_ao = np.broadcast_to(np.clip(0.78 + 0.22 * lv, 0.72, 1.0), (LH, LW)).copy()
liner_orm = np.stack([liner_ao, liner_rough, np.zeros((LH, LW), dtype=np.float32)], axis=-1)

liner_mat = build_pbr_material(
    "GreaseproofLiner",
    liner_col, liner_normal, liner_orm,
    normal_strength=0.60, coat_weight=0.14, coat_rough=0.42
)
liner_mat.use_backface_culling = False
liner_obj.data.materials.append(liner_mat)

# ---------------------------------------------------------------------------
# 5. Fully Mixed Fries + Tucked Seared Meat (Only Some Chunks Peek Out!)
# ---------------------------------------------------------------------------
fries_mesh = bpy.data.meshes.new("FriesPileMesh")
fries_obj = bpy.data.objects.new("FriesPile", fries_mesh)
bpy.context.collection.objects.link(fries_obj)

meat_mesh = bpy.data.meshes.new("SeasonedMeatMesh")
meat_obj = bpy.data.objects.new("SeasonedMeat", meat_mesh)
bpy.context.collection.objects.link(meat_obj)

bm_f = bmesh.new()
uv_f = bm_f.loops.layers.uv.verify()

bm_m = bmesh.new()
uv_m = bm_m.loops.layers.uv.verify()

# 5A. Inner fry-bed filler mound inside lower carton
BED_RINGS = 10
BED_SEGS = 28
bed_rings = []
for j in range(BED_RINGS + 1):
    rho = j / BED_RINGS
    z_m = 0.44 + 0.14 * (1.0 - rho * rho)
    hx, hy = box_inner_xy(0.48)
    ring = []
    for i in range(BED_SEGS):
        a = (i / BED_SEGS) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        sq = (abs(ca) ** 4.0 + abs(sa) ** 4.0) ** (-0.25)
        x = ca * sq * rho * (hx - 0.04)
        y = sa * sq * rho * (hy - 0.04)
        und = 0.025 * math.sin(x * 9.0 + y * 7.0)
        ring.append(bm_f.verts.new((x, y, z_m + und)))
    bed_rings.append(ring)

for j in range(BED_RINGS):
    for i in range(BED_SEGS):
        ni = (i + 1) % BED_SEGS
        f = bm_f.faces.new((bed_rings[j][i], bed_rings[j][ni], bed_rings[j + 1][ni], bed_rings[j + 1][i]))
        for loop in f.loops:
            loop[uv_f].uv = (0.5 + loop.vert.co.x * 0.35, 0.5 + loop.vert.co.y * 0.35)

rng_f = np.random.default_rng(2026)
food_surface_pts = []

CHAMFER = 0.72
FRY_PROFILE = [
    (1.0, CHAMFER), (CHAMFER, 1.0),
    (-CHAMFER, 1.0), (-1.0, CHAMFER),
    (-1.0, -CHAMFER), (-CHAMFER, -1.0),
    (CHAMFER, -1.0), (1.0, -CHAMFER),
]

def clamp_inside_carton(wp):
    if wp.z < H_BOX - 0.02:
        hx_w, hy_w = box_inner_xy(max(0.05, wp.z))
        wp.x = max(-hx_w, min(hx_w, wp.x))
        wp.y = max(-hy_w, min(hy_w, wp.y))
    else:
        lid_y_limit = TY + (wp.z - H_BOX) * math.tan(LID_ANG) - 0.055
        wp.y = min(wp.y, lid_y_limit)
    return wp

def add_crinkle_fry(center, rot_euler, length, w_half, h_half, bend, crinkle_amp, crinkle_freq, seed_u):
    segs = 14
    n_prof = len(FRY_PROFILE)
    rot_m = Euler(rot_euler, 'XYZ').to_matrix()
    ctr = Vector(center)
    rings_f = []

    for s in range(segs + 1):
        fu = s / segs
        u_local = (fu - 0.5) * length
        arch = bend * (1.0 - (2.0 * fu - 1.0) ** 2)
        taper = 1.0 - 0.14 * ((2.0 * fu - 1.0) ** 4)
        ridge = crinkle_amp * math.sin(fu * math.tau * crinkle_freq)

        spine_w = ctr + rot_m @ Vector((u_local, 0.0, arch + h_half + abs(ridge)))
        if spine_w.z > 0.50:
            food_surface_pts.append((spine_w.x, spine_w.y, spine_w.z))

        ring = []
        for px, pz in FRY_PROFILE:
            lx = u_local
            ly = px * w_half * taper + ridge * 0.35 * (1.0 if px > 0 else -1.0)
            lz = pz * h_half * taper + arch + ridge * (1.0 if pz > 0 else 0.75)
            wp = clamp_inside_carton(ctr + rot_m @ Vector((lx, ly, lz)))
            ring.append(bm_f.verts.new(wp))
        rings_f.append(ring)

    for s in range(segs):
        v0, v1 = s / segs, (s + 1) / segs
        for k in range(n_prof):
            nk = (k + 1) % n_prof
            f = bm_f.faces.new((rings_f[s][k], rings_f[s + 1][k], rings_f[s + 1][nk], rings_f[s][nk]))
            u0 = (k / n_prof + seed_u) % 1.0
            u1 = ((k + 1) / n_prof + seed_u) % 1.0
            f.loops[0][uv_f].uv = (u0, v0)
            f.loops[1][uv_f].uv = (u0, v1)
            f.loops[2][uv_f].uv = (u1, v1)
            f.loops[3][uv_f].uv = (u1, v0)

    f_start = bm_f.faces.new(list(reversed(rings_f[0])))
    for k, loop in enumerate(f_start.loops):
        ang = (k / n_prof) * math.tau
        loop[uv_f].uv = (0.5 + 0.08 * math.cos(ang), 0.04 + 0.04 * math.sin(ang))

    f_end = bm_f.faces.new(rings_f[-1])
    for k, loop in enumerate(f_end.loops):
        ang = (k / n_prof) * math.tau
        loop[uv_f].uv = (0.5 + 0.08 * math.cos(ang), 0.96 + 0.04 * math.sin(ang))

def add_mixed_meat_piece(center, idx_m, is_shard=False):
    # Compact, naturally irregular seared beef/bacon bits tucked inside the fry crevices
    rad_m = float(rng_f.uniform(0.058, 0.088)) if is_shard else float(rng_f.uniform(0.068, 0.098))
    res = bmesh.ops.create_icosphere(bm_m, subdivisions=2, radius=rad_m)
    rot_m = Euler((
        float(rng_f.uniform(0.0, math.tau)),
        float(rng_f.uniform(0.0, math.tau)),
        float(rng_f.uniform(0.0, math.tau)),
    ), 'XYZ').to_matrix()
    ctr = Vector(center)
    max_z_piece = ctr.z

    for v in res["verts"]:
        p = v.co.copy()
        d_n = (
            0.28 * math.sin(p.x * 26.0 + idx_m * 1.9) * math.cos(p.y * 22.0 - idx_m)
            + 0.14 * math.cos(p.z * 32.0 + p.x * 16.0)
        )
        if is_shard:
            p.x *= 1.55 * (1.0 + d_n)
            p.y *= 0.85 * (1.0 + d_n)
            p.z *= 0.34 * (1.0 + d_n * 0.5)
        else:
            p.x *= 1.15 * (1.0 + d_n)
            p.y *= 0.92 * (1.0 + d_n)
            p.z *= 0.66 * (1.0 + d_n * 0.7)
        wp = clamp_inside_carton(ctr + rot_m @ p)
        v.co = wp
        if wp.z > max_z_piece:
            max_z_piece = wp.z

    if max_z_piece > 0.52:
        food_surface_pts.append((ctr.x, ctr.y, max_z_piece))

# Deeply interleaved layers: most meat is buried/mixed mid-depth; upper fries weave OVER it
# so only select seared chunks peek out naturally through gaps and along the rim.
interleaved_layers = [
    # (fry_count, meat_count, fry_z_range, meat_z_range, rx_scale, ry_scale, pitch_max, fry_len_range)
    (38, 18, (0.44, 0.60), (0.44, 0.58), 0.84, 0.80, 0.30, (0.62, 0.88)),  # Deep base mix
    (44, 16, (0.58, 0.78), (0.54, 0.68), 0.80, 0.74, 0.44, (0.60, 0.92)),  # Mid mix (covered by upper fries)
    (36, 6,  (0.72, 0.92), (0.66, 0.76), 0.64, 0.58, 0.50, (0.58, 0.86)),  # Upper crown: only 6 subtle peekers
]

meat_counter = 0
for fry_cnt, meat_cnt, (fz0, fz1), (mz0, mz1), rx_s, ry_s, p_max, (lmin, lmax) in interleaved_layers:
    for m_i in range(meat_cnt):
        ang = (m_i / max(1, meat_cnt)) * math.tau + float(rng_f.uniform(-0.32, 0.32))
        rad = math.sqrt(float(rng_f.uniform(0.08, 0.95)))
        hx, hy = box_inner_xy(min((mz0 + mz1) * 0.5, H_BOX))
        mx = math.cos(ang) * rad * hx * rx_s
        my = min(math.sin(ang) * rad * hy * ry_s - 0.02, TY * 0.54)
        r_norm = math.hypot(mx / (TX + 1e-4), my / (TY + 1e-4))
        mz = float(rng_f.uniform(mz0, mz1)) + 0.11 * max(0.0, 1.0 - r_norm * r_norm)
        add_mixed_meat_piece((mx, my, mz), meat_counter, is_shard=(meat_counter % 2 == 0))
        meat_counter += 1

    for _ in range(fry_cnt):
        z = float(rng_f.uniform(fz0, fz1))
        hx, hy = box_inner_xy(min(z, H_BOX))
        cx = float(rng_f.uniform(-hx * rx_s, hx * rx_s))
        cy = float(rng_f.uniform(-hy * ry_s, hy * ry_s))
        r_norm = math.hypot(cx / (TX + 1e-4), cy / (TY + 1e-4))
        cz = z + 0.14 * max(0.0, 1.0 - r_norm * r_norm)

        add_crinkle_fry(
            (cx, cy, cz),
            (
                float(rng_f.uniform(-0.55, 0.55)),
                float(rng_f.uniform(-p_max, p_max)),
                float(rng_f.uniform(0.0, math.tau)),
            ),
            float(rng_f.uniform(lmin, lmax)),
            float(rng_f.uniform(0.050, 0.064)),
            float(rng_f.uniform(0.046, 0.058)),
            float(rng_f.uniform(-0.07, 0.07)),
            float(rng_f.uniform(0.009, 0.014)),
            float(rng_f.uniform(4.0, 5.5)),
            float(rng_f.uniform(0.0, 1.0)),
        )

# 26 Hero rim-spilling & top-weaving fries covering the crown cleanly
for i in range(26):
    ang = (i / 26.0) * math.tau + float(rng_f.uniform(-0.14, 0.14))
    rad_frac = float(rng_f.uniform(0.42, 0.84))
    cx = math.cos(ang) * TX * rad_frac
    cy = min(math.sin(ang) * TY * rad_frac, TY * 0.52)
    cz = float(rng_f.uniform(0.64, 0.88))
    add_crinkle_fry(
        (cx, cy, cz),
        (
            float(rng_f.uniform(-0.45, 0.45)),
            float(rng_f.uniform(0.16, 0.58)) * (1.0 if rng_f.random() > 0.3 else -1.0),
            ang + float(rng_f.uniform(-0.45, 0.45)),
        ),
        float(rng_f.uniform(0.64, 0.90)),
        float(rng_f.uniform(0.052, 0.064)),
        float(rng_f.uniform(0.046, 0.056)),
        float(rng_f.uniform(-0.075, 0.075)),
        float(rng_f.uniform(0.010, 0.015)),
        float(rng_f.uniform(4.2, 5.6)),
        float(rng_f.uniform(0.0, 1.0)),
    )

bmesh.ops.recalc_face_normals(bm_f, faces=bm_f.faces)
bm_f.to_mesh(fries_mesh)
bm_f.free()
for p in fries_mesh.polygons:
    p.use_smooth = True

for f in bm_m.faces:
    for loop in f.loops:
        co = loop.vert.co
        loop[uv_m].uv = ((co.x * 1.9 + co.z * 0.7) % 1.0, (co.y * 1.9 + co.z * 0.5) % 1.0)
bmesh.ops.recalc_face_normals(bm_m, faces=bm_m.faces)
bm_m.to_mesh(meat_mesh)
bm_m.free()
for p in meat_mesh.polygons:
    p.use_smooth = True

# Crispy Golden Fries PBR Maps
FH = FW = 512
fv = np.linspace(0.0, 1.0, FH, dtype=np.float32)[:, None]
fu = np.linspace(0.0, 1.0, FW, dtype=np.float32)[None, :]

n_fry = fbm_2d(FH, FW, 10, octaves=4, seed=301)
n_blister = fbm_2d(FH, FW, 48, octaves=3, seed=313)
n_salt = value_noise_2d(FH, FW, 128, 128, seed=331)

edge_crisp = np.abs(np.cos(fu * math.tau * 2.0)) ** 3.0
tip_crisp = smoothstep(0.30, 0.0, fv) + smoothstep(0.70, 1.0, fv)
ridge_toast = 0.5 + 0.5 * np.sin(fv * math.tau * 4.8)

fry_gold = np.array([0.94, 0.74, 0.27], dtype=np.float32)
fry_light = np.array([0.98, 0.85, 0.44], dtype=np.float32)
fry_toasted = np.array([0.75, 0.43, 0.12], dtype=np.float32)
paprika_fleck = np.array([0.62, 0.18, 0.06], dtype=np.float32)
salt_col = np.array([0.99, 0.98, 0.94], dtype=np.float32)

fry_col = fry_gold * (1.0 - n_fry[:, :, None] * 0.55) + fry_light * (n_fry[:, :, None] * 0.55)
crisp_mask = np.clip(edge_crisp * 0.34 + tip_crisp * 0.46 + ridge_toast * 0.18 + smoothstep(0.60, 0.84, n_blister) * 0.30, 0.0, 0.84)
fry_col = fry_col * (1.0 - crisp_mask[:, :, None]) + fry_toasted * crisp_mask[:, :, None]
spice = smoothstep(0.86, 0.96, n_blister)[:, :, None]
fry_col = fry_col * (1.0 - spice * 0.45) + paprika_fleck * (spice * 0.45)
salt_grain = smoothstep(0.93, 0.985, n_salt)[:, :, None]
fry_col = fry_col * (1.0 - salt_grain * 0.55) + salt_col * (salt_grain * 0.55)

fry_height = n_blister * 0.55 + n_fry * 0.25 + ridge_toast * 0.15 + salt_grain[:, :, 0] * 0.35
fry_normal = height_to_normal(fry_height, strength=2.6)
fry_rough = np.clip(0.44 + 0.24 * n_blister - 0.12 * edge_crisp, 0.26, 0.74)
fry_ao = np.clip(0.84 + 0.16 * n_fry, 0.72, 1.0)
fry_orm = np.stack([fry_ao, fry_rough, np.zeros((FH, FW), dtype=np.float32)], axis=-1)

fries_mat = build_pbr_material(
    "CrispyGoldenFries",
    fry_col, fry_normal, fry_orm,
    normal_strength=0.95, coat_weight=0.24, coat_rough=0.26
)
fries_obj.data.materials.append(fries_mat)

# Roasted Smoky Beef / Crispy Bacon PBR Maps (deep savory brown, not bright red)
MH = MW = 256
n_meat = fbm_2d(MH, MW, 10, octaves=4, seed=509)
n_char = fbm_2d(MH, MW, 32, octaves=3, seed=521)
meat_deep = np.array([0.27, 0.13, 0.075], dtype=np.float32)
meat_warm = np.array([0.46, 0.25, 0.14], dtype=np.float32)
meat_char = np.array([0.13, 0.065, 0.042], dtype=np.float32)

meat_col = meat_deep * (1.0 - n_meat[:, :, None]) + meat_warm * n_meat[:, :, None]
char_m = smoothstep(0.66, 0.86, n_char)[:, :, None]
meat_col = meat_col * (1.0 - char_m * 0.55) + meat_char * (char_m * 0.55)
meat_normal = height_to_normal(n_char * 0.65 + n_meat * 0.35, strength=2.4)
meat_rough = np.clip(0.24 + 0.20 * n_char, 0.16, 0.48)
meat_ao = np.clip(0.76 + 0.24 * n_meat, 0.66, 1.0)
meat_orm = np.stack([meat_ao, meat_rough, np.zeros((MH, MW), dtype=np.float32)], axis=-1)

meat_mat = build_pbr_material(
    "SeasonedCrispyMeat",
    meat_col, meat_normal, meat_orm,
    normal_strength=0.90, coat_weight=0.65, coat_rough=0.14
)
meat_obj.data.materials.append(meat_mat)

fries_meat_bvh = build_bvh([fries_mesh, meat_mesh])

# ---------------------------------------------------------------------------
# 6. Melted Cheddar Cheese Draped Into Valleys Between Fries & Mixed Meat
# ---------------------------------------------------------------------------
food_pts_np = np.array(food_surface_pts, dtype=np.float32) if food_surface_pts else np.array([[0.0, 0.0, 0.85]], dtype=np.float32)

def food_envelope_z(x, y):
    dx = food_pts_np[:, 0] - x
    dy = food_pts_np[:, 1] - y
    d2 = dx * dx + dy * dy
    tops = food_pts_np[:, 2] - (d2 / (0.21 ** 2)) * 0.28
    temp = 0.032
    m = float(np.max(tops))
    acc = float(np.sum(np.exp(np.clip((tops - m) / temp, -20.0, 0.0))))
    return max(0.56, min(1.12, m + temp * math.log(max(acc, 1e-8))))

cheese_mesh = bpy.data.meshes.new("CheeseMeltMesh")
cheese_obj = bpy.data.objects.new("CheeseMelt", cheese_mesh)
bpy.context.collection.objects.link(cheese_obj)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()

CH_SEGS = 72
CH_RINGS = 20
c_rings = []
for j in range(CH_RINGS + 1):
    t = j / CH_RINGS
    ring = []
    for i in range(CH_SEGS):
        a = (i / CH_SEGS) * math.tau
        lobe = (
            1.0
            + 0.28 * math.sin(a * 3.0 + 0.7)
            + 0.20 * math.cos(a * 5.0 - 0.4)
            + 0.11 * math.sin(a * 7.0 + 1.9)
        )
        x = math.cos(a) * t * 0.62 * lobe
        y = math.sin(a) * t * 0.46 * lobe - 0.02
        hx, hy = box_inner_xy(H_BOX)
        x = max(-hx + 0.06, min(hx - 0.06, x))
        y = max(-hy + 0.06, min(hy - 0.08, y))
        z_env = food_envelope_z(x, y)
        z_ray, _, hit = raycast_down(fries_meat_bvh, x, y, z_env)
        z_base = 0.50 * z_env + 0.50 * (z_ray if hit else z_env)
        edge_sag = 0.095 * (t ** 2.6)
        z = z_base + 0.008 * (1.0 - t * 0.6) - edge_sag
        ring.append(bm.verts.new((x, y, z)))
    c_rings.append(ring)

for j in range(CH_RINGS):
    for i in range(CH_SEGS):
        ni = (i + 1) % CH_SEGS
        f = bm.faces.new((c_rings[j][i], c_rings[j + 1][i], c_rings[j + 1][ni], c_rings[j][ni]))
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (0.5 + co.x * 0.65, 0.5 + co.y * 0.65)

bm.normal_update()
for f in bm.faces:
    if f.normal.z < 0.0:
        f.normal_flip()
bm.to_mesh(cheese_mesh)
bm.free()
for p in cheese_mesh.polygons:
    p.use_smooth = True

CMH = CMW = 256
n_ch = fbm_2d(CMH, CMW, 8, octaves=4, seed=401)
n_ch_fine = fbm_2d(CMH, CMW, 28, octaves=2, seed=419)
ch_base = np.array([1.00, 0.70, 0.13], dtype=np.float32)
ch_deep = np.array([0.94, 0.52, 0.06], dtype=np.float32)
ch_hi = np.array([1.00, 0.85, 0.34], dtype=np.float32)

ch_col = ch_base * (1.0 - n_ch[:, :, None] * 0.48) + ch_deep * (n_ch[:, :, None] * 0.48)
ch_col = ch_col * (1.0 - smoothstep(0.64, 0.88, n_ch_fine)[:, :, None] * 0.32) + ch_hi * (smoothstep(0.64, 0.88, n_ch_fine)[:, :, None] * 0.32)
ch_normal = height_to_normal(n_ch * 0.7 + n_ch_fine * 0.3, strength=1.15)
ch_rough = np.clip(0.16 + 0.14 * n_ch_fine, 0.10, 0.34)
ch_ao = np.clip(0.88 + 0.12 * n_ch, 0.78, 1.0)
ch_orm = np.stack([ch_ao, ch_rough, np.zeros((CMH, CMW), dtype=np.float32)], axis=-1)

cheese_mat = build_pbr_material(
    "MeltedCheddarCheese",
    ch_col, ch_normal, ch_orm,
    normal_strength=0.45, coat_weight=0.95, coat_rough=0.08
)
cheese_mat.use_backface_culling = False
cheese_obj.data.materials.append(cheese_mat)

base_food_bvh = build_bvh([fries_mesh, meat_mesh, cheese_mesh])

# ---------------------------------------------------------------------------
# 7. Pickled Jalapeno Slices (Hollow Olive-Green Rings + Seeds)
# ---------------------------------------------------------------------------
jala_mesh = bpy.data.meshes.new("JalapenoSlicesMesh")
jala_obj = bpy.data.objects.new("JalapenoSlices", jala_mesh)
bpy.context.collection.objects.link(jala_obj)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()
UP_Z = Vector((0.0, 0.0, 1.0))

def add_jalapeno_ring(bm_ref, uv_ref, center, normal, radius, thickness, yaw):
    segs = 22
    r_out = radius
    r_in = radius * 0.46
    align_q = UP_Z.rotation_difference(normal)
    spin_q = Quaternion(UP_Z, yaw)
    rot_m = (align_q @ spin_q).to_matrix()
    ctr = Vector(center)

    ob, ot, it, ib = [], [], [], []
    for i in range(segs):
        a = (i / segs) * math.tau
        scallop = 1.0 + 0.075 * math.sin(a * 3.0 + 0.4) + 0.035 * math.cos(a * 5.0)
        wave_z = 0.004 * math.sin(a * 2.0)
        ca, sa = math.cos(a), math.sin(a)
        ob.append(bm_ref.verts.new(ctr + rot_m @ Vector((ca * r_out * scallop, sa * r_out * scallop, wave_z))))
        ot.append(bm_ref.verts.new(ctr + rot_m @ Vector((ca * r_out * scallop, sa * r_out * scallop, thickness + wave_z))))
        it.append(bm_ref.verts.new(ctr + rot_m @ Vector((ca * r_in * (0.95 + 0.1 * math.cos(a * 3.0)), sa * r_in * (0.95 + 0.1 * math.cos(a * 3.0)), thickness * 0.92 + wave_z))))
        ib.append(bm_ref.verts.new(ctr + rot_m @ Vector((ca * r_in * (0.95 + 0.1 * math.cos(a * 3.0)), sa * r_in * (0.95 + 0.1 * math.cos(a * 3.0)), wave_z + 0.002))))

    for i in range(segs):
        ni = (i + 1) % segs
        u0, u1 = i / segs, (i + 1) / segs
        for verts_q, v_lo, v_hi in (
            ((ob[i], ob[ni], ot[ni], ot[i]), 0.04, 0.28),
            ((ot[i], ot[ni], it[ni], it[i]), 0.36, 0.70),
            ((it[i], it[ni], ib[ni], ib[i]), 0.74, 0.85),
            ((ib[i], ib[ni], ob[ni], ob[i]), 0.65, 0.36),
        ):
            f = bm_ref.faces.new(verts_q)
            f.loops[0][uv_ref].uv = (u0, v_lo)
            f.loops[1][uv_ref].uv = (u1, v_lo)
            f.loops[2][uv_ref].uv = (u1, v_hi)
            f.loops[3][uv_ref].uv = (u0, v_hi)

    for k in range(4):
        sa = (k / 4.0) * math.tau + 0.35
        sr = r_in * 0.72
        res_s = bmesh.ops.create_icosphere(bm_ref, subdivisions=1, radius=radius * 0.14)
        seed_ctr = ctr + rot_m @ Vector((math.cos(sa) * sr, math.sin(sa) * sr, thickness * 0.55))
        for v in res_s["verts"]:
            p = v.co.copy()
            p.x *= 1.35
            p.z *= 0.45
            v.co = seed_ctr + rot_m @ p
        for f in set(f for v in res_s["verts"] for f in v.link_faces):
            for loop in f.loops:
                loop[uv_ref].uv = (0.5, 0.94)

jala_coords = [
    (-0.46, -0.18), (-0.18, -0.30), (0.20, -0.26), (0.48, -0.10),
    (-0.36, 0.14), (-0.06, 0.04), (0.26, 0.10), (0.44, 0.24),
    (-0.14, 0.28), (0.12, 0.30), (-0.54, 0.02), (0.04, -0.14),
]
for jx, jy in jala_coords:
    jz, jn, _ = raycast_down(base_food_bvh, jx, jy, food_envelope_z(jx, jy))
    add_jalapeno_ring(
        bm, uv_layer,
        (jx, jy, jz + 0.008),
        jn,
        radius=float(rng_f.uniform(0.088, 0.112)),
        thickness=float(rng_f.uniform(0.024, 0.032)),
        yaw=float(rng_f.uniform(0.0, math.tau)),
    )

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(jala_mesh)
bm.free()
for p in jala_mesh.polygons:
    p.use_smooth = True

JH = JW = 256
jv = np.linspace(0.0, 1.0, JH, dtype=np.float32)[:, None]
n_jal = fbm_2d(JH, JW, 12, octaves=3, seed=601)
jal_skin = np.array([0.21, 0.30, 0.07], dtype=np.float32)
jal_flesh = np.array([0.36, 0.45, 0.14], dtype=np.float32)
jal_pith = np.array([0.66, 0.69, 0.34], dtype=np.float32)
jal_seed = np.array([0.92, 0.87, 0.62], dtype=np.float32)

m_skin = 1.0 - smoothstep(0.28, 0.35, jv)
m_flesh = smoothstep(0.28, 0.35, jv) * (1.0 - smoothstep(0.68, 0.74, jv))
m_pith = smoothstep(0.68, 0.74, jv) * (1.0 - smoothstep(0.85, 0.90, jv))
m_seed = smoothstep(0.85, 0.90, jv)
jal_col = (
    jal_skin * m_skin[:, :, None]
    + jal_flesh * m_flesh[:, :, None]
    + jal_pith * m_pith[:, :, None]
    + jal_seed * m_seed[:, :, None]
)
jal_col = jal_col * (0.88 + 0.22 * n_jal[:, :, None])
jal_normal = height_to_normal(n_jal, strength=1.5)
jal_rough = np.clip(0.20 + 0.15 * n_jal, 0.12, 0.40)
jal_ao = np.clip(0.84 + 0.16 * n_jal, 0.74, 1.0)
jal_orm = np.stack([jal_ao, jal_rough, np.zeros((JH, JW), dtype=np.float32)], axis=-1)

jala_mat = build_pbr_material(
    "PickledJalapeno",
    jal_col, jal_normal, jal_orm,
    normal_strength=0.60, coat_weight=0.85, coat_rough=0.10
)
jala_obj.data.materials.append(jala_mat)

# ---------------------------------------------------------------------------
# 8. Hollow Scallion Rings + Subtle Diced Tomatoes & Purple-White Onions
# ---------------------------------------------------------------------------
scal_mesh = bpy.data.meshes.new("ScallionRingsMesh")
scal_obj = bpy.data.objects.new("ScallionRings", scal_mesh)
bpy.context.collection.objects.link(scal_obj)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()

for idx_s in range(44):
    ang = (idx_s / 44.0) * math.tau + float(rng_f.uniform(-0.25, 0.25))
    rad = math.sqrt(float(rng_f.uniform(0.02, 0.94)))
    sx = math.cos(ang) * rad * 0.68
    sy = math.sin(ang) * rad * 0.50 - 0.02
    sz, sn, _ = raycast_down(base_food_bvh, sx, sy, food_envelope_z(sx, sy))

    r_o = float(rng_f.uniform(0.028, 0.042))
    r_i = r_o * 0.62
    h_s = float(rng_f.uniform(0.022, 0.042))
    tilt_e = Euler((float(rng_f.uniform(-0.7, 0.7)), float(rng_f.uniform(-0.7, 0.7)), float(rng_f.uniform(0, math.tau))), 'XYZ')
    rot_m = (UP_Z.rotation_difference(sn) @ tilt_e.to_quaternion()).to_matrix()
    ctr = Vector((sx, sy, sz + 0.014))

    s_segs = 10
    ob, ot, it, ib = [], [], [], []
    for k in range(s_segs):
        a = (k / s_segs) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        slant = 0.006 * ca
        ob.append(bm.verts.new(ctr + rot_m @ Vector((ca * r_o, sa * r_o, 0.0))))
        ot.append(bm.verts.new(ctr + rot_m @ Vector((ca * r_o, sa * r_o, h_s + slant))))
        it.append(bm.verts.new(ctr + rot_m @ Vector((ca * r_i, sa * r_i, h_s + slant))))
        ib.append(bm.verts.new(ctr + rot_m @ Vector((ca * r_i, sa * r_i, 0.0))))

    for k in range(s_segs):
        nk = (k + 1) % s_segs
        u0, u1 = k / s_segs, (k + 1) / s_segs
        for verts_q, v_lo, v_hi in (
            ((ob[k], ob[nk], ot[nk], ot[k]), 0.06, 0.45),
            ((ot[k], ot[nk], it[nk], it[k]), 0.52, 0.78),
            ((it[k], it[nk], ib[nk], ib[k]), 0.80, 0.96),
            ((ib[k], ib[nk], ob[nk], ob[k]), 0.52, 0.78),
        ):
            f = bm.faces.new(verts_q)
            f.loops[0][uv_layer].uv = (u0, v_lo)
            f.loops[1][uv_layer].uv = (u1, v_lo)
            f.loops[2][uv_layer].uv = (u1, v_hi)
            f.loops[3][uv_layer].uv = (u0, v_hi)

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(scal_mesh)
bm.free()
for p in scal_mesh.polygons:
    p.use_smooth = True

SH_S = SW_S = 128
sv_s = np.linspace(0.0, 1.0, SH_S, dtype=np.float32)[:, None]
n_sc = fbm_2d(SH_S, SW_S, 8, octaves=3, seed=701)
sc_outer = np.array([0.14, 0.52, 0.14], dtype=np.float32)
sc_cut = np.array([0.46, 0.78, 0.30], dtype=np.float32)
sc_inner = np.array([0.84, 0.94, 0.74], dtype=np.float32)

sc_col = (
    sc_outer * (1.0 - smoothstep(0.45, 0.52, sv_s))[:, :, None]
    + sc_cut * (smoothstep(0.45, 0.52, sv_s) * (1.0 - smoothstep(0.76, 0.82, sv_s)))[:, :, None]
    + sc_inner * smoothstep(0.76, 0.82, sv_s)[:, :, None]
)
sc_col = sc_col * (0.90 + 0.18 * n_sc[:, :, None])
sc_normal = height_to_normal(n_sc, strength=1.2)
sc_rough = np.clip(0.28 + 0.14 * n_sc, 0.18, 0.45)
sc_ao = np.ones((SH_S, SW_S), dtype=np.float32) * 0.92
sc_orm = np.stack([sc_ao, sc_rough, np.zeros((SH_S, SW_S), dtype=np.float32)], axis=-1)

scal_mat = build_pbr_material(
    "FreshScallions",
    sc_col, sc_normal, sc_orm,
    normal_strength=0.45, coat_weight=0.55, coat_rough=0.18
)
scal_obj.data.materials.append(scal_mat)

pico_mesh = bpy.data.meshes.new("PicoDiceMesh")
pico_obj = bpy.data.objects.new("PicoDice", pico_mesh)
bpy.context.collection.objects.link(pico_obj)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()

# 12 delicate coral-red diced tomato cubes nestled into cheese pockets
for idx_t in range(12):
    ang = (idx_t / 12.0) * math.tau + float(rng_f.uniform(-0.32, 0.32))
    rad = math.sqrt(float(rng_f.uniform(0.08, 0.88)))
    tx = math.cos(ang) * rad * 0.62
    ty = math.sin(ang) * rad * 0.46 - 0.02
    tz, tn, _ = raycast_down(base_food_bvh, tx, ty, food_envelope_z(tx, ty))

    before_verts = set(bm.verts)
    res = bmesh.ops.create_cube(bm, size=1.0)
    edges_c = list(set(e for v in res["verts"] for e in v.link_edges))
    bmesh.ops.bevel(bm, geom=edges_c, offset=0.18, segments=1, affect='EDGES')
    verts_t = [v for v in bm.verts if v not in before_verts]
    sx_t = float(rng_f.uniform(0.042, 0.062))
    sy_t = float(rng_f.uniform(0.038, 0.056))
    sz_t = float(rng_f.uniform(0.028, 0.042))
    rot_t = (UP_Z.rotation_difference(tn) @ Quaternion(UP_Z, float(rng_f.uniform(0, math.tau)))).to_matrix()
    ctr_t = Vector((tx, ty, tz + sz_t * 0.36))
    for v in verts_t:
        v.co = ctr_t + rot_t @ Vector((v.co.x * sx_t, v.co.y * sy_t, v.co.z * sz_t))
    for f in set(f for v in verts_t for f in v.link_faces):
        for loop in f.loops:
            loop[uv_layer].uv = (0.24, 0.50)

# 18 crisp two-tone purple-white red onion dice
for idx_o in range(18):
    ang = (idx_o / 18.0) * math.tau + float(rng_f.uniform(-0.28, 0.28))
    rad = math.sqrt(float(rng_f.uniform(0.06, 0.90)))
    ox = math.cos(ang) * rad * 0.64
    oy = math.sin(ang) * rad * 0.48 - 0.02
    oz, on, _ = raycast_down(base_food_bvh, ox, oy, food_envelope_z(ox, oy))

    res = bmesh.ops.create_cube(bm, size=1.0)
    verts_o = res["verts"]
    faces_o = list(set(f for v in verts_o for f in v.link_faces))
    sx_o = float(rng_f.uniform(0.046, 0.068))
    sy_o = float(rng_f.uniform(0.040, 0.060))
    sz_o = float(rng_f.uniform(0.016, 0.024))
    rot_o = (UP_Z.rotation_difference(on) @ Quaternion(UP_Z, float(rng_f.uniform(0, math.tau)))).to_matrix()
    ctr_o = Vector((ox, oy, oz + sz_o * 0.5))
    for f in faces_o:
        u_val = 0.88 if f.normal.z > 0.5 else 0.62
        for loop in f.loops:
            loop[uv_layer].uv = (u_val, 0.50)
    for v in verts_o:
        v.co = ctr_o + rot_o @ Vector((v.co.x * sx_o, v.co.y * sy_o, v.co.z * sz_o))

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(pico_mesh)
bm.free()

PH_P = PW_P = 128
pu_p = np.linspace(0.0, 1.0, PW_P, dtype=np.float32)[None, :]
n_pi = fbm_2d(PH_P, PW_P, 10, octaves=3, seed=733)
tom_col = np.array([0.92, 0.24, 0.16], dtype=np.float32)
oni_white = np.array([0.95, 0.91, 0.94], dtype=np.float32)
oni_purple = np.array([0.46, 0.05, 0.30], dtype=np.float32)

m_tom = 1.0 - smoothstep(0.48, 0.52, pu_p)
m_ow = smoothstep(0.48, 0.52, pu_p) * (1.0 - smoothstep(0.74, 0.78, pu_p))
m_op = smoothstep(0.74, 0.78, pu_p)
pico_col = (
    tom_col * m_tom[:, :, None]
    + oni_white * m_ow[:, :, None]
    + oni_purple * m_op[:, :, None]
)
pico_col = pico_col * (0.92 + 0.14 * n_pi[:, :, None])
pico_normal = height_to_normal(n_pi, strength=1.1)
pico_rough = np.clip(0.18 + 0.12 * n_pi, 0.12, 0.36)
pico_ao = np.ones((PH_P, PW_P), dtype=np.float32) * 0.94
pico_orm = np.stack([pico_ao, pico_rough, np.zeros((PH_P, PW_P), dtype=np.float32)], axis=-1)

pico_mat = build_pbr_material(
    "FreshPicoToppings",
    pico_col, pico_normal, pico_orm,
    normal_strength=0.40, coat_weight=0.88, coat_rough=0.08
)
pico_obj.data.materials.append(pico_mat)

# ---------------------------------------------------------------------------
# 9. Opposite-Sweeping Cursive Zigzag-Swirl Red & White Sauces (BVH-Draped)
# ---------------------------------------------------------------------------
def create_zigzag_swirl_sauce(
    name,
    bvh_under,
    angle_deg,
    reverse_sweep,
    span_u,
    span_v,
    turns,
    loop_amp,
    swirl_amp,
    phase_offset,
    radius_xy,
    radius_z,
    lift_z,
    seed,
):
    rad_a = math.radians(angle_deg)
    ca, sa = math.cos(rad_a), math.sin(rad_a)
    hx, hy = box_inner_xy(H_BOX)

    N_SAMPLES = 240
    xy_pts = []
    for i in range(N_SAMPLES):
        s = i / (N_SAMPLES - 1)
        s_dir = (1.0 - s) if reverse_sweep else s
        theta = s * turns * math.pi + phase_offset

        env = 0.62 + 0.38 * math.sin(s * math.pi) ** 0.72
        u = (s_dir - 0.5) * span_u + loop_amp * math.sin(2.0 * theta) * (0.75 + 0.25 * env)
        v = (
            env * (span_v * 0.5) * math.sin(theta)
            + swirl_amp * math.sin(s * math.tau + phase_offset)
        )

        x = u * ca - v * sa
        y = u * sa + v * ca - 0.02
        x = max(-hx + 0.055, min(hx - 0.055, x))
        y = max(-hy + 0.055, min(hy - 0.070, y))
        xy_pts.append(Vector((x, y, 0.0)))

    raw_z = []
    for pt in xy_pts:
        z_hit, _, hit = raycast_down(bvh_under, pt.x, pt.y, food_envelope_z(pt.x, pt.y))
        raw_z.append(z_hit if hit else food_envelope_z(pt.x, pt.y))

    raw_np = np.array(raw_z, dtype=np.float32)
    kernel = np.array([0.10, 0.20, 0.40, 0.20, 0.10], dtype=np.float32)
    padded = np.pad(raw_np, (2, 2), mode='edge')
    smooth_z = np.convolve(padded, kernel, mode='valid')
    final_z = np.minimum(np.maximum(raw_np, smooth_z), raw_np + 0.042) + lift_z

    spine = [Vector((xy_pts[i].x, xy_pts[i].y, float(final_z[i]))) for i in range(N_SAMPLES)]

    m_sauce = bpy.data.meshes.new(f"{name}Mesh")
    obj_sauce = bpy.data.objects.new(name, m_sauce)
    bpy.context.collection.objects.link(obj_sauce)

    bm_s = bmesh.new()
    uv_s = bm_s.loops.layers.uv.verify()
    RAD_SEGS = 8
    s_rings = []

    for i in range(N_SAMPLES):
        t_u = i / (N_SAMPLES - 1)
        end_taper = max(0.18, math.sqrt(max(0.0, min(1.0, t_u / 0.03, (1.0 - t_u) / 0.03))))
        pulse = 0.86 + 0.28 * (0.5 + 0.5 * math.sin(t_u * 44.0 + seed))
        rw = radius_xy * end_taper * pulse
        rh = radius_z * end_taper * pulse

        p_prev = spine[max(0, i - 1)]
        p_next = spine[min(N_SAMPLES - 1, i + 1)]
        tang = p_next - p_prev
        if tang.length < 1e-6:
            tang = Vector((1.0, 0.0, 0.0))
        else:
            tang.normalize()

        side_v = Vector((-tang.y, tang.x, 0.0))
        if side_v.length < 1e-5:
            side_v = Vector((1.0, 0.0, 0.0))
        else:
            side_v.normalize()
        up_v = tang.cross(side_v)
        if up_v.length < 1e-5:
            up_v = Vector((0.0, 0.0, 1.0))
        else:
            up_v.normalize()
        if up_v.z < 0.0:
            up_v = -up_v

        ring = []
        for k in range(RAD_SEGS):
            ph = (k / RAD_SEGS) * math.tau
            cph, sph = math.cos(ph), math.sin(ph)
            z_mul = rh * (1.0 if sph >= 0.0 else 0.50)
            v_pos = spine[i] + side_v * (cph * rw) + up_v * (sph * z_mul)
            ring.append(bm_s.verts.new(v_pos))
        s_rings.append(ring)

    for i in range(N_SAMPLES - 1):
        v0, v1 = i / (N_SAMPLES - 1), (i + 1) / (N_SAMPLES - 1)
        for k in range(RAD_SEGS):
            nk = (k + 1) % RAD_SEGS
            f = bm_s.faces.new((s_rings[i][k], s_rings[i + 1][k], s_rings[i + 1][nk], s_rings[i][nk]))
            u0, u1 = k / RAD_SEGS, (k + 1) / RAD_SEGS
            f.loops[0][uv_s].uv = (u0, v0)
            f.loops[1][uv_s].uv = (u0, v1)
            f.loops[2][uv_s].uv = (u1, v1)
            f.loops[3][uv_s].uv = (u1, v0)

    bm_s.faces.new(list(reversed(s_rings[0])))
    bm_s.faces.new(s_rings[-1])

    bmesh.ops.recalc_face_normals(bm_s, faces=bm_s.faces)
    bm_s.to_mesh(m_sauce)
    bm_s.free()
    for p in m_sauce.polygons:
        p.use_smooth = True
    return obj_sauce, m_sauce

loaded_bvh = build_bvh([fries_mesh, meat_mesh, cheese_mesh, jala_mesh, scal_mesh, pico_mesh])

# 9A. RED SAUCE ZIGZAG SWIRLS (Glossy Spicy Chili / Sriracha) — Sweeps at -38 deg
red_sauce_obj, red_sauce_mesh = create_zigzag_swirl_sauce(
    "RedSauceDrizzle",
    bvh_under=loaded_bvh,
    angle_deg=-38.0,
    reverse_sweep=True,
    span_u=1.18,
    span_v=0.86,
    turns=5.5,
    loop_amp=0.056,
    swirl_amp=0.075,
    phase_offset=0.45,
    radius_xy=0.027,
    radius_z=0.017,
    lift_z=0.014,
    seed=811,
)

RS_H = RS_W = 128
n_rs = fbm_2d(RS_H, RS_W, 8, octaves=3, seed=813)
rs_base = np.array([0.86, 0.08, 0.06], dtype=np.float32)
rs_deep = np.array([0.64, 0.03, 0.02], dtype=np.float32)
rs_col = rs_base * (1.0 - n_rs[:, :, None] * 0.35) + rs_deep * (n_rs[:, :, None] * 0.35)
rs_normal = height_to_normal(n_rs, strength=0.6)
rs_rough = np.clip(0.10 + 0.08 * n_rs, 0.06, 0.22)
rs_ao = np.ones((RS_H, RS_W), dtype=np.float32) * 0.96
rs_orm = np.stack([rs_ao, rs_rough, np.zeros((RS_H, RS_W), dtype=np.float32)], axis=-1)

red_sauce_mat = build_pbr_material(
    "GlossyRedChiliSauce",
    rs_col, rs_normal, rs_orm,
    normal_strength=0.25, coat_weight=0.98, coat_rough=0.05
)
red_sauce_obj.data.materials.append(red_sauce_mat)

loaded_with_red_bvh = build_bvh([fries_mesh, meat_mesh, cheese_mesh, jala_mesh, scal_mesh, pico_mesh, red_sauce_mesh])

# 9B. WHITE SAUCE ZIGZAG SWIRLS (Creamy Garlic Mayo / Crema) — Sweeps opposite at +38 deg
white_sauce_obj, white_sauce_mesh = create_zigzag_swirl_sauce(
    "WhiteSauceDrizzle",
    bvh_under=loaded_with_red_bvh,
    angle_deg=38.0,
    reverse_sweep=False,
    span_u=1.22,
    span_v=0.90,
    turns=6.0,
    loop_amp=0.058,
    swirl_amp=0.080,
    phase_offset=1.85,
    radius_xy=0.027,
    radius_z=0.017,
    lift_z=0.017,
    seed=907,
)

WS_H = WS_W = 128
n_ws = fbm_2d(WS_H, WS_W, 8, octaves=3, seed=911)
ws_base = np.array([0.99, 0.985, 0.95], dtype=np.float32)
ws_warm = np.array([0.95, 0.92, 0.85], dtype=np.float32)
ws_col = ws_base * (1.0 - n_ws[:, :, None] * 0.22) + ws_warm * (n_ws[:, :, None] * 0.22)
ws_normal = height_to_normal(n_ws, strength=0.5)
ws_rough = np.clip(0.12 + 0.08 * n_ws, 0.07, 0.24)
ws_ao = np.ones((WS_H, WS_W), dtype=np.float32) * 0.98
ws_orm = np.stack([ws_ao, ws_rough, np.zeros((WS_H, WS_W), dtype=np.float32)], axis=-1)

white_sauce_mat = build_pbr_material(
    "CreamyWhiteCremaSauce",
    ws_col, ws_normal, ws_orm,
    normal_strength=0.22, coat_weight=0.95, coat_rough=0.06
)
white_sauce_obj.data.materials.append(white_sauce_mat)

# ---------------------------------------------------------------------------
# 10. Root Group, Exact Anchors & Physics Metadata
# ---------------------------------------------------------------------------
max_food_z = max(float(np.max(food_pts_np[:, 2])), 0.98)

root = bpy.data.objects.new("LoadedFriesBoxRoot", None)
bpy.context.collection.objects.link(root)

root["physics_mass"] = 1.15
root["physics_restitution"] = 0.24
root["physics_friction"] = 0.68
root["physics_collider_radius"] = 1.14
root["box_rim_z"] = H_BOX
root["food_crown_z"] = max_food_z

for child in (
    kraft_obj,
    liner_obj,
    fries_obj,
    meat_obj,
    cheese_obj,
    jala_obj,
    scal_obj,
    pico_obj,
    red_sauce_obj,
    white_sauce_obj,
):
    child.parent = root

def add_anchor(name, loc, rot=(0.0, 0.0, 0.0)):
    empty = bpy.data.objects.new(name, None)
    empty.location = loc
    empty.rotation_euler = rot
    empty.parent = root
    bpy.context.collection.objects.link(empty)
    return empty

add_anchor("Anchor_Flag", (0.12, -0.06, max_food_z - 0.34), (0.02, 0.05, 0.0))
add_anchor("Anchor_Garnish", (0.0, -0.02, max_food_z))
add_anchor("Anchor_Steam", (0.0, -0.04, max_food_z + 0.10))

# ---------------------------------------------------------------------------
# 11. Export GLB (Tangents, Packed PNG PBR Textures, Draco & Extras)
# ---------------------------------------------------------------------------
output_path = r"C:\Projects\topas-next\public\models\loaded-fries-box.glb"
bpy.ops.export_scene.gltf(
    filepath=output_path,
    export_format='GLB',
    export_apply=True,
    export_normals=True,
    export_texcoords=True,
    export_tangents=True,
    export_extras=True,
    export_image_format='AUTO',
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
)
print("Perfected Loaded Fries Takeout Box V3 GLB exported:", output_path)