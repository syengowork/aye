import math
import os
import struct
import tempfile
import zlib
import bpy  # type: ignore
import bmesh  # type: ignore
import numpy as np  # type: ignore
from mathutils import Vector  # type: ignore

# ---------------------------------------------------------------------------
# 1. Clean scene
# ---------------------------------------------------------------------------
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for block in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.node_groups):
    for item in list(block):
        block.remove(item)

# ---------------------------------------------------------------------------
# 2. Vectorized PBR texture helpers + deterministic PNG packing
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

def s_smooth(edge0, edge1, x):
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0 + 1e-8)))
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

# ---------------------------------------------------------------------------
# 3. Watermelon Wedge Geometry Layout & Seed Placement Plan
# ---------------------------------------------------------------------------
# Stands upright in Blender XZ plane (maps to Three.js XY):
# Pointed juicy tip near +Z, curved green rind curving along -Z, thickness along Y.
R_MELON = 0.98
APEX_Z = 0.50
SPAN = math.radians(66.0)
A_MIN = -math.pi * 0.5 - SPAN * 0.5
A_MAX = -math.pi * 0.5 + SPAN * 0.5
RHO_TIP = 0.032  # Softly blunted realistic cut tip (avoids degenerate zero-area pole triangles)

rng = np.random.default_rng(2026)

# Pre-plan all 3D seeds on both faces so we can sculpt matching juicy dimples into the flesh!
# Each seed record: (side_sign, rho, s_ang, x, z, alpha, is_immature, scale, yaw_jit)
seeds_data = []
for side in (-1.0, 1.0):
    # Outer mature seed arc (~8 glossy dark seeds)
    n_outer = 8
    for idx in range(n_outer):
        s_ang = (idx + 0.5) / n_outer + float(rng.uniform(-0.045, 0.045))
        s_ang = max(0.11, min(0.89, s_ang))
        rho = float(rng.uniform(0.55, 0.72))
        a = A_MIN + s_ang * SPAN
        x = math.cos(a) * rho * R_MELON
        z = APEX_Z + math.sin(a) * rho * R_MELON
        seeds_data.append((side, rho, s_ang, x, z, a, False, float(rng.uniform(0.92, 1.15)), float(rng.uniform(-0.22, 0.22))))

    # Inner mixed arc (~4 dark mature seeds + 3 tiny pale cream immature seeds)
    n_inner = 7
    for idx in range(n_inner):
        s_ang = (idx + 0.5) / n_inner + float(rng.uniform(-0.055, 0.055))
        s_ang = max(0.16, min(0.84, s_ang))
        rho = float(rng.uniform(0.32, 0.50))
        a = A_MIN + s_ang * SPAN
        x = math.cos(a) * rho * R_MELON
        z = APEX_Z + math.sin(a) * rho * R_MELON
        immature = (idx % 2 == 1)
        sc = float(rng.uniform(0.58, 0.76)) if immature else float(rng.uniform(0.85, 1.05))
        seeds_data.append((side, rho, s_ang, x, z, a, immature, sc, float(rng.uniform(-0.26, 0.26))))

def flesh_half_thickness(rho, s_ang, x, z, side_sign):
    """Smoothly tapered slice thickness + soft edge bevel + pulp fracture + seed pocket dimples."""
    # Classic wedge taper: thicker at rind (0.145), thinner toward juicy tip (0.068)
    hy = 0.068 + 0.077 * (rho ** 0.85)
    # Soft rounded bevel along left/right cut edges and tip
    edge_s = min(s_ang, 1.0 - s_ang)
    bevel_s = 1.0 - 0.14 * (max(0.0, 1.0 - edge_s / 0.09) ** 2.0)
    bevel_t = 1.0 - 0.16 * (max(0.0, 1.0 - (rho - RHO_TIP) / 0.08) ** 2.0)
    hy *= bevel_s * bevel_t

    # Subtle crystalline fractured-flesh surface ripple on interior red pulp
    pulp_mask = s_smooth(0.06, 0.22, rho) * s_smooth(0.92, 0.78, rho)
    pulp = (
        0.0045 * math.sin(x * 28.0 + z * 24.0 + side_sign * 1.4) * math.cos(x * 19.0 - z * 31.0)
        + 0.0028 * math.sin(x * 52.0 - z * 47.0 + side_sign * 2.7)
    ) * pulp_mask
    hy += pulp

    # Physical dimple pocket beneath each seed on this face
    for s_side, _, _, sx, sz, _, is_imm, sc, _ in seeds_data:
        if s_side != side_sign:
            continue
        d2 = (x - sx) ** 2 + (z - sz) ** 2
        if d2 < 0.0045:
            depth = (0.006 if is_imm else 0.013) * sc
            hy -= depth * math.exp(-d2 / (0.026 * sc) ** 2)

    return max(0.022, hy)

