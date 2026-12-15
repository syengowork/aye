import math
import os
import struct
import tempfile
import zlib
import bpy  # type: ignore
import bmesh  # type: ignore
import numpy as np  # type: ignore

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

def height_to_normal(height_map, strength=2.2):
    # Central difference gradients (wrap horizontally, clamp vertically)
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
    """Writes a (H, W, 3) float32 [0..1] array (row 0 = UV v=0 bottom) to an 8-bit RGB PNG."""
    arr = np.clip(np.round(rgb_float * 255.0), 0, 255).astype(np.uint8)
    # Flip vertically so row 0 (UV v=0) maps to the bottom of the PNG image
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

def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0 + 1e-8), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)

# ---------------------------------------------------------------------------
# 3. Hand-Thrown Stoneware Bowl with Recessed Foot Ring + Profile Physics API
# ---------------------------------------------------------------------------
BOWL_PROFILE = [
    (0.000, 0.036),  # 0: recessed underside center
    (0.490, 0.034),  # 1: inner foot recess
    (0.535, 0.000),  # 2: foot ring inner contact
    (0.615, 0.000),  # 3: foot ring outer contact
    (0.640, 0.032),  # 4: foot bevel
    (0.765, 0.135),  # 5: lower outer belly
    (0.895, 0.300),  # 6: mid outer belly
    (0.990, 0.520),  # 7: upper outer wall
    (1.038, 0.720),  # 8: outer shoulder
    (1.045, 0.788),  # 9: outer rim
    (1.005, 0.822),  # 10: rim crest
    (0.958, 0.790),  # 11: inner lip
    (0.942, 0.675),  # 12: upper inner wall
    (0.902, 0.485),  # 13: mid inner wall
    (0.815, 0.305),  # 14: lower inner wall
    (0.680, 0.182),  # 15: inner curve
    (0.520, 0.132),  # 16: inner floor edge
    (0.000, 0.126),  # 17: inner floor center
]

INNER_WALL = list(reversed(BOWL_PROFILE[11:]))

def bowl_inner_r(z_query):
    if z_query <= INNER_WALL[0][1]:
        return 0.0
    for i in range(len(INNER_WALL) - 1):
        r0, z0 = INNER_WALL[i]
        r1, z1 = INNER_WALL[i + 1]
        if z0 <= z_query <= z1:
            t = (z_query - z0) / max(z1 - z0, 1e-6)
            return r0 + (r1 - r0) * t
    return INNER_WALL[-1][0]

def bowl_inner_floor(r_query):
    if r_query <= INNER_WALL[0][0]:
        return INNER_WALL[0][1]
    for i in range(len(INNER_WALL) - 1):
        r0, z0 = INNER_WALL[i]
        r1, z1 = INNER_WALL[i + 1]
        if r0 <= r_query <= r1:
            t = (r_query - r0) / max(r1 - r0, 1e-6)
            return z0 + (z1 - z0) * t
    return INNER_WALL[-1][1]

arc_lengths = [0.0]
for i in range(1, len(BOWL_PROFILE)):
    dr = BOWL_PROFILE[i][0] - BOWL_PROFILE[i - 1][0]
    dz = BOWL_PROFILE[i][1] - BOWL_PROFILE[i - 1][1]
    arc_lengths.append(arc_lengths[-1] + math.hypot(dr, dz))
total_arc = arc_lengths[-1]
profile_v = [a / total_arc for a in arc_lengths]
v_foot_end = profile_v[4]
v_rim_crest = profile_v[10]
v_inner_well = profile_v[13]

bowl_mesh = bpy.data.meshes.new("BowlMesh")
bowl_obj = bpy.data.objects.new("Bowl", bowl_mesh)
bpy.context.collection.objects.link(bowl_obj)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()
SEGS = 72
rings = []

for idx, (r, z) in enumerate(BOWL_PROFILE):
    if r == 0.0:
        rings.append([bm.verts.new((0.0, 0.0, z))])
    else:
        ring = []
        wobble_amp = 0.0 if idx in (2, 3) else 0.007
        for i in range(SEGS):
            a = (i / SEGS) * math.tau
            wob = 1.0 + wobble_amp * (math.sin(a * 3.0 + z * 3.2) + 0.45 * math.cos(a * 5.0 - z * 2.0))
            dz_rim = 0.005 * math.sin(a * 2.0 + 0.6) if idx in (9, 10, 11) else 0.0
            ring.append(bm.verts.new((math.cos(a) * r * wob, math.sin(a) * r * wob, z + dz_rim)))
        rings.append(ring)

