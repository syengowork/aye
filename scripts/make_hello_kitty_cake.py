import math
import os
import struct
import tempfile
import zlib
import bpy  # type: ignore
import bmesh  # type: ignore
import numpy as np  # type: ignore
from mathutils import Euler, Quaternion, Vector  # type: ignore

# ---------------------------------------------------------------------------
# 1. Clean scene
# ---------------------------------------------------------------------------
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for block in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.node_groups):
    for item in list(block):
        block.remove(item)

# ---------------------------------------------------------------------------
# 2. Vectorized PBR texture & SDF drawing helpers + deterministic PNG packing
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

# 2D SDF primitives for crisp vector-grade Hello Kitty & Butterfly artwork
def sd_ellipse(x, y, cx, cy, rx, ry, angle_deg=0.0):
    dx = x - cx
    dy = y - cy
    if abs(angle_deg) > 1e-5:
        rad = math.radians(-angle_deg)
        c, s = math.cos(rad), math.sin(rad)
        dx, dy = dx * c - dy * s, dx * s + dy * c
    k0 = np.sqrt((dx / rx) ** 2 + (dy / ry) ** 2 + 1e-12)
    return (k0 - 1.0) * min(rx, ry)

def sd_capsule(x, y, ax, ay, bx, by, r):
    pax, pay = x - ax, y - ay
    bax, bay = bx - ax, by - ay
    denom = bax * bax + bay * bay + 1e-12
    h = np.clip((pax * bax + pay * bay) / denom, 0.0, 1.0)
    return np.sqrt((pax - bax * h) ** 2 + (pay - bay * h) ** 2 + 1e-12) - r

def sd_triangle_rounded(x, y, ax, ay, bx, by, cx, cy, r=0.03):
    e0x, e0y = bx - ax, by - ay
    e1x, e1y = cx - bx, cy - by
    e2x, e2y = ax - cx, ay - cy
    v0x, v0y = x - ax, y - ay
    v1x, v1y = x - bx, y - by
    v2x, v2y = x - cx, y - cy

    def proj(vx, vy, ex, ey):
        h = np.clip((vx * ex + vy * ey) / (ex * ex + ey * ey + 1e-12), 0.0, 1.0)
        return (vx - ex * h) ** 2 + (vy - ey * h) ** 2

    d2 = np.minimum(np.minimum(proj(v0x, v0y, e0x, e0y), proj(v1x, v1y, e1x, e1y)), proj(v2x, v2y, e2x, e2y))
    s_tri = np.sign(e0x * e2y - e0y * e2x)
    c0 = s_tri * (v0x * e0y - v0y * e0x)
    c1 = s_tri * (v1x * e1y - v1y * e1x)
    c2 = s_tri * (v2x * e2y - v2y * e2x)
    inside = (c0 <= 0.0) & (c1 <= 0.0) & (c2 <= 0.0)
    dist = np.sqrt(d2 + 1e-12)
    return np.where(inside, -dist, dist) - r

def smin(a, b, k=0.06):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1.0 - h) + a * h - k * h * (1.0 - h)

def paint_sdf(canvas_rgb, height_buf, sdf, fill_col, outline_w=0.022, outline_col=(0.07, 0.04, 0.06), aa=0.009, bump_h=0.0):
    """Paints an anti-aliased vector shape with optional black outline onto RGB + height buffers."""
    out_mask = 1.0 - smoothstep(outline_w - aa, outline_w + aa, sdf)
    fill_mask = 1.0 - smoothstep(-aa, aa, sdf)
    if outline_w > 0.0:
        oc = np.array(outline_col, dtype=np.float32)
        canvas_rgb = canvas_rgb * (1.0 - out_mask[:, :, None]) + oc * out_mask[:, :, None]
    fc = np.array(fill_col, dtype=np.float32)
    canvas_rgb = canvas_rgb * (1.0 - fill_mask[:, :, None]) + fc * fill_mask[:, :, None]
    if bump_h != 0.0:
        height_buf = np.maximum(height_buf, fill_mask * bump_h)
    return canvas_rgb, height_buf

# ---------------------------------------------------------------------------
# Cake Dimensions (meters, normalized in Three.js to targetWidth = 2.15)
# ---------------------------------------------------------------------------
BOARD_HALF = 1.16
BOARD_H = 0.085

R_BOT = 0.88
Z_BOT_0 = BOARD_H
H_BOT = 0.94
Z_BOT_1 = Z_BOT_0 + H_BOT  # 1.025

R_TOP = 0.59
Z_TOP_0 = Z_BOT_1 - 0.015  # 1.010 (slight tuck into bottom tier)
H_TOP = 0.92
Z_TOP_1 = Z_TOP_0 + H_TOP  # 1.930

rng = np.random.default_rng(2026)

# ---------------------------------------------------------------------------
# 3. Satin White Beveled Square Cake Drum (CakeBoard)
# ---------------------------------------------------------------------------
board_mesh = bpy.data.meshes.new("CakeBoardMesh")
board_obj = bpy.data.objects.new("CakeBoard", board_mesh)
bpy.context.collection.objects.link(board_obj)

bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1.0)
for v in bm.verts:
    v.co.x *= BOARD_HALF * 2.0
    v.co.y *= BOARD_HALF * 2.0
    v.co.z = (v.co.z + 0.5) * BOARD_H

bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.022, segments=2, affect='EDGES')
uv_layer = bm.loops.layers.uv.verify()
for f in bm.faces:
    for loop in f.loops:
        co = loop.vert.co
        loop[uv_layer].uv = (0.5 + co.x / (BOARD_HALF * 2.2), 0.5 + co.y / (BOARD_HALF * 2.2))

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(board_mesh)
bm.free()
for p in board_mesh.polygons:
    p.use_smooth = True

BH = BW = 256
by_g = np.linspace(-1.0, 1.0, BH, dtype=np.float32)[:, None]
bx_g = np.linspace(-1.0, 1.0, BW, dtype=np.float32)[None, :]
n_bd = fbm_2d(BH, BW, 14, octaves=3, seed=11)
r_bd = np.sqrt(bx_g * bx_g + by_g * by_g)
# Subtle contact AO shadow cast on the cake drum directly beneath the bottom tier
board_ao = np.clip(0.68 + 0.32 * smoothstep(0.66, 0.86, r_bd), 0.65, 1.0)
board_col = np.ones((BH, BW, 3), dtype=np.float32) * np.array([0.96, 0.955, 0.965], dtype=np.float32)
board_col = board_col * (0.94 + 0.06 * board_ao[:, :, None]) * (0.985 + 0.015 * n_bd[:, :, None])
board_normal = height_to_normal(n_bd, strength=0.45)
board_rough = np.clip(0.24 + 0.08 * n_bd, 0.16, 0.38)
board_orm = np.stack([board_ao, board_rough, np.zeros((BH, BW), dtype=np.float32)], axis=-1)

board_mat = build_pbr_material(
    "WhiteCakeDrum",
    board_col, board_normal, board_orm,
    normal_strength=0.25, coat_weight=0.55, coat_rough=0.18
)
board_obj.data.materials.append(board_mat)

# ---------------------------------------------------------------------------
# 4. Bottom Tier Core + 3D Piped Coral-Rose Buttercream Rosettes & Collar
# ---------------------------------------------------------------------------
# 4A. Bottom Tier Core Cylinder (warm coral-rose base frosting behind rosettes)
bot_mesh = bpy.data.meshes.new("BottomTierMesh")
bot_obj = bpy.data.objects.new("BottomTier", bot_mesh)
bpy.context.collection.objects.link(bot_obj)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()
SEGS_B = 64
RINGS_B = 10
b_rings = []
for j in range(RINGS_B + 1):
    t = j / RINGS_B
    z = Z_BOT_0 + t * H_BOT
    # Subtle soft buttercream rounding at the very top rim
    rad = R_BOT * (1.0 - 0.025 * (max(0.0, t - 0.90) / 0.10) ** 2)
    ring = []
    for i in range(SEGS_B):
        a = (i / SEGS_B) * math.tau
        ring.append(bm.verts.new((math.cos(a) * rad, math.sin(a) * rad, z)))
    b_rings.append(ring)