def flesh_uv(x, z):
    """Distortion-free planar UV matching the 512x512 radial texture coordinate system."""
    u = 0.5 + x / 1.28
    v = 0.94 + (z - APEX_Z) / 1.14
    return (max(0.005, min(0.995, u)), max(0.005, min(0.995, v)))

# ---------------------------------------------------------------------------
# 4. Juicy Red Watermelon Flesh + Pale-Green/White Pith (WatermelonFlesh)
# ---------------------------------------------------------------------------
flesh_mesh = bpy.data.meshes.new("WatermelonFleshMesh")
flesh_obj = bpy.data.objects.new("WatermelonFlesh", flesh_mesh)
bpy.context.collection.objects.link(flesh_obj)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()

NR = 24
NA = 30
front_grid = []
back_grid = []

for j in range(NR + 1):
    t_r = j / NR
    rho = RHO_TIP + t_r * (1.0 - RHO_TIP)
    f_row = []
    b_row = []
    for i in range(NA + 1):
        s_ang = i / NA
        a = A_MIN + s_ang * SPAN
        x = math.cos(a) * rho * R_MELON
        z = APEX_Z + math.sin(a) * rho * R_MELON
        hy_f = flesh_half_thickness(rho, s_ang, x, z, 1.0)
        hy_b = flesh_half_thickness(rho, s_ang, x, z, -1.0)
        f_row.append(bm.verts.new((x, hy_f, z)))
        b_row.append(bm.verts.new((x, -hy_b, z)))
    front_grid.append(f_row)
    back_grid.append(b_row)

def set_face_planar_uv(face):
    for lp in face.loops:
        lp[uv_layer].uv = flesh_uv(lp.vert.co.x, lp.vert.co.z)

# Front (+Y) and Back (-Y) cut faces
for j in range(NR):
    for i in range(NA):
        ff = bm.faces.new((front_grid[j][i], front_grid[j + 1][i], front_grid[j + 1][i + 1], front_grid[j][i + 1]))
        set_face_planar_uv(ff)
        fb = bm.faces.new((back_grid[j][i], back_grid[j][i + 1], back_grid[j + 1][i + 1], back_grid[j + 1][i]))
        set_face_planar_uv(fb)

# Close Left (i = 0) and Right (i = NA) straight cut walls
for j in range(NR):
    fl = bm.faces.new((front_grid[j][0], back_grid[j][0], back_grid[j + 1][0], front_grid[j + 1][0]))
    set_face_planar_uv(fl)
    fr = bm.faces.new((front_grid[j][NA], front_grid[j + 1][NA], back_grid[j + 1][NA], back_grid[j][NA]))
    set_face_planar_uv(fr)

# Close Tip cap (j = 0) and Outer Arc edge (j = NR, tucked neatly inside the rind shell)
for i in range(NA):
    ftip = bm.faces.new((front_grid[0][i], front_grid[0][i + 1], back_grid[0][i + 1], back_grid[0][i]))
    set_face_planar_uv(ftip)
    fout = bm.faces.new((front_grid[NR][i], back_grid[NR][i], back_grid[NR][i + 1], front_grid[NR][i + 1]))
    set_face_planar_uv(fout)

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(flesh_mesh)
bm.free()
for p in flesh_mesh.polygons:
    p.use_smooth = True

# Procedural 512x512 Juicy Watermelon Flesh + White/Pale-Green Pith PBR Maps
FH = FW = 512
fv = np.linspace(0.0, 1.0, FH, dtype=np.float32)[:, None]
fu = np.linspace(0.0, 1.0, FW, dtype=np.float32)[None, :]