for idx in range(len(rings) - 1):
    r0, r1 = rings[idx], rings[idx + 1]
    v0, v1 = profile_v[idx], profile_v[idx + 1]
    if len(r0) == 1 and len(r1) > 1:
        for i in range(SEGS):
            ni = (i + 1) % SEGS
            f = bm.faces.new((r0[0], r1[ni], r1[i]))
            u0, u1 = i / SEGS, (i + 1) / SEGS
            f.loops[0][uv_layer].uv = ((u0 + u1) * 0.5, v0)
            f.loops[1][uv_layer].uv = (u1, v1)
            f.loops[2][uv_layer].uv = (u0, v1)
    elif len(r0) > 1 and len(r1) == 1:
        for i in range(SEGS):
            ni = (i + 1) % SEGS
            f = bm.faces.new((r0[i], r0[ni], r1[0]))
            u0, u1 = i / SEGS, (i + 1) / SEGS
            f.loops[0][uv_layer].uv = (u0, v0)
            f.loops[1][uv_layer].uv = (u1, v0)
            f.loops[2][uv_layer].uv = ((u0 + u1) * 0.5, v1)
    else:
        for i in range(SEGS):
            ni = (i + 1) % SEGS
            f = bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
            u0, u1 = i / SEGS, (i + 1) / SEGS
            f.loops[0][uv_layer].uv = (u0, v0)
            f.loops[1][uv_layer].uv = (u1, v0)
            f.loops[2][uv_layer].uv = (u1, v1)
            f.loops[3][uv_layer].uv = (u0, v1)

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(bowl_mesh)
bm.free()
for p in bowl_mesh.polygons:
    p.use_smooth = True

# Procedural 512x1024 Stoneware PBR maps (calibrated sRGB values for WebGL)
BH, BW = 512, 1024
v_grid = np.linspace(0.0, 1.0, BH, dtype=np.float32)[:, None]

n_clay = fbm_2d(BH, BW, 8, octaves=4, seed=11)
n_speck = fbm_2d(BH, BW, 48, octaves=3, seed=29)
wheel_rings = 0.5 + 0.5 * np.sin(v_grid * 190.0 + n_clay * 2.5)

foot_mask = 1.0 - smoothstep(v_foot_end - 0.02, v_foot_end + 0.03, v_grid)
rim_mask = np.exp(-((v_grid - v_rim_crest) / 0.030) ** 2)
inner_ao = 1.0 - 0.45 * smoothstep(v_inner_well - 0.04, 0.96, v_grid)
under_ao = 1.0 - 0.30 * foot_mask

glaze_dark = np.array([0.20, 0.165, 0.148], dtype=np.float32)
glaze_warm = np.array([0.33, 0.255, 0.215], dtype=np.float32)
raw_clay = np.array([0.60, 0.41, 0.29], dtype=np.float32)
rim_caramel = np.array([0.56, 0.36, 0.22], dtype=np.float32)
speck_col = np.array([0.70, 0.58, 0.46], dtype=np.float32)

bowl_col = glaze_dark * (1.0 - n_clay[:, :, None]) + glaze_warm * n_clay[:, :, None]
speck_dots = smoothstep(0.66, 0.84, n_speck)[:, :, None]
bowl_col = bowl_col * (1.0 - speck_dots * 0.48) + speck_col * (speck_dots * 0.48)
bowl_col = bowl_col * (1.0 - rim_mask[:, :, None] * 0.78) + rim_caramel * (rim_mask[:, :, None] * 0.78)
bowl_col = bowl_col * (1.0 - foot_mask[:, :, None] * 0.90) + raw_clay * (foot_mask[:, :, None] * 0.90)
bowl_col *= (0.82 + 0.18 * inner_ao[:, :, None])

bowl_height = wheel_rings * 0.32 + n_clay * 0.38 + n_speck * 0.25
bowl_normal = height_to_normal(bowl_height, strength=1.5)

bowl_rough = 0.28 + 0.12 * n_clay + 0.08 * (1.0 - wheel_rings)
bowl_rough = bowl_rough * (1.0 - foot_mask) + (0.84 + 0.08 * n_speck) * foot_mask
bowl_rough = np.clip(bowl_rough + rim_mask * 0.16, 0.20, 0.94)
bowl_ao = np.clip(inner_ao * under_ao * (0.92 + 0.08 * wheel_rings), 0.42, 1.0)
bowl_orm = np.stack([bowl_ao, bowl_rough, np.zeros((BH, BW), dtype=np.float32)], axis=-1)