for j in range(RINGS_B):
    v0, v1 = j / RINGS_B, (j + 1) / RINGS_B
    for i in range(SEGS_B):
        ni = (i + 1) % SEGS_B
        f = bm.faces.new((b_rings[j][i], b_rings[j][ni], b_rings[j + 1][ni], b_rings[j + 1][i]))
        u0, u1 = i / SEGS_B, (i + 1) / SEGS_B
        f.loops[0][uv_layer].uv = (u0, v0)
        f.loops[1][uv_layer].uv = (u1, v0)
        f.loops[2][uv_layer].uv = (u1, v1)
        f.loops[3][uv_layer].uv = (u0, v1)

# Top flat cap of bottom tier (visible shoulder between rosettes and top tier)
ctr_top = bm.verts.new((0.0, 0.0, Z_BOT_1))
for i in range(SEGS_B):
    ni = (i + 1) % SEGS_B
    f = bm.faces.new((b_rings[-1][i], b_rings[-1][ni], ctr_top))
    f.loops[0][uv_layer].uv = (0.5 + 0.45 * math.cos((i / SEGS_B) * math.tau), 0.5 + 0.45 * math.sin((i / SEGS_B) * math.tau))
    f.loops[1][uv_layer].uv = (0.5 + 0.45 * math.cos((ni / SEGS_B) * math.tau), 0.5 + 0.45 * math.sin((ni / SEGS_B) * math.tau))
    f.loops[2][uv_layer].uv = (0.5, 0.5)

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(bot_mesh)
bm.free()
for p in bot_mesh.polygons:
    p.use_smooth = True

# 4B. 3D Piped Star-Tip Buttercream Rosettes + Top-Seam Swirl Collar (BottomRosettes)
ros_mesh = bpy.data.meshes.new("BottomRosettesMesh")
ros_obj = bpy.data.objects.new("BottomRosettes", ros_mesh)
bpy.context.collection.objects.link(ros_obj)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()

def add_piped_rosette(bm_ref, uv_ref, center, outward_n, max_r, depth, turns=1.65, tube_r=0.052, flutes=6, spin_offset=0.0):
    """
    Sweeps a fluted open-star pastry tip (Wilton 1M) along a 3D rising spiral
    mounted tangent to the cake wall for genuine 3D piped buttercream rosettes.
    """
    n_dir = outward_n.normalized()
    ref_up = Vector((0.0, 0.0, 1.0)) if abs(n_dir.z) < 0.92 else Vector((1.0, 0.0, 0.0))
    tan_u = ref_up.cross(n_dir).normalized()
    tan_v = n_dir.cross(tan_u).normalized()
    ctr = Vector(center)

    STEPS = 18
    PROF_SEGS = 12  # 6 flute peaks + 6 valleys
    s_rings = []

    for s in range(STEPS + 1):
        u = s / STEPS  # 0 = inner center bud, 1 = outer swirling petal tail
        ang = spin_offset + u * turns * math.tau
        rad_sp = (0.015 + u * max_r)
        # Inner center domes outward slightly; outer tail tucks softly back into wall
        out_lift = depth * (0.85 * (1.0 - 0.55 * u) + 0.25 * math.sin(u * math.pi))
        spine_pt = ctr + tan_u * (math.cos(ang) * rad_sp) + tan_v * (math.sin(ang) * rad_sp) + n_dir * out_lift

        # Tangent vector in rosette plane
        tang = (-tan_u * math.sin(ang) + tan_v * math.cos(ang)).normalized()
        rad_vec = (tan_u * math.cos(ang) + tan_v * math.sin(ang)).normalized()

        # Soft start & pinched pastry-bag tail at end
        taper = math.sqrt(max(0.08, min(1.0, u / 0.14, (1.0 - u) / 0.16)))
        tr = tube_r * taper * (0.78 + 0.35 * math.sin(u * math.pi))

        ring = []
        for k in range(PROF_SEGS):
            ph = (k / PROF_SEGS) * math.tau
            # Classic 6-point Wilton 1M star-tip fluting
            star = 1.0 + 0.30 * math.cos(ph * flutes + u * 2.5)
            cph, sph = math.cos(ph), math.sin(ph)
            v_pos = spine_pt + rad_vec * (cph * tr * star) + n_dir * (sph * tr * 0.78 * star)
            ring.append(bm_ref.verts.new(v_pos))
        s_rings.append(ring)

    for s in range(STEPS):
        v0, v1 = s / STEPS, (s + 1) / STEPS
        for k in range(PROF_SEGS):
            nk = (k + 1) % PROF_SEGS
            f = bm_ref.faces.new((s_rings[s][k], s_rings[s + 1][k], s_rings[s + 1][nk], s_rings[s][nk]))
            u0, u1 = k / PROF_SEGS, (k + 1) / PROF_SEGS
            f.loops[0][uv_ref].uv = (u0, v0)
            f.loops[1][uv_ref].uv = (u0, v1)
            f.loops[2][uv_ref].uv = (u1, v1)
            f.loops[3][uv_ref].uv = (u1, v0)

    # Cap inner bud & tail
    bm_ref.faces.new(list(reversed(s_rings[0])))
    bm_ref.faces.new(s_rings[-1])

# 4 staggered dense rows of piped rosettes wrapping 360 deg around BottomTier
ROWS = 4
PER_ROW = 14
for row_i in range(ROWS):
    z_row = Z_BOT_0 + 0.125 + row_i * ((H_BOT - 0.22) / (ROWS - 1))
    ang_off = (row_i % 2) * (math.pi / PER_ROW)
    for col_i in range(PER_ROW):
        a = ang_off + (col_i / PER_ROW) * math.tau + float(rng.uniform(-0.04, 0.04))
        z_jit = z_row + float(rng.uniform(-0.02, 0.02))
        n_out = Vector((math.cos(a), math.sin(a), 0.0))
        pos_r = Vector((math.cos(a) * (R_BOT - 0.015), math.sin(a) * (R_BOT - 0.015), z_jit))
        add_piped_rosette(
            bm, uv_layer,
            pos_r, n_out,
            max_r=float(rng.uniform(0.145, 0.175)),
            depth=float(rng.uniform(0.088, 0.115)),
            turns=1.60,
            tube_r=0.056,
            flutes=6,
            spin_offset=float(rng.uniform(0.0, math.tau)),
        )

# Top-rim outer ruffle ring (lush coral-pink swirls crowning the bottom tier edge!)
RIM_SWIRLS = 18
for i in range(RIM_SWIRLS):
    a = (i / RIM_SWIRLS) * math.tau
    n_out = Vector((math.cos(a) * 0.55, math.sin(a) * 0.55, 0.84)).normalized()
    pos_r = Vector((math.cos(a) * (R_BOT - 0.04), math.sin(a) * (R_BOT - 0.04), Z_BOT_1 + 0.015))
    add_piped_rosette(
        bm, uv_layer,
        pos_r, n_out,
        max_r=0.120,
        depth=0.082,
        turns=1.45,
        tube_r=0.048,
        flutes=6,
        spin_offset=float(rng.uniform(0.0, math.tau)),
    )

# Inner collar border hugging the exact junction around the base of the TopTier (like image_2ce91d.png)
COLLAR_SWIRLS = 20
for i in range(COLLAR_SWIRLS):
    a = (i / COLLAR_SWIRLS) * math.tau
    n_out = Vector((math.cos(a) * 0.45, math.sin(a) * 0.45, 0.89)).normalized()
    pos_r = Vector((math.cos(a) * (R_TOP + 0.075), math.sin(a) * (R_TOP + 0.075), Z_BOT_1 + 0.032))
    add_piped_rosette(
        bm, uv_layer,
        pos_r, n_out,
        max_r=0.082,
        depth=0.068,
        turns=1.35,
        tube_r=0.038,
        flutes=6,
        spin_offset=float(rng.uniform(0.0, math.tau)),
    )

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(ros_mesh)
bm.free()
for p in ros_mesh.polygons:
    p.use_smooth = True