dx_g = (fu - 0.5) * 1.28
dz_g = (fv - 0.94) * 1.14
rho_g = np.sqrt(dx_g * dx_g + dz_g * dz_g) / R_MELON
ang_g = np.arctan2(dz_g, dx_g)

n_macro = fbm_2d(FH, FW, 8, octaves=4, seed=101)
n_vein = fbm_2d(FH, FW, 18, octaves=3, seed=113)
n_grain = fbm_2d(FH, FW, 72, octaves=3, seed=127)
n_spark = value_noise_2d(FH, FW, 128, 128, seed=139)

# Subtle organic waviness on the red-to-pith boundary (real watermelons aren't compass-perfect!)
rho_w = rho_g + (n_macro - 0.5) * 0.042 + (n_vein - 0.5) * 0.016

# Radiating fibrous pale-pink pulp veins + heart swirl
vein_pattern = np.abs(np.sin(ang_g * 11.0 + n_macro * 3.8)) ** 5.0 * smoothstep(0.10, 0.45, rho_w) * (1.0 - smoothstep(0.74, 0.88, rho_w))

# Authentic watermelon color palette (sRGB calibrated for studio lighting)
ruby_core = np.array([0.84, 0.11, 0.19], dtype=np.float32)
crimson_bright = np.array([0.94, 0.19, 0.27], dtype=np.float32)
vein_pink = np.array([0.98, 0.48, 0.52], dtype=np.float32)
coral_trans = np.array([0.97, 0.64, 0.66], dtype=np.float32)
pith_white = np.array([0.92, 0.95, 0.83], dtype=np.float32)
pith_green = np.array([0.66, 0.82, 0.44], dtype=np.float32)

# Core ruby-crimson variation + crystalline sugar highlight specks
flesh_col = ruby_core * (1.0 - n_macro[:, :, None] * 0.62) + crimson_bright * (n_macro[:, :, None] * 0.62)
flesh_col = flesh_col * (1.0 - vein_pattern[:, :, None] * 0.34) + vein_pink * (vein_pattern[:, :, None] * 0.34)

# Sugar-crystal sparkle flecks across the red flesh
crystal_hi = smoothstep(0.76, 0.94, n_spark) * (1.0 - smoothstep(0.78, 0.88, rho_w))
flesh_col = np.clip(flesh_col + crystal_hi[:, :, None] * 0.12, 0.0, 1.0)

# Radial transition: ruby red -> soft pink band (0.81..0.88) -> pale white-green pith (0.88..0.95) -> light green inner rind (0.95..1.0)
m_coral = smoothstep(0.79, 0.87, rho_w)[:, :, None]
m_pith = smoothstep(0.86, 0.92, rho_w)[:, :, None]
m_igreen = smoothstep(0.94, 0.995, rho_w)[:, :, None]

flesh_col = flesh_col * (1.0 - m_coral) + coral_trans * m_coral
flesh_col = flesh_col * (1.0 - m_pith) + pith_white * m_pith
flesh_col = flesh_col * (1.0 - m_igreen) + pith_green * m_igreen

# Subtle darkening inside the seed cavities (baked contact AO around every seed!)
seed_ao = np.ones((FH, FW), dtype=np.float32)
for _, _, _, sx, sz, _, is_imm, sc, _ in seeds_data:
    d2_s = (dx_g - sx) ** 2 + (dz_g - (sz - APEX_Z)) ** 2
    cavity = np.exp(-d2_s / (0.025 * sc) ** 2) * (0.14 if is_imm else 0.32)
    seed_ao = np.minimum(seed_ao, 1.0 - cavity)

flesh_col = flesh_col * (0.84 + 0.16 * seed_ao[:, :, None])

# Granular wet watermelon flesh height -> crisp Normal map
flesh_height = (
    n_grain * 0.50 * (1.0 - m_pith[:, :, 0] * 0.65)
    + n_vein * 0.25
    + n_spark * 0.25 * (1.0 - m_pith[:, :, 0] * 0.5)
)
flesh_normal = height_to_normal(flesh_height, strength=2.6)