bowl_mat = build_pbr_material(
    "KenyanStonewareBowl",
    bowl_col, bowl_normal, bowl_orm,
    normal_strength=0.65, coat_weight=0.45, coat_rough=0.20
)
bowl_obj.data.materials.append(bowl_mat)

# ---------------------------------------------------------------------------
# 4. Quad-Sphere Hand-Molded Kenyan Ugali (Zero Pole Pinch + Container Physics)
# ---------------------------------------------------------------------------
ugali_mesh = bpy.data.meshes.new("UgaliMesh")
ugali_obj = bpy.data.objects.new("Ugali", ugali_mesh)
bpy.context.collection.objects.link(ugali_obj)

bm = bmesh.new()
bmesh.ops.create_cube(bm, size=2.0)
bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=22, use_grid_fill=True)

STEW_LEVEL = 0.625
UGALI_BASE_R = 0.755
UGALI_EQUATOR_Z = 0.56
UGALI_CROWN_Z = 1.07

for v in bm.verts:
    v.co.normalize()
    nx, ny, nz = v.co.x, v.co.y, v.co.z
    phi = math.atan2(ny, nx)
    r_dir = math.hypot(nx, ny)

    asym = 1.0 + 0.022 * math.sin(phi * 2.0 + 0.5) + 0.012 * math.cos(phi * 3.0 - 0.8)

    if nz >= 0.0:
        t = nz
        z = UGALI_EQUATOR_Z + (UGALI_CROWN_Z - UGALI_EQUATOR_Z) * (t ** 0.74)
        r_shape = UGALI_BASE_R * ((1.0 - t ** 2.65) ** 0.43) * asym
        mwiko = (
            0.013 * math.sin(phi * 5.0 + t * 4.5) * math.sin(t * math.pi)
            + 0.008 * math.cos(nx * 6.5 - ny * 4.2) * (1.0 - t * 0.4)
            - 0.016 * (t ** 3.2)
        )
        z += mwiko
    else:
        t = -nz
        z = UGALI_EQUATOR_Z - (UGALI_EQUATOR_Z - 0.136) * (t ** 0.84)
        slump = 1.0 + 0.045 * math.exp(-((t - 0.25) / 0.22) ** 2)
        r_shape = UGALI_BASE_R * math.sqrt(max(0.0, 1.0 - t * t)) * asym * slump

    undul = (
        0.010 * math.sin(nx * 7.2 + 0.4) * math.cos(ny * 6.8 - 0.3) * math.cos(nz * 5.5)
        + 0.005 * math.sin((nx * 14.0 - ny * 11.0) + nz * 12.0)
        + 0.0025 * math.cos((nx + ny) * 26.0) * math.sin(nz * 22.0)
    )
    r_shape = max(0.0, r_shape + undul * 0.8)
    z += undul * 0.55

    floor_z = bowl_inner_floor(r_shape) + 0.010
    if z < floor_z:
        z = floor_z
    max_r = max(0.0, bowl_inner_r(z) - 0.032)
    if r_shape > max_r:
        r_shape = max_r

    if r_dir > 1e-6:
        v.co.x = (nx / r_dir) * r_shape
        v.co.y = (ny / r_dir) * r_shape
    else:
        v.co.x = 0.0
        v.co.y = 0.0
    v.co.z = z

uv_layer = bm.loops.layers.uv.verify()
for f in bm.faces:
    for loop in f.loops:
        co = loop.vert.co
        dx, dy, dz = co.x, co.y, co.z - UGALI_EQUATOR_Z
        mag = math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-8
        theta = math.acos(max(-1.0, min(1.0, dz / mag)))
        phi = math.atan2(dy, dx)
        rho = (theta / math.pi) * 0.47
        loop[uv_layer].uv = (0.5 + rho * math.cos(phi), 0.5 + rho * math.sin(phi))

bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(ugali_mesh)
bm.free()
for p in ugali_mesh.polygons:
    p.use_smooth = True

# Procedural 512x512 Maize-Meal Ugali PBR Maps
UH = UW = 512
uy = np.linspace(-1.0, 1.0, UH, dtype=np.float32)[:, None]
ux = np.linspace(-1.0, 1.0, UW, dtype=np.float32)[None, :]
rad_uv = np.sqrt(ux * ux + uy * uy)
ang_uv = np.arctan2(uy, ux)