# Coral-Rose / Raspberry-Pink Buttercream PBR Maps (shared by BottomTier + BottomRosettes)
RH = RW = 512
rv = np.linspace(0.0, 1.0, RH, dtype=np.float32)[:, None]
ru = np.linspace(0.0, 1.0, RW, dtype=np.float32)[None, :]
n_bc = fbm_2d(RH, RW, 12, octaves=4, seed=201)
n_micro = fbm_2d(RH, RW, 64, octaves=3, seed=211)
# Fine piped ridges running along u (flute grooves of star nozzle)
flute_tex = 0.5 + 0.5 * np.sin(ru * math.tau * 18.0 + n_bc * 1.4)

rose_deep = np.array([0.82, 0.24, 0.34], dtype=np.float32)
rose_mid = np.array([0.95, 0.36, 0.44], dtype=np.float32)
rose_coral = np.array([0.99, 0.49, 0.50], dtype=np.float32)

ros_col = rose_deep * (1.0 - n_bc[:, :, None] * 0.65) + rose_mid * (n_bc[:, :, None] * 0.65)
ros_col = ros_col * (1.0 - flute_tex[:, :, None] * 0.28) + rose_coral * (flute_tex[:, :, None] * 0.28)
# Subtle deeper berry tone in inner rosette folds
ros_ao = np.clip(0.76 + 0.24 * flute_tex * (0.85 + 0.15 * n_bc), 0.66, 1.0)
ros_col = ros_col * (0.88 + 0.12 * ros_ao[:, :, None])
ros_normal = height_to_normal(flute_tex * 0.60 + n_micro * 0.25 + n_bc * 0.15, strength=2.2)
ros_rough = np.clip(0.30 + 0.16 * n_micro - 0.06 * flute_tex, 0.20, 0.52)
ros_orm = np.stack([ros_ao, ros_rough, np.zeros((RH, RW), dtype=np.float32)], axis=-1)

rose_bc_mat = build_pbr_material(
    "CoralRoseButtercream",
    ros_col, ros_normal, ros_orm,
    normal_strength=0.75, coat_weight=0.35, coat_rough=0.28
)
bot_obj.data.materials.append(rose_bc_mat)
ros_obj.data.materials.append(rose_bc_mat)

# ---------------------------------------------------------------------------
# 5. Top Tier — Tall Blush-Pink Horizontally Spatula-Textured Buttercream (TopTier)
# ---------------------------------------------------------------------------
top_mesh = bpy.data.meshes.new("TopTierMesh")
top_obj = bpy.data.objects.new("TopTier", top_mesh)
bpy.context.collection.objects.link(top_obj)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()

SEGS_T = 72
RINGS_T = 28
t_rings = []
for j in range(RINGS_T + 1):
    t = j / RINGS_T
    z = Z_TOP_0 + t * H_TOP
    # Soft hand-frosted rounded top shoulder (top 6% curves gently inward)
    top_round = max(0.0, (t - 0.94) / 0.06)
    base_rad = R_TOP * (1.0 - 0.045 * (top_round ** 2.2))
    ring = []
    for i in range(SEGS_T):
        a = (i / SEGS_T) * math.tau
        # Subtle organic horizontal spatula-comb wave relief in 3D geometry
        comb_3d = (
            0.008 * math.sin(t * 54.0 + math.sin(a * 2.0) * 1.6)
            + 0.005 * math.cos(t * 28.0 - a * 3.0)
        ) * (1.0 - top_round)
        rad = base_rad + comb_3d
        z_lip = z + 0.006 * math.sin(a * 3.0 + 0.5) * top_round
        ring.append(bm.verts.new((math.cos(a) * rad, math.sin(a) * rad, z_lip)))
    t_rings.append(ring)

for j in range(RINGS_T):
    v0, v1 = j / RINGS_T * 0.78, (j + 1) / RINGS_T * 0.78  # Side wall uses v in [0, 0.78]
    for i in range(SEGS_T):
        ni = (i + 1) % SEGS_T
        f = bm.faces.new((t_rings[j][i], t_rings[j][ni], t_rings[j + 1][ni], t_rings[j + 1][i]))
        u0, u1 = i / SEGS_T, (i + 1) / SEGS_T
        f.loops[0][uv_layer].uv = (u0, v0)
        f.loops[1][uv_layer].uv = (u1, v0)
        f.loops[2][uv_layer].uv = (u1, v1)
        f.loops[3][uv_layer].uv = (u0, v1)

# Smooth creamy crown cap (uses v in [0.80, 1.0] so crown stays smooth without side-wall comb grooves!)
CAP_RINGS = 6
cap_rings = [t_rings[-1]]
for c_i in range(1, CAP_RINGS):
    frac = 1.0 - c_i / CAP_RINGS
    r_c = R_TOP * 0.955 * frac
    z_c = Z_TOP_1 + 0.014 * (1.0 - frac * frac)
    ring = []
    for i in range(SEGS_T):
        a = (i / SEGS_T) * math.tau
        ring.append(bm.verts.new((math.cos(a) * r_c, math.sin(a) * r_c, z_c)))
    cap_rings.append(ring)

ctr_crown = bm.verts.new((0.0, 0.0, Z_TOP_1 + 0.016))
for c_i in range(len(cap_rings) - 1):
    r0, r1 = cap_rings[c_i], cap_rings[c_i + 1]
    v0 = 0.80 + (c_i / CAP_RINGS) * 0.18
    v1 = 0.80 + ((c_i + 1) / CAP_RINGS) * 0.18
    for i in range(SEGS_T):
        ni = (i + 1) % SEGS_T
        f = bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
        u0, u1 = i / SEGS_T, (i + 1) / SEGS_T
        f.loops[0][uv_layer].uv = (u0, v0)
        f.loops[1][uv_layer].uv = (u1, v0)
        f.loops[2][uv_layer].uv = (u1, v1)
        f.loops[3][uv_layer].uv = (u0, v1)

for i in range(SEGS_T):
    ni = (i + 1) % SEGS_T
    f = bm.faces.new((cap_rings[-1][i], cap_rings[-1][ni], ctr_crown))
    f.loops[0][uv_layer].uv = (i / SEGS_T, 0.98)
    f.loops[1][uv_layer].uv = ((i + 1) / SEGS_T, 0.98)
    f.loops[2][uv_layer].uv = (0.5, 0.995)

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(top_mesh)
bm.free()
for p in top_mesh.polygons:
    p.use_smooth = True

# Procedural 512x1024 Blush-Pink Rustic Horizontal Spatula Buttercream PBR Maps
TH, TW = 512, 1024
tv = np.linspace(0.0, 1.0, TH, dtype=np.float32)[:, None]
tu = np.linspace(0.0, 1.0, TW, dtype=np.float32)[None, :]

n_blush = fbm_2d(TH, TW, 8, octaves=4, seed=301)
n_brush_fine = value_noise_2d(TH, TW, 128, 24, seed=317)  # Stretched horizontally like spatula strokes!
n_air = fbm_2d(TH, TW, 56, octaves=2, seed=331)

# Side-wall mask (v < 0.78 has rich rustic wavy horizontal spatula streaks; crown v > 0.80 is smooth!)
side_mask = 1.0 - smoothstep(0.76, 0.80, tv)
wave_y = tv * 46.0 + np.sin(tu * math.tau * 2.0 + n_blush * 2.4) * 1.8
spatula_grooves = 0.5 + 0.5 * np.sin(wave_y * math.pi)
spatula_detail = (0.55 * spatula_grooves + 0.45 * n_brush_fine) * side_mask + 0.5 * (1.0 - side_mask)