# Wet juicy flesh (low roughness ~0.16..0.28), firmer slightly more matte white pith (~0.36)
flesh_rough = 0.17 + 0.12 * n_grain + 0.14 * m_pith[:, :, 0] - 0.05 * crystal_hi
flesh_rough = np.clip(flesh_rough, 0.10, 0.45)
flesh_ao = np.clip(seed_ao * (0.90 + 0.10 * n_macro), 0.58, 1.0)
flesh_orm = np.stack([flesh_ao, flesh_rough, np.zeros((FH, FW), dtype=np.float32)], axis=-1)

flesh_mat = build_pbr_material(
    "JuicyWatermelonFlesh",
    flesh_col, flesh_normal, flesh_orm,
    normal_strength=0.95, coat_weight=0.96, coat_rough=0.07
)
flesh_obj.data.materials.append(flesh_mat)

# ---------------------------------------------------------------------------
# 5. Curved Striped Dark & Light Green Watermelon Rind (WatermelonRind)
# ---------------------------------------------------------------------------
rind_mesh = bpy.data.meshes.new("WatermelonRindMesh")
rind_obj = bpy.data.objects.new("WatermelonRind", rind_mesh)
bpy.context.collection.objects.link(rind_obj)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()

NA_R = 36
PROF_OUT = 10
rind_rings = []

for i in range(NA_R + 1):
    s_ang = i / NA_R
    # Slight overlap past the exact cut ends for a clean crisp skin rim
    a = (A_MIN - 0.004) + s_ang * (SPAN + 0.008)
    ca, sa = math.cos(a), math.sin(a)
    hy_outer = 0.068 + 0.077  # 0.145 at rho = 1.0
    edge_s = min(s_ang, 1.0 - s_ang)
    hy_outer *= (1.0 - 0.11 * (max(0.0, 1.0 - edge_s / 0.08) ** 2.0))

    loop_v = []
    # Outer domed cylindrical skin arc from back (-Y) to front (+Y)
    for k in range(PROF_OUT + 1):
        tk = k / PROF_OUT
        phi = -math.pi * 0.5 + tk * math.pi
        r_pt = R_MELON + 0.028 * math.cos(phi)
        y_pt = math.sin(phi) * (hy_outer + 0.008)
        loop_v.append((bm.verts.new((ca * r_pt, y_pt, APEX_Z + sa * r_pt)), tk))

    # Front lip tuck + inner wall tucked inside flesh + back lip tuck (watertight solid shell)
    for r_in, y_in, v_uv in (
        (R_MELON - 0.016,  hy_outer + 0.003, 0.96),
        (R_MELON - 0.026,  hy_outer * 0.45,  0.70),
        (R_MELON - 0.026, -hy_outer * 0.45,  0.30),
        (R_MELON - 0.016, -hy_outer - 0.003, 0.04),
    ):
        loop_v.append((bm.verts.new((ca * r_in, y_in, APEX_Z + sa * r_in)), v_uv))

    rind_rings.append(loop_v)

n_loop = len(rind_rings[0])
for i in range(NA_R):
    u0, u1 = i / NA_R, (i + 1) / NA_R
    for k in range(n_loop):
        nk = (k + 1) % n_loop
        v00, uv00 = rind_rings[i][k]
        v10, uv10 = rind_rings[i + 1][k]
        v11, uv11 = rind_rings[i + 1][nk]
        v01, uv01 = rind_rings[i][nk]
        f = bm.faces.new((v00, v10, v11, v01))
        f.loops[0][uv_layer].uv = (u0, uv00)
        f.loops[1][uv_layer].uv = (u1, uv10)
        f.loops[2][uv_layer].uv = (u1, uv11)
        f.loops[3][uv_layer].uv = (u0, uv01)

# Watertight end caps at left & right cut faces of the rind
f_l = bm.faces.new([v for v, _ in reversed(rind_rings[0])])
for lp in f_l.loops:
    lp[uv_layer].uv = (0.02, 0.5)
f_r = bm.faces.new([v for v, _ in rind_rings[-1]])
for lp in f_r.loops:
    lp[uv_layer].uv = (0.98, 0.5)

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(rind_mesh)
bm.free()
for p in rind_mesh.polygons:
    p.use_smooth = True

