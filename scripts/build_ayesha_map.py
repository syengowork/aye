# scripts/build_ayesha_map.py
# Usage:
#   python -m pip install pillow requests
#   python scripts/build_ayesha_map.py

import json
import math
import os
from io import BytesIO
from pathlib import Path
import requests
from PIL import Image

PROJECT_ROOT = Path(__file__).resolve().parent.parent

def load_env_files() -> None:
    """Loads .env.local (then .env) from project root, handling Windows UTF-8 BOM safely."""
    for name in (".env.local", ".env"):
        path = PROJECT_ROOT / name
        if not path.exists():
            continue
        for raw_line in path.read_text(encoding="utf-8-sig").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip().lstrip("\ufeff")
            val = val.strip().strip('"').strip("'")
            if key and val:
                os.environ.setdefault(key, val)

load_env_files()

# ==============================================================================
# 1. CONFIGURE AYESHA'S EXACT LOCATION & NEARBY LANDMARKS
# ==============================================================================
SHOP_NAME = "Ayesha Kitchen"
SHOP_LAT = float(os.environ.get("AYESHA_SHOP_LAT", "-1.292100"))
SHOP_LON = float(os.environ.get("AYESHA_SHOP_LON", "36.821900"))

W, H = 1600, 1120
ZOOM = float(os.environ.get("AYESHA_MAP_ZOOM", "16.4"))
PIN_X_RATIO = 0.48
PIN_Y_RATIO = 0.6286

# 4–6 recognizable nearby landmarks (exact lat/lon from Google Maps right-click)
POIS = [
    ("Junction / Mall", -1.2912, 36.8234),
    ("Main Stage",      -1.2930, 36.8205),
    ("Primary School",  -1.2902, 36.8229),
    ("Supermarket",     -1.2900, 36.8255),
    ("Roundabout",      -1.2878, 36.8221),
]

SAT_OUT = PROJECT_ROOT / "public/assets/img/map/ayesha-sat.webp"
JSON_OUT = PROJECT_ROOT / "src/lib/topas/ayeshaMapData.json"
MAPBOX_TOKEN = os.environ.get("MAPBOX_TOKEN", "").strip()

# Custom descriptive User-Agent required by overpass-api.de & api.openstreetmap.org
OSM_HEADERS = {
    "User-Agent": "AyeshaKitchenStaticMapBuilder/1.0 (https://ayesha.co.ke)",
    "Accept": "application/json",
}

# ==============================================================================
# 2. EXACT WEB MERCATOR MATH (Matches Mapbox 512px-base Static Images API)
# ==============================================================================
WORLD_SIZE = 512.0 * (2.0 ** ZOOM)
SCALE = 2.0  # 800x560@2x -> 1600x1120

def lonlat_to_world(lon: float, lat: float) -> tuple[float, float]:
    x = (lon + 180.0) / 360.0 * WORLD_SIZE
    sin_lat = math.sin(math.radians(lat))
    y = (0.5 - math.log((1.0 + sin_lat) / (1.0 - sin_lat)) / (4.0 * math.pi)) * WORLD_SIZE
    return x, y

def world_to_lonlat(wx: float, wy: float) -> tuple[float, float]:
    lon = wx / WORLD_SIZE * 360.0 - 180.0
    n = math.pi - 2.0 * math.pi * wy / WORLD_SIZE
    lat = math.degrees(math.atan(math.sinh(n)))
    return lon, lat

shop_wx, shop_wy = lonlat_to_world(SHOP_LON, SHOP_LAT)
center_wx = shop_wx + (0.5 - PIN_X_RATIO) * (W / SCALE)
center_wy = shop_wy + (0.5 - PIN_Y_RATIO) * (H / SCALE)
CENTER_LON, CENTER_LAT = world_to_lonlat(center_wx, center_wy)

def lonlat_to_px(lon: float, lat: float) -> tuple[float, float]:
    wx, wy = lonlat_to_world(lon, lat)
    px = (wx - center_wx) * SCALE + W * 0.5
    py = (wy - center_wy) * SCALE + H * 0.5
    return round(px, 1), round(py, 1)

pad = 120.0 / SCALE
west, north = world_to_lonlat(center_wx - (W / (2 * SCALE)) - pad, center_wy - (H / (2 * SCALE)) - pad)
east, south = world_to_lonlat(center_wx + (W / (2 * SCALE)) + pad, center_wy + (H / (2 * SCALE)) + pad)

BAR_X, BAR_Y = lonlat_to_px(SHOP_LON, SHOP_LAT)
print(f"Map center: ({CENTER_LAT:.6f}, {CENTER_LON:.6f}) | Shop px: ({BAR_X}, {BAR_Y})")
print(f"BBox: S={south:.5f}, W={west:.5f}, N={north:.5f}, E={east:.5f}")

# ==============================================================================
# 3. FETCH 1600x1120 SATELLITE OVERVIEW IMAGE (Mapbox Static Images @2x)
# ==============================================================================
SAT_OUT.parent.mkdir(parents=True, exist_ok=True)
if MAPBOX_TOKEN and not MAPBOX_TOKEN.startswith("pk.your_"):
    sat_url = (
        f"https://api.mapbox.com/styles/v1/mapbox/satellite-v9/static/"
        f"{CENTER_LON:.6f},{CENTER_LAT:.6f},{ZOOM:.2f},0/800x560@2x"
        f"?attribution=false&logo=false&access_token={MAPBOX_TOKEN}"
    )
    resp = requests.get(sat_url, timeout=30)
    resp.raise_for_status()
    img = Image.open(BytesIO(resp.content)).convert("RGB")
    if img.size != (W, H):
        img = img.resize((W, H), Image.Resampling.LANCZOS)
    img.save(SAT_OUT, "WEBP", quality=86, method=6)
    print(f"Saved satellite WebP: {SAT_OUT} ({img.size})")