blush_light = np.array([0.99, 0.78, 0.83], dtype=np.float32)
blush_mid = np.array([0.94, 0.65, 0.73], dtype=np.float32)
blush_ridge = np.array([0.85, 0.54, 0.64], dtype=np.float32)
crown_peach = np.array([0.99, 0.83, 0.84], dtype=np.float32)

top_col = blush_light * (1.0 - n_blush[:, :, None] * 0.50) + blush_mid * (n_blush[:, :, None] * 0.50)
groove_shade = (1.0 - spatula_detail) * side_mask
top_col = top_col * (1.0 - groove_shade[:, :, None] * 0.24) + blush_ridge * (groove_shade[:, :, None] * 0.24)
# Slightly warmer peach-blush top crown
crown_m = smoothstep(0.78, 0.83, tv)[:, :, None]
top_col = top_col * (1.0 - crown_m * 0.55) + crown_peach * (crown_m * 0.55)

# Subtle contact AO near bottom seam of top tier
top_ao = np.clip((0.78 + 0.22 * smoothstep(0.0, 0.14, tv)) * (0.90 + 0.10 * spatula_detail), 0.70, 1.0)
top_col = top_col * (0.90 + 0.10 * top_ao[:, :, None])

top_height = spatula_detail * 0.72 + n_blush * 0.18 + n_air * 0.10
top_normal = height_to_normal(top_height, strength=3.0)
top_rough = np.clip(0.32 + 0.16 * n_air - 0.06 * spatula_detail, 0.22, 0.54)
top_orm = np.stack([top_ao, top_rough, np.zeros((TH, TW), dtype=np.float32)], axis=-1)

blush_bc_mat = build_pbr_material(
    "BlushSpatulaButtercream",
    top_col, top_normal, top_orm,
    normal_strength=0.95, coat_weight=0.28, coat_rough=0.30
)
top_obj.data.materials.append(blush_bc_mat)

# ---------------------------------------------------------------------------
# 6. Exact Die-Cut Curved 3D Hello Kitty Fondant Toppers (Top + Bottom)
# ---------------------------------------------------------------------------
def eval_kitty_head_sdf(x, y, hx, hy, scale=1.0):
    """Returns dict of SDFs for classic Hello Kitty head parts."""
    lx = (x - hx) / scale
    ly = (y - hy) / scale
    head = sd_ellipse(lx, ly, 0.0, 0.0, 0.52, 0.39)
    ear_l = sd_triangle_rounded(lx, ly, -0.45, 0.14, -0.39, 0.50, -0.10, 0.30, r=0.055)
    ear_r = sd_triangle_rounded(lx, ly, 0.45, 0.14, 0.39, 0.50, 0.10, 0.30, r=0.055)
    head_full = smin(head, np.minimum(ear_l, ear_r), k=0.05)

    # Signature Hello Kitty ear bow on viewer's right ear (HK's left ear)
    bx, by = 0.26, 0.31
    bow_l = sd_ellipse(lx, ly, bx - 0.13, by + 0.05, 0.125, 0.095, angle_deg=-26.0)
    bow_r = sd_ellipse(lx, ly, bx + 0.12, by - 0.05, 0.125, 0.095, angle_deg=-22.0)
    bow_knot = sd_ellipse(lx, ly, bx, by, 0.072, 0.068, angle_deg=-24.0)
    bow_all = np.minimum(np.minimum(bow_l, bow_r), bow_knot)

    # Low-set wide vertical black oval eyes + centered horizontal yellow oval nose
    eye_l = sd_ellipse(lx, ly, -0.22, -0.05, 0.038, 0.056)
    eye_r = sd_ellipse(lx, ly, 0.22, -0.05, 0.038, 0.056)
    nose = sd_ellipse(lx, ly, 0.0, -0.115, 0.052, 0.036)

    # 3 classic angled whiskers per cheek
    w = sd_capsule(lx, ly, -0.42, -0.01, -0.63, 0.05, 0.016)
    w = np.minimum(w, sd_capsule(lx, ly, -0.44, -0.09, -0.65, -0.09, 0.016))
    w = np.minimum(w, sd_capsule(lx, ly, -0.41, -0.17, -0.61, -0.24, 0.016))
    w = np.minimum(w, sd_capsule(lx, ly, 0.42, -0.01, 0.63, 0.05, 0.016))
    w = np.minimum(w, sd_capsule(lx, ly, 0.44, -0.09, 0.65, -0.09, 0.016))
    w = np.minimum(w, sd_capsule(lx, ly, 0.41, -0.17, 0.61, -0.24, 0.016))

    return {
        "head": head_full * scale,
        "bow_l": bow_l * scale,
        "bow_r": bow_r * scale,
        "bow_knot": bow_knot * scale,
        "bow_all": bow_all * scale,
        "eyes": np.minimum(eye_l, eye_r) * scale,
        "nose": nose * scale,
        "whiskers": w * scale,
    }