# Procedural 256x512 Striped Dark & Light Green Watermelon Rind PBR Maps
RH, RW = 256, 512
rv = np.linspace(0.0, 1.0, RH, dtype=np.float32)[:, None]
ru = np.linspace(0.0, 1.0, RW, dtype=np.float32)[None, :]

n_rind = fbm_2d(RH, RW, 8, octaves=4, seed=203)
n_jagged = fbm_2d(RH, RW, 28, octaves=4, seed=217)
n_mottle = fbm_2d(RH, RW, 56, octaves=2, seed=229)

# Signature jagged marbled Crimson-Sweet watermelon stripes running across the rind
stripe_coord = ru * 5.2 + rv * 1.15 + (n_rind - 0.5) * 0.55 + (n_jagged - 0.5) * 0.34
stripe_wave = 0.5 + 0.5 * np.sin(stripe_coord * math.tau)
dark_stripe = smoothstep(0.36, 0.62, stripe_wave)

green_light = np.array([0.46, 0.72, 0.25], dtype=np.float32)
green_lime = np.array([0.58, 0.79, 0.34], dtype=np.float32)
green_dark = np.array([0.08, 0.30, 0.11], dtype=np.float32)
green_deep = np.array([0.04, 0.19, 0.07], dtype=np.float32)

light_band = green_light * (1.0 - n_mottle[:, :, None] * 0.55) + green_lime * (n_mottle[:, :, None] * 0.55)
dark_band = green_dark * (1.0 - n_jagged[:, :, None] * 0.55) + green_deep * (n_jagged[:, :, None] * 0.55)
rind_col = light_band * (1.0 - dark_stripe[:, :, None]) + dark_band * dark_stripe[:, :, None]

# Subtle pale-green highlight right along the thin cut edges (v near 0 or 1)
edge_cut_m = (1.0 - smoothstep(0.04, 0.10, rv)) + smoothstep(0.90, 0.96, rv)
rind_col = rind_col * (1.0 - edge_cut_m[:, :, None] * 0.30) + green_lime * (edge_cut_m[:, :, None] * 0.30)

rind_height = n_rind * 0.55 + n_mottle * 0.30 + dark_stripe * 0.15
rind_normal = height_to_normal(rind_height, strength=1.15)
rind_rough = np.clip(0.24 + 0.14 * n_mottle, 0.16, 0.42)
rind_ao = np.clip(0.88 + 0.12 * n_rind, 0.78, 1.0)
rind_orm = np.stack([rind_ao, rind_rough, np.zeros((RH, RW), dtype=np.float32)], axis=-1)

rind_mat = build_pbr_material(
    "StripedWatermelonRind",
    rind_col, rind_normal, rind_orm,
    normal_strength=0.55, coat_weight=0.72, coat_rough=0.16
)
rind_obj.data.materials.append(rind_mat)

# ---------------------------------------------------------------------------
# 6. Sculpted 3D Glossy Teardrop Watermelon Seeds (WatermelonSeeds)
# ---------------------------------------------------------------------------
seeds_mesh = bpy.data.meshes.new("WatermelonSeedsMesh")
seeds_obj = bpy.data.objects.new("WatermelonSeeds", seeds_mesh)
bpy.context.collection.objects.link(seeds_obj)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()