else:
    print("MAPBOX_TOKEN not found in .env.local — skipping satellite download.")

# ==============================================================================
# 4. FETCH MATCHING OPENSTREETMAP ROADS, BUILDINGS & WATER
#    Primary: Overpass API (with custom User-Agent)
#    Fallback: Official OSM API v0.6 /map.json (fast & reliable for small bboxes)
# ==============================================================================
def fetch_via_overpass() -> list[dict] | None:
    query = f"""
[out:json][timeout:45];
(
  way["highway"]({south},{west},{north},{east});
  way["building"]({south},{west},{north},{east});
  way["waterway"]({south},{west},{north},{east});
);
out geom;
""".strip()

    endpoints = [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter",
        "https://overpass.private.coffee/api/interpreter",
    ]
    for ep in endpoints:
        try:
            r = requests.post(ep, data={"data": query}, headers=OSM_HEADERS, timeout=50)
            r.raise_for_status()
            data = r.json()
            elements = data.get("elements", [])
            print(f"Fetched {len(elements)} Overpass ways from {ep}")
            return elements
        except Exception as exc:
            print(f"Overpass endpoint {ep} failed: {exc}")
    return None

def fetch_via_osm_v06() -> list[dict] | None:
    """Fallback: OSM API v0.6 /map.json resolves node IDs into Overpass-compatible way geometry."""
    url = f"https://api.openstreetmap.org/api/0.6/map.json?bbox={west:.6f},{south:.6f},{east:.6f},{north:.6f}"
    try:
        r = requests.get(url, headers=OSM_HEADERS, timeout=50)
        r.raise_for_status()
        raw = r.json().get("elements", [])
        nodes = {
            el["id"]: {"lat": el["lat"], "lon": el["lon"]}
            for el in raw
            if el.get("type") == "node"
        }
        ways = []
        for el in raw:
            if el.get("type") != "way":
                continue
            tags = el.get("tags", {})
            if not any(k in tags for k in ("highway", "building", "waterway")):
                continue
            geom = [nodes[nid] for nid in el.get("nodes", []) if nid in nodes]
            if len(geom) >= 2:
                ways.append({"type": "way", "tags": tags, "geometry": geom})
        print(f"Fetched {len(ways)} OSM ways via official API v0.6 fallback")
        return ways
    except Exception as exc:
        print(f"OSM API v0.6 fallback failed: {exc}")
        return None

elements = fetch_via_overpass()
if elements is None:
    elements = fetch_via_osm_v06()
if not elements:
    raise RuntimeError("Could not fetch OpenStreetMap geometry from Overpass or OSM API v0.6.")

# ==============================================================================
# 5. PROJECT VECTOR FEATURES & WRITE ayeshaMapData.json
# ==============================================================================
ROAD_STYLES = {
    "motorway": (7.0, False),
    "trunk": (7.0, False),
    "primary": (7.0, False),
    "secondary": (6.0, False),
    "tertiary": (4.2, False),
    "unclassified": (4.2, False),
    "residential": (4.2, False),
    "service": (2.4, False),
    "living_street": (2.4, False),
    "track": (1.6, True),
    "path": (1.4, True),
    "footway": (1.4, True),
    "cycleway": (1.4, True),
}

roads, buildings, water = [], [], []

def min_dist_to_bar(flat_pts: list[float]) -> int:
    dists = [
        math.hypot(flat_pts[i] - BAR_X, flat_pts[i + 1] - BAR_Y)
        for i in range(0, len(flat_pts), 2)
    ]
    return int(round(min(dists))) if dists else 9999

for el in elements:
    geom = el.get("geometry")
    if not geom or len(geom) < 2:
        continue
    tags = el.get("tags", {})
    flat: list[float] = []
    for pt in geom:
        px, py = lonlat_to_px(pt["lon"], pt["lat"])
        flat.extend([px, py])

    xs = flat[0::2]
    ys = flat[1::2]
    if max(xs) < -80 or min(xs) > W + 80 or max(ys) < -80 or min(ys) > H + 80:
        continue

    d = min_dist_to_bar(flat)

    if "highway" in tags:
        hw = tags["highway"]
        if hw not in ROAD_STYLES:
            continue
        rw, dash = ROAD_STYLES[hw]
        roads.append({"w": rw, "d": d, "dash": dash, "p": flat})
    elif "building" in tags and len(geom) >= 4:
        buildings.append({"d": d, "p": flat})
    elif "waterway" in tags:
        water.append({"w": 9, "d": d, "p": flat})

roads.sort(key=lambda item: item["d"])
buildings.sort(key=lambda item: item["d"])
water.sort(key=lambda item: item["d"])

pois_out = [{"name": SHOP_NAME, "kind": "bar", "x": BAR_X, "y": BAR_Y, "d": 0}]
for name, lat, lon in POIS:
    px, py = lonlat_to_px(lon, lat)
    if 40 <= px <= W - 40 and 40 <= py <= H - 40:
        pois_out.append({
            "name": name,
            "kind": "poi",
            "x": px,
            "y": py,
            "d": int(round(math.hypot(px - BAR_X, py - BAR_Y))),
        })

pois_out.sort(key=lambda p: p["d"])

payload = {
    "w": W,
    "h": H,
    "bar": [BAR_X, BAR_Y],
    "roads": roads,
    "buildings": buildings,
    "water": water,
    "pois": pois_out,
}

JSON_OUT.parent.mkdir(parents=True, exist_ok=True)
JSON_OUT.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
print(
    f"Saved {JSON_OUT}: {len(roads)} roads, {len(buildings)} buildings, "
    f"{len(water)} waterways, {len(pois_out) - 1} POIs"
)