def render_kitty_pose_top(size=512):
    """
    Top-tier Hello Kitty sitting & holding a large magenta polka-dot bow (matching image_2ce91d.png).
    Returns (base_rgb, normal_rgb, orm_rgb, silhouette_sdf_2d).
    """
    yy = np.linspace(-1.0, 1.0, size, dtype=np.float32)[:, None]
    xx = np.linspace(-1.0, 1.0, size, dtype=np.float32)[None, :]

    hk = eval_kitty_head_sdf(xx, yy, 0.0, 0.30, scale=0.98)

    # Seated body + little legs + cute tail behind the big polka-dot bow
    torso = sd_ellipse(xx, yy, 0.04, -0.34, 0.34, 0.28)
    leg_l = sd_ellipse(xx, yy, -0.12, -0.58, 0.14, 0.11, angle_deg=10.0)
    leg_r = sd_ellipse(xx, yy, 0.22, -0.57, 0.15, 0.11, angle_deg=-10.0)
    tail = sd_ellipse(xx, yy, 0.40, -0.45, 0.08, 0.07)
    body = smin(torso, np.minimum(np.minimum(leg_l, leg_r), tail), k=0.04)

    # Big puffy magenta polka-dot bow held in front
    b_tail_l = sd_triangle_rounded(xx, yy, -0.12, -0.40, -0.30, -0.66, -0.06, -0.60, r=0.03)
    b_tail_r = sd_triangle_rounded(xx, yy, 0.04, -0.40, 0.22, -0.66, -0.02, -0.60, r=0.03)
    big_bow_l = sd_ellipse(xx, yy, -0.25, -0.30, 0.23, 0.18, angle_deg=14.0)
    big_bow_r = sd_ellipse(xx, yy, 0.15, -0.30, 0.23, 0.18, angle_deg=-14.0)
    big_bow_k = sd_ellipse(xx, yy, -0.05, -0.31, 0.115, 0.115)
    big_bow_all = np.minimum(np.minimum(big_bow_l, big_bow_r), np.minimum(big_bow_k, np.minimum(b_tail_l, b_tail_r)))

    # Little white paws hugging the big bow
    paw_l = sd_ellipse(xx, yy, -0.38, -0.18, 0.10, 0.085, angle_deg=-25.0)
    paw_r = sd_ellipse(xx, yy, 0.30, -0.19, 0.10, 0.085, angle_deg=25.0)

    # Full character silhouette SDF (expanded slightly for die-cut fondant margin!)
    char_sdf = np.minimum(np.minimum(hk["head"], hk["bow_all"]), np.minimum(np.minimum(body, big_bow_all), np.minimum(paw_l, paw_r)))
    char_sdf = np.minimum(char_sdf, hk["whiskers"] - 0.015)
    diecut_sdf = char_sdf - 0.065

    # Paint crisp glossy white-blush fondant backing
    col = np.ones((size, size, 3), dtype=np.float32) * np.array([0.99, 0.94, 0.96], dtype=np.float32)
    hbuf = np.zeros((size, size), dtype=np.float32)

    # Subtle pastel-pink rim inside the die-cut edge
    rim_m = smoothstep(-0.06, -0.01, diecut_sdf)
    col = col * (1.0 - rim_m[:, :, None] * 0.25) + np.array([0.96, 0.68, 0.80], dtype=np.float32) * (rim_m[:, :, None] * 0.25)

    white_fur = (0.985, 0.985, 0.995)
    magenta_bow = (0.76, 0.14, 0.42)
    magenta_hi = (0.92, 0.42, 0.64)
    yellow_nose = (0.98, 0.81, 0.18)
    ink_dark = (0.06, 0.04, 0.07)

    # Layer back-to-front: seated body -> bow tails -> big bow -> paws -> head -> whiskers -> face -> ear bow
    col, hbuf = paint_sdf(col, hbuf, body, white_fur, outline_w=0.026, outline_col=ink_dark, bump_h=0.35)
    col, hbuf = paint_sdf(col, hbuf, b_tail_l, (0.64, 0.10, 0.35), outline_w=0.024, outline_col=ink_dark, bump_h=0.45)
    col, hbuf = paint_sdf(col, hbuf, b_tail_r, (0.64, 0.10, 0.35), outline_w=0.024, outline_col=ink_dark, bump_h=0.45)
    col, hbuf = paint_sdf(col, hbuf, big_bow_l, magenta_bow, outline_w=0.026, outline_col=ink_dark, bump_h=0.65)
    col, hbuf = paint_sdf(col, hbuf, big_bow_r, magenta_bow, outline_w=0.026, outline_col=ink_dark, bump_h=0.65)

    # Soft gloss highlight + cute white polka dots on the big bow!
    bow_loops_m = 1.0 - smoothstep(-0.008, 0.008, np.minimum(big_bow_l, big_bow_r))
    polka_centers = [
        (-0.33, -0.24), (-0.23, -0.21), (-0.28, -0.36), (-0.17, -0.34),
        (0.08, -0.22), (0.21, -0.24), (0.13, -0.36), (0.24, -0.34),
    ]
    for px, py in polka_centers:
        dot_m = (1.0 - smoothstep(-0.006, 0.006, sd_ellipse(xx, yy, px, py, 0.026, 0.026))) * bow_loops_m
        col = col * (1.0 - dot_m[:, :, None]) + np.array([0.99, 0.91, 0.95], dtype=np.float32) * dot_m[:, :, None]

    col, hbuf = paint_sdf(col, hbuf, big_bow_k, magenta_hi, outline_w=0.024, outline_col=ink_dark, bump_h=0.75)
    col, hbuf = paint_sdf(col, hbuf, paw_l, white_fur, outline_w=0.024, outline_col=ink_dark, bump_h=0.70)
    col, hbuf = paint_sdf(col, hbuf, paw_r, white_fur, outline_w=0.024, outline_col=ink_dark, bump_h=0.70)

    col, hbuf = paint_sdf(col, hbuf, hk["head"], white_fur, outline_w=0.028, outline_col=ink_dark, bump_h=0.60)
    col, hbuf = paint_sdf(col, hbuf, hk["whiskers"], ink_dark, outline_w=0.0, bump_h=0.62)
    col, hbuf = paint_sdf(col, hbuf, hk["eyes"], ink_dark, outline_w=0.0, bump_h=0.64)
    col, hbuf = paint_sdf(col, hbuf, hk["nose"], yellow_nose, outline_w=0.016, outline_col=ink_dark, bump_h=0.68)
    col, hbuf = paint_sdf(col, hbuf, hk["bow_l"], magenta_bow, outline_w=0.024, outline_col=ink_dark, bump_h=0.80)
    col, hbuf = paint_sdf(col, hbuf, hk["bow_r"], magenta_bow, outline_w=0.024, outline_col=ink_dark, bump_h=0.80)
    col, hbuf = paint_sdf(col, hbuf, hk["bow_knot"], magenta_hi, outline_w=0.022, outline_col=ink_dark, bump_h=0.88)

    nrm = height_to_normal(hbuf, strength=1.4)
    rough = np.full((size, size), 0.22, dtype=np.float32)
    ao = np.full((size, size), 0.96, dtype=np.float32)
    orm = np.stack([ao, rough, np.zeros((size, size), dtype=np.float32)], axis=-1)
    return col, nrm, orm, diecut_sdf

def render_kitty_pose_bottom(size=512):
    """
    Bottom-tier Hello Kitty standing & waving in deep berry-red overalls (matching image_2ce91d.png).
    """
    yy = np.linspace(-1.0, 1.0, size, dtype=np.float32)[:, None]
    xx = np.linspace(-1.0, 1.0, size, dtype=np.float32)[None, :]

    hk = eval_kitty_head_sdf(xx, yy, 0.0, 0.34, scale=0.94)

    # Standing overalls dress + sleeves + waving right arm + cute feet
    dress = sd_triangle_rounded(xx, yy, 0.0, 0.08, -0.34, -0.54, 0.34, -0.54, r=0.06)
    arm_l = sd_capsule(xx, yy, -0.24, -0.14, -0.40, -0.34, 0.082)
    arm_r = sd_capsule(xx, yy, 0.24, -0.14, 0.44, -0.02, 0.082)  # Waving up!
    foot_l = sd_ellipse(xx, yy, -0.15, -0.62, 0.13, 0.10)
    foot_r = sd_ellipse(xx, yy, 0.15, -0.62, 0.13, 0.10)

    body_all = np.minimum(np.minimum(dress, np.minimum(arm_l, arm_r)), np.minimum(foot_l, foot_r))
    char_sdf = np.minimum(np.minimum(hk["head"], hk["bow_all"]), body_all)
    char_sdf = np.minimum(char_sdf, hk["whiskers"] - 0.015)
    diecut_sdf = char_sdf - 0.068

    col = np.ones((size, size, 3), dtype=np.float32) * np.array([0.99, 0.95, 0.96], dtype=np.float32)
    hbuf = np.zeros((size, size), dtype=np.float32)

    white_fur = (0.985, 0.985, 0.995)
    berry_red = (0.64, 0.07, 0.20)
    berry_hi = (0.82, 0.18, 0.32)
    yellow_nose = (0.98, 0.81, 0.18)
    ink_dark = (0.06, 0.04, 0.07)

    col, hbuf = paint_sdf(col, hbuf, foot_l, white_fur, outline_w=0.026, outline_col=ink_dark, bump_h=0.35)
    col, hbuf = paint_sdf(col, hbuf, foot_r, white_fur, outline_w=0.026, outline_col=ink_dark, bump_h=0.35)
    col, hbuf = paint_sdf(col, hbuf, arm_l, white_fur, outline_w=0.026, outline_col=ink_dark, bump_h=0.45)
    col, hbuf = paint_sdf(col, hbuf, arm_r, white_fur, outline_w=0.026, outline_col=ink_dark, bump_h=0.45)
    col, hbuf = paint_sdf(col, hbuf, dress, berry_red, outline_w=0.028, outline_col=ink_dark, bump_h=0.55)

    # Cute white neckline / overalls straps accent
    collar = sd_ellipse(xx, yy, 0.0, -0.06, 0.14, 0.07)
    col, hbuf = paint_sdf(col, hbuf, collar, white_fur, outline_w=0.018, outline_col=ink_dark, bump_h=0.56)

    col, hbuf = paint_sdf(col, hbuf, hk["head"], white_fur, outline_w=0.028, outline_col=ink_dark, bump_h=0.62)
    col, hbuf = paint_sdf(col, hbuf, hk["whiskers"], ink_dark, outline_w=0.0, bump_h=0.64)
    col, hbuf = paint_sdf(col, hbuf, hk["eyes"], ink_dark, outline_w=0.0, bump_h=0.66)
    col, hbuf = paint_sdf(col, hbuf, hk["nose"], yellow_nose, outline_w=0.016, outline_col=ink_dark, bump_h=0.70)
    col, hbuf = paint_sdf(col, hbuf, hk["bow_l"], berry_red, outline_w=0.024, outline_col=ink_dark, bump_h=0.80)
    col, hbuf = paint_sdf(col, hbuf, hk["bow_r"], berry_red, outline_w=0.024, outline_col=ink_dark, bump_h=0.80)
    col, hbuf = paint_sdf(col, hbuf, hk["bow_knot"], berry_hi, outline_w=0.022, outline_col=ink_dark, bump_h=0.86)

    nrm = height_to_normal(hbuf, strength=1.4)
    rough = np.full((size, size), 0.22, dtype=np.float32)
    ao = np.full((size, size), 0.96, dtype=np.float32)
    orm = np.stack([ao, rough, np.zeros((size, size), dtype=np.float32)], axis=-1)
    return col, nrm, orm, diecut_sdf