n_macro = fbm_2d(UH, UW, 6, octaves=4, seed=101)
n_med = fbm_2d(UH, UW, 20, octaves=4, seed=202)
n_grain = fbm_2d(UH, UW, 72, octaves=3, seed=303)
n_pore = fbm_2d(UH, UW, 48, octaves=2, seed=404)

mwiko_streak = 0.5 + 0.5 * np.sin(rad_uv * 28.0 + np.sin(ang_uv * 4.0) * 1.4 + n_macro * 2.2)

ivory = np.array([0.96, 0.935, 0.86], dtype=np.float32)
warm_cream = np.array([0.91, 0.865, 0.765], dtype=np.float32)
ukoko_gold = np.array([0.82, 0.71, 0.53], dtype=np.float32)
stew_stain = np.array([0.62, 0.29, 0.16], dtype=np.float32)

ugali_col = ivory * (1.0 - n_macro[:, :, None] * 0.60) + warm_cream * (n_macro[:, :, None] * 0.60)
grit_hi = smoothstep(0.62, 0.85, n_grain)[:, :, None]
ugali_col = np.clip(ugali_col + grit_hi * 0.035, 0.0, 1.0)
shoulder_band = smoothstep(0.32, 0.56, rad_uv)[:, :, None]
ugali_col = ugali_col * (1.0 - shoulder_band * 0.24) + ukoko_gold * (shoulder_band * 0.24)
stew_ring = np.exp(-((rad_uv - 0.48) / 0.055) ** 2)[:, :, None]
ugali_col = ugali_col * (1.0 - stew_ring * 0.38) + stew_stain * (stew_ring * 0.38)

ugali_ao = np.clip(1.0 - 0.42 * smoothstep(0.40, 0.70, rad_uv) - 0.07 * (1.0 - n_pore), 0.50, 1.0)
ugali_col *= (0.88 + 0.12 * ugali_ao[:, :, None])

pits = smoothstep(0.72, 0.90, n_pore)
ugali_height = n_med * 0.35 + n_grain * 0.42 + mwiko_streak * 0.15 - pits * 0.22
ugali_normal = height_to_normal(ugali_height, strength=2.2)

ugali_rough = 0.78 + 0.10 * n_grain + 0.06 * pits - 0.28 * stew_ring[:, :, 0] - 0.05 * mwiko_streak
ugali_rough = np.clip(ugali_rough, 0.42, 0.92)
ugali_orm = np.stack([ugali_ao, ugali_rough, np.zeros((UH, UW), dtype=np.float32)], axis=-1)

ugali_mat = build_pbr_material(
    "KenyanUgaliMaize",
    ugali_col, ugali_normal, ugali_orm,
    normal_strength=0.90, coat_weight=0.06, coat_rough=0.52
)
ugali_obj.data.materials.append(ugali_mat)

# ---------------------------------------------------------------------------
# 5. Glossy Simmered Beef Stew Meniscus Pool inside Bowl Crevice (StewPool)
# ---------------------------------------------------------------------------
stew_mesh = bpy.data.meshes.new("StewPoolMesh")
stew_obj = bpy.data.objects.new("StewPool", stew_mesh)
bpy.context.collection.objects.link(stew_obj)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()
ST_SEGS = 72
ST_RINGS = 12
r_in_stew = 0.62
r_out_stew = bowl_inner_r(STEW_LEVEL) + 0.012

s_rings = []
for j in range(ST_RINGS + 1):
    t = j / ST_RINGS
    r_curr = r_in_stew + (r_out_stew - r_in_stew) * t
    meniscus = 0.022 * math.exp(-((t) / 0.16) ** 2) + 0.020 * math.exp(-((1.0 - t) / 0.14) ** 2)
    ring = []
    for i in range(ST_SEGS):
        a = (i / ST_SEGS) * math.tau
        ripple = 0.004 * math.sin(a * 6.0 + t * 9.0) + 0.002 * math.cos(a * 11.0 - t * 5.0)
        z = STEW_LEVEL + meniscus + ripple
        ring.append(bm.verts.new((math.cos(a) * r_curr, math.sin(a) * r_curr, z)))
    s_rings.append(ring)