for s_side, rho, s_ang, sx, sz, a, is_immature, sc, yaw_jit in seeds_data:
    # Surface Y height right at the dimpled seed pocket
    hy_pocket = flesh_half_thickness(rho, s_ang, sx, sz, s_side)
    # Seed center sits embedded slightly inside the dimple so the glossy belly protrudes cleanly
    seed_ctr = Vector((sx, s_side * (hy_pocket + 0.002 * sc), sz))

    # Right-handed local basis: inward_v (+Z local = pointed seed tip aimed toward melon apex!)
    a_tilted = a + yaw_jit
    inward_v = Vector((-math.cos(a_tilted), 0.0, -math.sin(a_tilted))).normalized()
    normal_v = Vector((0.0, s_side, 0.0))
    tang_v = normal_v.cross(inward_v).normalized()

    before_verts = set(bm.verts)
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    seed_verts = [v for v in bm.verts if v not in before_verts]

    seed_len = 0.044 * sc
    seed_wid = 0.025 * sc
    seed_thk = 0.012 * sc

    for v in seed_verts:
        lx, ly, lz = v.co.x, v.co.y, v.co.z
        # Teardrop taper: plump rounded bottom (lz = -1), pointed tip (lz = +1)
        t_len = (lz + 1.0) * 0.5
        taper = (1.0 - 0.62 * (t_len ** 1.55)) * (0.86 + 0.14 * math.sin(t_len * math.pi))
        # Subtle pinched almond rim around the seed perimeter
        rim_pinch = 0.80 + 0.20 * (1.0 - min(1.0, lx * lx + lz * lz))
        px = lx * seed_wid * taper
        py = ly * seed_thk * rim_pinch
        pz = lz * seed_len
        v.co = seed_ctr + tang_v * px + normal_v * py + inward_v * pz

    # UV mapping: mature dark seeds use u in [0.05..0.45], immature cream seeds use u in [0.55..0.95]
    seed_faces = set(f for v in seed_verts for f in v.link_faces)
    for f in seed_faces:
        for lp in f.loops:
            # Map radial distance from seed center to v so dark seeds get a realistic warm chestnut rim
            rel = lp.vert.co - seed_ctr
            v_pos = max(0.05, min(0.95, 0.5 + rel.dot(inward_v) / (seed_len * 2.1)))
            u_pos = 0.75 if is_immature else (0.14 + 0.22 * (1.0 - abs(rel.dot(normal_v)) / max(seed_thk, 1e-4)))
            lp[uv_layer].uv = (u_pos, v_pos)

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(seeds_mesh)
bm.free()
for p in seeds_mesh.polygons:
    p.use_smooth = True

# 128x128 Mature Espresso-Black + Immature Ivory-Cream Seed PBR Maps
SH = SW = 128
su = np.linspace(0.0, 1.0, SW, dtype=np.float32)[None, :]
n_sd = fbm_2d(SH, SW, 10, octaves=3, seed=333)

seed_black = np.array([0.075, 0.045, 0.038], dtype=np.float32)
seed_chestnut = np.array([0.22, 0.11, 0.065], dtype=np.float32)
seed_ivory = np.array([0.94, 0.89, 0.74], dtype=np.float32)

mature_col = seed_black * (1.0 - smoothstep(0.22, 0.42, su)[:, :, None]) + seed_chestnut * smoothstep(0.22, 0.42, su)[:, :, None]
is_imm_m = smoothstep(0.48, 0.52, su)[:, :, None]
seed_col = mature_col * (1.0 - is_imm_m) + seed_ivory * is_imm_m
seed_col = seed_col * (0.92 + 0.14 * n_sd[:, :, None])

seed_normal = height_to_normal(n_sd, strength=0.45)
seed_rough = np.clip(0.10 + 0.08 * n_sd + 0.14 * is_imm_m[:, :, 0], 0.07, 0.34)
seed_ao = np.ones((SH, SW), dtype=np.float32) * 0.96
seed_orm = np.stack([seed_ao, seed_rough, np.zeros((SH, SW), dtype=np.float32)], axis=-1)

seeds_mat = build_pbr_material(
    "GlossyWatermelonSeeds",
    seed_col, seed_normal, seed_orm,
    normal_strength=0.25, coat_weight=1.0, coat_rough=0.05
)
seeds_obj.data.materials.append(seeds_mat)

# ---------------------------------------------------------------------------
# 7. Root Group & Physics Metadata
# ---------------------------------------------------------------------------
root = bpy.data.objects.new("WatermelonSliceRoot", None)
bpy.context.collection.objects.link(root)

root["physics_mass"] = 0.42
root["physics_restitution"] = 0.25
root["physics_friction"] = 0.55
root["physics_collider_radius"] = 0.56

for child in (flesh_obj, rind_obj, seeds_obj):
    child.parent = root

# ---------------------------------------------------------------------------
# 8. Export GLB (Tangents, Packed PNG PBR Textures, Draco & Extras)
# ---------------------------------------------------------------------------
output_path = r"C:\Projects\topas-next\public\models\watermelon-slice.glb"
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
print("Perfected Watermelon Slice GLB exported:", output_path)