def build_curved_diecut_plaque(name, diecut_sdf, mat, cyl_radius, z_center, art_half_size, thickness=0.032, front_angle=-math.pi * 0.5):
    """
    Traces the exact die-cut contour of a 2D SDF grid (no alpha-sorting artifacts!) and wraps
    the beveled 3D fondant plaque cleanly around the cake cylinder at `front_angle` (-Y = front).
    """
    h_img, w_img = diecut_sdf.shape
    N_ANG = 84
    radii = np.zeros(N_ANG, dtype=np.float32)

    for i in range(N_ANG):
        th = (i / N_ANG) * math.tau
        ct, st = math.cos(th), math.sin(th)
        found = 0.25
        # Step inward from edge (r = 0.98) to find the exact outermost die-cut boundary
        for step in range(96):
            r_test = 0.98 * (1.0 - step / 96.0)
            px = int(np.clip((r_test * ct * 0.5 + 0.5) * (w_img - 1), 0, w_img - 1))
            py = int(np.clip((r_test * st * 0.5 + 0.5) * (h_img - 1), 0, h_img - 1))
            if diecut_sdf[py, px] <= 0.0:
                found = r_test
                break
        radii[i] = found

    # Smooth the contour lightly for a clean fondant cookie-cutter perimeter
    for _ in range(3):
        radii = 0.25 * np.roll(radii, -1) + 0.50 * radii + 0.25 * np.roll(radii, 1)

    m_plaque = bpy.data.meshes.new(f"{name}Mesh")
    obj_plaque = bpy.data.objects.new(name, m_plaque)
    bpy.context.collection.objects.link(obj_plaque)

    bm_p = bmesh.new()
    uv_p = bm_p.loops.layers.uv.verify()

    def to_cyl(ax_norm, ay_norm, r_offset):
        # ax_norm in [-1, 1] maps left-to-right across the front (-Y) face -> increasing angle around -pi/2
        arc_s = ax_norm * art_half_size
        ang = front_angle + arc_s / cyl_radius
        r_eff = cyl_radius + r_offset
        return Vector((math.cos(ang) * r_eff, math.sin(ang) * r_eff, z_center + ay_norm * art_half_size))

    RAD_RINGS = 6
    f_rings = []
    b_rings = []
    f_ctr = bm_p.verts.new(to_cyl(0.0, 0.0, thickness))
    b_ctr = bm_p.verts.new(to_cyl(0.0, 0.0, 0.0))

    for r_i in range(1, RAD_RINGS + 1):
        frac = r_i / RAD_RINGS
        # Gentle pillowed fondant dome near outer bevel
        f_off = thickness * (1.0 - 0.22 * (frac ** 4.0))
        fr, br = [], []
        for i in range(N_ANG):
            th = (i / N_ANG) * math.tau
            ax = math.cos(th) * float(radii[i]) * frac
            ay = math.sin(th) * float(radii[i]) * frac
            fr.append(bm_p.verts.new(to_cyl(ax, ay, f_off)))
            br.append(bm_p.verts.new(to_cyl(ax, ay, 0.0)))
        f_rings.append(fr)
        b_rings.append(br)

    def uv_for(i, frac):
        th = (i / N_ANG) * math.tau
        return (0.5 + 0.5 * math.cos(th) * float(radii[i]) * frac, 0.5 + 0.5 * math.sin(th) * float(radii[i]) * frac)

    # Center fan (front & back)
    for i in range(N_ANG):
        ni = (i + 1) % N_ANG
        f1 = bm_p.faces.new((f_ctr, f_rings[0][i], f_rings[0][ni]))
        f1.loops[0][uv_p].uv = (0.5, 0.5)
        f1.loops[1][uv_p].uv = uv_for(i, 1.0 / RAD_RINGS)
        f1.loops[2][uv_p].uv = uv_for(ni, 1.0 / RAD_RINGS)

        f2 = bm_p.faces.new((b_ctr, b_rings[0][ni], b_rings[0][i]))
        for lp in f2.loops:
            lp[uv_p].uv = (0.04, 0.04)  # Pure fondant backing color

    # Concentric quads (front & back)
    for r_i in range(RAD_RINGS - 1):
        f0 = (r_i + 1) / RAD_RINGS
        f1 = (r_i + 2) / RAD_RINGS
        for i in range(N_ANG):
            ni = (i + 1) % N_ANG
            qf = bm_p.faces.new((f_rings[r_i][i], f_rings[r_i + 1][i], f_rings[r_i + 1][ni], f_rings[r_i][ni]))
            qf.loops[0][uv_p].uv = uv_for(i, f0)
            qf.loops[1][uv_p].uv = uv_for(i, f1)
            qf.loops[2][uv_p].uv = uv_for(ni, f1)
            qf.loops[3][uv_p].uv = uv_for(ni, f0)

            qb = bm_p.faces.new((b_rings[r_i][ni], b_rings[r_i + 1][ni], b_rings[r_i + 1][i], b_rings[r_i][i]))
            for lp in qb.loops:
                lp[uv_p].uv = (0.04, 0.04)

    # Thick glossy white fondant perimeter edge connecting front & back
    for i in range(N_ANG):
        ni = (i + 1) % N_ANG
        fe = bm_p.faces.new((f_rings[-1][i], b_rings[-1][i], b_rings[-1][ni], f_rings[-1][ni]))
        for lp in fe.loops:
            lp[uv_p].uv = (0.04, 0.04)

    bmesh.ops.recalc_face_normals(bm_p, faces=bm_p.faces)
    bm_p.to_mesh(m_plaque)
    bm_p.free()
    for p in m_plaque.polygons:
        p.use_smooth = True
    obj_plaque.data.materials.append(mat)
    return obj_plaque

# Build Top Hello Kitty Plaque (sitting with polka-dot bow)
kt_col, kt_nrm, kt_orm, kt_sdf = render_kitty_pose_top(512)
kt_mat = build_pbr_material("HelloKittyTopPlaque", kt_col, kt_nrm, kt_orm, normal_strength=0.55, coat_weight=0.88, coat_rough=0.10)
kitty_top_obj = build_curved_diecut_plaque(
    "KittyTopperTop", kt_sdf, kt_mat,
    cyl_radius=R_TOP + 0.008,
    z_center=Z_TOP_0 + H_TOP * 0.50,
    art_half_size=0.36,
    thickness=0.030,
)

# Build Bottom Hello Kitty Plaque (standing waving in berry-red dress)
kb_col, kb_nrm, kb_orm, kb_sdf = render_kitty_pose_bottom(512)
kb_mat = build_pbr_material("HelloKittyBottomPlaque", kb_col, kb_nrm, kb_orm, normal_strength=0.55, coat_weight=0.88, coat_rough=0.10)
kitty_bot_obj = build_curved_diecut_plaque(
    "KittyTopperBottom", kb_sdf, kb_mat,
    cyl_radius=R_BOT + 0.115,  # Sits proudly in front of the 3D piped rosettes
    z_center=Z_BOT_0 + H_BOT * 0.36,
    art_half_size=0.31,
    thickness=0.032,
)