for j in range(ST_RINGS):
    t0, t1 = j / ST_RINGS, (j + 1) / ST_RINGS
    for i in range(ST_SEGS):
        ni = (i + 1) % ST_SEGS
        # Winding oriented explicitly upward (+Z)
        f = bm.faces.new((s_rings[j][i], s_rings[j + 1][i], s_rings[j + 1][ni], s_rings[j][ni]))
        u0, u1 = i / ST_SEGS, (i + 1) / ST_SEGS
        f.loops[0][uv_layer].uv = (u0, t0)
        f.loops[1][uv_layer].uv = (u0, t1)
        f.loops[2][uv_layer].uv = (u1, t1)
        f.loops[3][uv_layer].uv = (u1, t0)

bm.normal_update()
for f in bm.faces:
    if f.normal.z < 0.0:
        f.normal_flip()
bm.to_mesh(stew_mesh)
bm.free()
for p in stew_mesh.polygons:
    p.use_smooth = True

SH, SW = 256, 512
n_stew = fbm_2d(SH, SW, 12, octaves=4, seed=505)
n_oil = fbm_2d(SH, SW, 28, octaves=3, seed=606)
sv = np.linspace(0.0, 1.0, SH, dtype=np.float32)[:, None]

stew_deep = np.array([0.42, 0.125, 0.055], dtype=np.float32)
stew_tom = np.array([0.68, 0.225, 0.090], dtype=np.float32)
oil_amber = np.array([0.84, 0.39, 0.13], dtype=np.float32)

stew_col = stew_deep * (1.0 - n_stew[:, :, None]) + stew_tom * n_stew[:, :, None]
oil_sheen = smoothstep(0.58, 0.78, n_oil)[:, :, None]
stew_col = stew_col * (1.0 - oil_sheen * 0.45) + oil_amber * (oil_sheen * 0.45)
stew_ao = np.broadcast_to(
    np.clip(0.75 + 0.25 * np.sin(sv * math.pi), 0.70, 1.0),
    (SH, SW),
).copy()
stew_col *= (0.86 + 0.14 * stew_ao[:, :, None])
stew_normal = height_to_normal(n_stew * 0.5 + n_oil * 0.5, strength=1.2)
stew_rough = np.clip(0.14 + 0.14 * (1.0 - oil_sheen[:, :, 0]), 0.08, 0.30)
stew_orm = np.stack([stew_ao, stew_rough, np.zeros((SH, SW), dtype=np.float32)], axis=-1)

stew_mat = build_pbr_material(
    "KenyanBeefStewPool",
    stew_col, stew_normal, stew_orm,
    normal_strength=0.45, coat_weight=0.90, coat_rough=0.07
)
stew_mat.use_backface_culling = False
stew_obj.data.materials.append(stew_mat)

# ---------------------------------------------------------------------------
# 6. Braised Sukuma Wiki (Collard Greens) Ribbons Tucked Beside Ugali
# ---------------------------------------------------------------------------
sukuma_mesh = bpy.data.meshes.new("SukumaBedMesh")
sukuma_obj = bpy.data.objects.new("SukumaBed", sukuma_mesh)
bpy.context.collection.objects.link(sukuma_obj)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.verify()

leaf_specs = [
    (2.05, 0.85, 0.78, 0.05, 0.16, 0.35),
    (2.55, 0.95, 0.74, 0.09, 0.18, -0.40),
    (3.15, 0.80, 0.80, 0.04, 0.15, 0.28),
    (3.65, 0.75, 0.76, 0.07, 0.16, -0.30),
    (2.30, 0.65, 0.70, 0.14, 0.13, 0.50),
]

LU, LV = 20, 6
for idx_l, (a0, span, r_mid, lift, width, twist) in enumerate(leaf_specs):
    grid_v = []
    for iu in range(LU + 1):
        fu = iu / LU
        a = a0 + fu * span
        taper = math.sin(fu * math.pi) ** 0.55
        row = []
        for iv in range(LV + 1):
            fv = iv / LV
            s = (fv - 0.5) * 2.0
            crinkle = 0.018 * math.sin(fu * 16.0 + idx_l * 2.1) * abs(s)
            arch = 0.025 * (1.0 - s * s)
            tw = twist * math.sin(fu * math.pi)
            dr = (s * width * 0.5 * taper) * math.cos(tw)
            dz = (s * width * 0.5 * taper) * math.sin(tw) + arch + crinkle
            r_pt = min(bowl_inner_r(STEW_LEVEL + lift + dz) - 0.02, r_mid + dr)
            z_pt = STEW_LEVEL + lift * math.sin(fu * math.pi) + dz
            row.append(bm.verts.new((math.cos(a) * r_pt, math.sin(a) * r_pt, z_pt)))
        grid_v.append(row)

    for iu in range(LU):
        for iv in range(LV):
            f = bm.faces.new((grid_v[iu][iv], grid_v[iu + 1][iv], grid_v[iu + 1][iv + 1], grid_v[iu][iv + 1]))
            f.loops[0][uv_layer].uv = (iu / LU, iv / LV)
            f.loops[1][uv_layer].uv = ((iu + 1) / LU, iv / LV)
            f.loops[2][uv_layer].uv = ((iu + 1) / LU, (iv + 1) / LV)
            f.loops[3][uv_layer].uv = (iu / LU, (iv + 1) / LV)

bm.normal_update()
for f in bm.faces:
    if f.normal.z < 0.0:
        f.normal_flip()
bm.to_mesh(sukuma_mesh)
bm.free()
for p in sukuma_mesh.polygons:
    p.use_smooth = True

KH = KW = 256
n_leaf = fbm_2d(KH, KW, 10, octaves=4, seed=707)
kv = np.linspace(0.0, 1.0, KH, dtype=np.float32)[:, None]
ku = np.linspace(0.0, 1.0, KW, dtype=np.float32)[None, :]
veins = np.exp(-((kv - 0.5) / 0.06) ** 2) * 0.7 + 0.3 * np.abs(np.sin((ku * 18.0 + abs(kv - 0.5) * 8.0)))

green_dark = np.array([0.13, 0.31, 0.10], dtype=np.float32)
green_mid = np.array([0.23, 0.48, 0.16], dtype=np.float32)
vein_col = np.array([0.40, 0.62, 0.24], dtype=np.float32)

suk_col = green_dark * (1.0 - n_leaf[:, :, None]) + green_mid * n_leaf[:, :, None]
suk_col = suk_col * (1.0 - veins[:, :, None] * 0.38) + vein_col * (veins[:, :, None] * 0.38)
suk_normal = height_to_normal(n_leaf * 0.55 + veins * 0.45, strength=2.0)
suk_rough = np.clip(0.24 + 0.18 * n_leaf, 0.16, 0.48)
suk_ao = np.broadcast_to(
    np.clip(0.76 + 0.24 * (1.0 - np.abs(kv - 0.5)), 0.68, 1.0),
    (KH, KW),
).copy()
suk_orm = np.stack([suk_ao, suk_rough, np.zeros((KH, KW), dtype=np.float32)], axis=-1)

sukuma_mat = build_pbr_material(
    "KenyanSukumaWiki",
    suk_col, suk_normal, suk_orm,
    normal_strength=0.85, coat_weight=0.65, coat_rough=0.14
)
sukuma_mat.use_backface_culling = False
sukuma_obj.data.materials.append(sukuma_mat)

# ---------------------------------------------------------------------------
# 7. Root Group, Anchor Empties & Physics Metadata (Exported to glTF extras)
# ---------------------------------------------------------------------------
root = bpy.data.objects.new("UgaliBowlRoot", None)
bpy.context.collection.objects.link(root)

root["physics_mass"] = 1.45
root["physics_restitution"] = 0.18
root["physics_friction"] = 0.72
root["physics_collider_radius"] = 1.06
root["bowl_rim_z"] = 0.822
root["stew_level_z"] = STEW_LEVEL
root["ugali_crown_z"] = UGALI_CROWN_Z
root["ugali_crown_r"] = UGALI_BASE_R

for child in (bowl_obj, ugali_obj, stew_obj, sukuma_obj):
    child.parent = root

def add_anchor(name, loc, rot=(0.0, 0.0, 0.0)):
    empty = bpy.data.objects.new(name, None)
    empty.location = loc
    empty.rotation_euler = rot
    empty.parent = root
    bpy.context.collection.objects.link(empty)
    return empty

add_anchor("Anchor_Flag", (0.05, -0.03, UGALI_CROWN_Z - 0.34), (0.02, 0.06, 0.0))
add_anchor("Anchor_Garnish", (0.0, 0.0, UGALI_CROWN_Z))
add_anchor("Anchor_Steam", (0.0, 0.0, UGALI_CROWN_Z + 0.06))

# ---------------------------------------------------------------------------
# 8. Export GLB with Tangents, Packed PBR Textures, Draco & Extras
# ---------------------------------------------------------------------------
output_path = r"C:\Projects\topas-next\public\models\ugali-bowl.glb"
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
print("Perfected hybrid GLB exported:", output_path)