# ---------------------------------------------------------------------------
# 7. Gold-Foil Edged 3D Pink Butterflies + Crown Picks (Butterflies)
# ---------------------------------------------------------------------------
bf_mesh = bpy.data.meshes.new("ButterfliesMesh")
bf_obj = bpy.data.objects.new("Butterflies", bf_mesh)
bpy.context.collection.objects.link(bf_obj)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()

# Right-half butterfly wing contour in local (x >= 0, y) coordinates (forewing + hindwing lobes)
WING_OUTLINE = [
    (0.00, 0.12), (0.14, 0.36), (0.42, 0.68), (0.76, 0.86), (0.94, 0.78),
    (0.96, 0.52), (0.82, 0.24), (0.58, 0.05),
    (0.76, -0.14), (0.78, -0.44), (0.58, -0.72), (0.30, -0.82), (0.10, -0.62), (0.00, -0.26),
]

def add_butterfly(bm_ref, uv_ref, pos, normal_or_euler, scale=0.22, fold_deg=38.0, add_pick=False):
    if isinstance(normal_or_euler, Euler):
        rot_m = normal_or_euler.to_matrix()
    else:
        rot_m = normal_or_euler
    ctr = Vector(pos)
    fold = math.radians(fold_deg)

    for side in (-1.0, 1.0):
        # Slight upward V-fold of left & right wings
        c_f, s_f = math.cos(fold), math.sin(fold)
        ring_v = []
        for wx, wy in WING_OUTLINE:
            # Subtle graceful curvature along wing span
            lx = side * wx * scale * c_f
            ly = wy * scale
            lz = (wx * scale * s_f) + 0.03 * scale * (wx ** 2)
            ring_v.append(bm_ref.verts.new(ctr + rot_m @ Vector((lx, ly, lz))))

        # Fan from inner wing root (0.16, 0.05) so convex/concave notch never folds weirdly
        root_lx = side * 0.24 * scale * c_f
        root_ly = 0.02 * scale
        root_lz = 0.24 * scale * s_f
        v_hub = bm_ref.verts.new(ctr + rot_m @ Vector((root_lx, root_ly, root_lz)))
        n_pts = len(ring_v)
        for i in range(n_pts):
            ni = (i + 1) % n_pts
            verts_tri = (v_hub, ring_v[i], ring_v[ni]) if side > 0 else (v_hub, ring_v[ni], ring_v[i])
            f = bm_ref.faces.new(verts_tri)
            wx0, wy0 = WING_OUTLINE[i]
            wx1, wy1 = WING_OUTLINE[ni]
            if side > 0:
                f.loops[0][uv_ref].uv = (0.24, 0.51)
                f.loops[1][uv_ref].uv = (wx0, 0.5 + wy0 * 0.5)
                f.loops[2][uv_ref].uv = (wx1, 0.5 + wy1 * 0.5)
            else:
                f.loops[0][uv_ref].uv = (0.24, 0.51)
                f.loops[1][uv_ref].uv = (wx1, 0.5 + wy1 * 0.5)
                f.loops[2][uv_ref].uv = (wx0, 0.5 + wy0 * 0.5)

    # Slender metallic gold body along center spine (UV maps to gold zone u=0.96, v=0.5)
    res_b = bmesh.ops.create_icosphere(bm_ref, subdivisions=1, radius=0.055 * scale)
    for v in res_b["verts"]:
        p = Vector((v.co.x * 0.55, v.co.y * 4.2, v.co.z * 0.55))
        v.co = ctr + rot_m @ p
    for f in set(f for v in res_b["verts"] for f in v.link_faces):
        for lp in f.loops:
            lp[uv_ref].uv = (0.96, 0.50)

    # Slender cake-topper pick for the two crown butterflies
    if add_pick:
        res_p = bmesh.ops.create_cone(bm_ref, cap_ends=True, cap_tris=False, segments=8, radius1=0.009, radius2=0.007, depth=0.32)
        for v in res_p["verts"]:
            v.co = ctr + Vector((v.co.x, v.co.y, v.co.z - 0.16))
        for f in set(f for v in res_p["verts"] for f in v.link_faces):
            for lp in f.loops:
                lp[uv_ref].uv = (0.96, 0.50)

# 2 Top Crown Butterflies on picks (top-left & top-right, matching image_2ce91d.png!)
add_butterfly(bm, uv_layer, (-0.42, -0.10, Z_TOP_1 + 0.18), Euler((math.radians(78), math.radians(-18), math.radians(-22)), 'XYZ'), scale=0.22, fold_deg=36.0, add_pick=True)
add_butterfly(bm, uv_layer, (0.36, -0.06, Z_TOP_1 + 0.21), Euler((math.radians(82), math.radians(14), math.radians(18)), 'XYZ'), scale=0.25, fold_deg=34.0, add_pick=True)

# 4 Cascading Butterflies along the sides of both tiers (matching reference layout!)
side_butterflies = [
    # (angle_rad, radius, z, scale, tilt_z_deg)
    (-math.pi * 0.5 + 0.58, R_TOP + 0.032, Z_TOP_0 + H_TOP * 0.68, 0.21, -24.0),  # Top tier upper-right
    (-math.pi * 0.5 - 0.44, R_TOP + 0.045, Z_TOP_0 + H_TOP * 0.12, 0.20, 26.0),   # Top tier lower-left
    (-math.pi * 0.5 + 0.24, R_BOT + 0.125, Z_BOT_1 - 0.06,         0.23, -18.0),  # Bottom tier upper-right
    (-math.pi * 0.5 - 0.62, R_BOT + 0.125, Z_BOT_0 + 0.24,         0.21, 28.0),   # Bottom tier lower-left
    (math.pi * 0.5 + 0.42,  R_TOP + 0.035, Z_TOP_0 + H_TOP * 0.52, 0.20, -20.0),  # Back accent (looks great rotating 360!)
    (math.pi * 0.5 - 0.48,  R_BOT + 0.125, Z_BOT_0 + 0.58,         0.21, 22.0),   # Back accent lower
]
for ang, rad_b, z_b, sc_b, roll_deg in side_butterflies:
    n_out = Vector((math.cos(ang), math.sin(ang), 0.12)).normalized()
    up_v = Vector((0.0, 0.0, 1.0))
    right_v = up_v.cross(n_out).normalized()
    real_up = n_out.cross(right_v).normalized()
    # Local +X = right, +Y = up, +Z = outward normal
    basis = Euler((0.0, 0.0, 0.0), 'XYZ').to_matrix()
    basis[0][0], basis[1][0], basis[2][0] = right_v.x, right_v.y, right_v.z
    basis[0][1], basis[1][1], basis[2][1] = real_up.x, real_up.y, real_up.z
    basis[0][2], basis[1][2], basis[2][2] = n_out.x, n_out.y, n_out.z
    roll_m = Euler((0.0, 0.0, math.radians(roll_deg)), 'XYZ').to_matrix()
    add_butterfly(bm, uv_layer, (math.cos(ang) * rad_b, math.sin(ang) * rad_b, z_b), basis @ roll_m, scale=sc_b, fold_deg=32.0)

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(bf_mesh)
bm.free()
for p in bf_mesh.polygons:
    p.use_smooth = True

# 512x512 Pink Butterfly Wing + Metallic Gold Foil Trim PBR Maps
BF_H = BF_W = 512
bf_v = np.linspace(0.0, 1.0, BF_H, dtype=np.float32)[:, None]
bf_u = np.linspace(0.0, 1.0, BF_W, dtype=np.float32)[None, :]
wy_g = (bf_v - 0.5) * 2.0
wx_g = bf_u

# Distance to outer wing contour polyline for a sharp metallic gold foil border
edge_dist = np.full((BF_H, BF_W), 9.0, dtype=np.float32)
for i in range(len(WING_OUTLINE) - 1):
    ax, ay = WING_OUTLINE[i]
    bx, by = WING_OUTLINE[i + 1]
    d_seg = sd_capsule(wx_g, wy_g, ax, ay, bx, by, 0.0)
    edge_dist = np.minimum(edge_dist, d_seg)

gold_trim = 1.0 - smoothstep(0.042, 0.062, edge_dist)
# Delicate rose wing veins radiating from wing root (0.0, 0.0)
ang_w = np.arctan2(wy_g, wx_g + 0.04)
rad_w = np.sqrt(wx_g * wx_g + wy_g * wy_g)
vein_lines = smoothstep(0.86, 0.97, np.abs(np.cos(ang_w * 7.0))) * smoothstep(0.08, 0.25, rad_w) * (1.0 - gold_trim)
n_wing = fbm_2d(BF_H, BF_W, 12, octaves=3, seed=444)

pink_pale = np.array([1.00, 0.80, 0.88], dtype=np.float32)
pink_mid = np.array([0.97, 0.58, 0.75], dtype=np.float32)
pink_vein = np.array([0.80, 0.34, 0.54], dtype=np.float32)
gold_foil = np.array([0.96, 0.80, 0.34], dtype=np.float32)

grad_w = np.clip(rad_w * 0.95, 0.0, 1.0)[:, :, None]
bf_col = pink_pale * (1.0 - grad_w) + pink_mid * grad_w
bf_col = bf_col * (1.0 - vein_lines[:, :, None] * 0.45) + pink_vein * (vein_lines[:, :, None] * 0.45)
bf_col = bf_col * (1.0 - gold_trim[:, :, None]) + gold_foil * gold_trim[:, :, None]

bf_normal = height_to_normal(gold_trim * 0.65 + vein_lines * 0.25 + n_wing * 0.10, strength=1.2)
bf_metal = np.clip(gold_trim * 0.95, 0.0, 1.0)
bf_rough = np.clip(0.42 * (1.0 - gold_trim) + 0.18 * gold_trim + 0.06 * n_wing, 0.14, 0.55)
bf_ao = np.ones((BF_H, BF_W), dtype=np.float32) * 0.96
bf_orm = np.stack([bf_ao, bf_rough, bf_metal], axis=-1)

bf_mat = build_pbr_material(
    "GoldTrimPinkButterfly",
    bf_col, bf_normal, bf_orm,
    normal_strength=0.45, coat_weight=0.65, coat_rough=0.14
)
bf_mat.use_backface_culling = False
bf_obj.data.materials.append(bf_mat)

# ---------------------------------------------------------------------------
# 8. Iridescent White Sugar Pearls (SugarPearls)
# ---------------------------------------------------------------------------
pearl_mesh = bpy.data.meshes.new("SugarPearlsMesh")
pearl_obj = bpy.data.objects.new("SugarPearls", pearl_mesh)
bpy.context.collection.objects.link(pearl_obj)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()

def add_pearl(pos, radius):
    res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=radius)
    ctr = Vector(pos)
    for v in res["verts"]:
        v.co += ctr

# 46 pearls clustered richly around the tier seam collar (signature detail in image_2ce91d.png!)
for i in range(46):
    a = (i / 46.0) * math.tau + float(rng.uniform(-0.08, 0.08))
    r_p = R_TOP + float(rng.uniform(0.035, 0.175))
    z_p = Z_BOT_1 + float(rng.uniform(0.065, 0.115))
    rad_p = float(rng.choice([0.017, 0.022, 0.028, 0.038], p=[0.40, 0.32, 0.20, 0.08]))
    add_pearl((math.cos(a) * r_p, math.sin(a) * r_p, z_p), rad_p)

# 18 pearls gracefully scattered across the blush-pink top tier (avoiding front HK plaque)
for i in range(18):
    a = (i / 18.0) * math.tau + float(rng.uniform(-0.14, 0.14))
    z_p = Z_TOP_0 + float(rng.uniform(0.18, H_TOP - 0.10))
    # Keep clear of the front-center Hello Kitty plaque
    diff_front = abs(math.atan2(math.sin(a + math.pi * 0.5), math.cos(a + math.pi * 0.5)))
    if diff_front < 0.45 and abs(z_p - (Z_TOP_0 + H_TOP * 0.50)) < 0.34:
        z_p = Z_TOP_1 - 0.10
    add_pearl((math.cos(a) * (R_TOP + 0.012), math.sin(a) * (R_TOP + 0.012), z_p), float(rng.uniform(0.018, 0.028)))

# 34 pearls tucked across the coral-rose piped rosettes of the bottom tier
for i in range(34):
    a = (i / 34.0) * math.tau + float(rng.uniform(-0.10, 0.10))
    z_p = Z_BOT_0 + float(rng.uniform(0.14, H_BOT - 0.06))
    diff_front = abs(math.atan2(math.sin(a + math.pi * 0.5), math.cos(a + math.pi * 0.5)))
    if diff_front < 0.34 and abs(z_p - (Z_BOT_0 + H_BOT * 0.36)) < 0.28:
        continue
    add_pearl((math.cos(a) * (R_BOT + 0.102), math.sin(a) * (R_BOT + 0.102), z_p), float(rng.uniform(0.018, 0.032)))

for f in bm.faces:
    for lp in f.loops:
        lp[uv_layer].uv = (0.5, 0.5)

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(pearl_mesh)
bm.free()
for p in pearl_mesh.polygons:
    p.use_smooth = True

PR_S = 64
pr_col = np.ones((PR_S, PR_S, 3), dtype=np.float32) * np.array([0.995, 0.985, 0.99], dtype=np.float32)
pr_nrm = np.ones((PR_S, PR_S, 3), dtype=np.float32) * np.array([0.5, 0.5, 1.0], dtype=np.float32)
pr_orm = np.stack([
    np.ones((PR_S, PR_S), dtype=np.float32) * 0.98,
    np.ones((PR_S, PR_S), dtype=np.float32) * 0.11,
    np.ones((PR_S, PR_S), dtype=np.float32) * 0.18,
], axis=-1)

pearl_mat = build_pbr_material(
    "IridescentSugarPearls",
    pr_col, pr_nrm, pr_orm,
    normal_strength=0.1, coat_weight=1.0, coat_rough=0.04
)
pearl_obj.data.materials.append(pearl_mat)

# ---------------------------------------------------------------------------
# 9. Root Group, Exact Anchors & Physics Metadata
# ---------------------------------------------------------------------------
root = bpy.data.objects.new("HelloKittyCakeRoot", None)
bpy.context.collection.objects.link(root)

root["physics_mass"] = 1.65
root["physics_restitution"] = 0.16
root["physics_friction"] = 0.78
root["physics_collider_radius"] = 1.08
root["cake_top_z"] = Z_TOP_1

for child in (
    board_obj,
    bot_obj,
    ros_obj,
    top_obj,
    kitty_top_obj,
    kitty_bot_obj,
    bf_obj,
    pearl_obj,
):
    child.parent = root

def add_anchor(name, loc, rot=(0.0, 0.0, 0.0)):
    empty = bpy.data.objects.new(name, None)
    empty.location = loc
    empty.rotation_euler = rot
    empty.parent = root
    bpy.context.collection.objects.link(empty)
    return empty

# Flag nestled gracefully between the two crown butterflies
add_anchor("Anchor_Flag", (0.0, 0.06, Z_TOP_1 - 0.22), (0.02, 0.03, 0.0))
add_anchor("Anchor_Sparkle", (0.0, 0.0, Z_TOP_1 + 0.04))

# ---------------------------------------------------------------------------
# 10. Export GLB (Tangents, Packed PNG PBR Textures, Draco & Extras)
# ---------------------------------------------------------------------------
output_path = r"C:\Projects\topas-next\public\models\hello-kitty-cake.glb"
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
print("Perfected 2-Tier Hello Kitty Cake GLB exported:", output_path)