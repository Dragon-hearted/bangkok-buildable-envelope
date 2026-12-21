"""Build public/data from the raw Overture downloads. Developer-time only.
Usage: .venv/bin/python -I scripts/data/build.py
"""
import collections, gzip, heapq, json, math, re, statistics
from pathlib import Path

import shapely
from shapely.geometry import LineString, MultiPolygon, Polygon, box, mapping, shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / "scripts/data/.cache"
OUT = ROOT / "public/data"
ANNEX = ROOT / "specs/bangkok-buildable-envelope/research/sources/bkk-comprehensive-plan-2556.txt"
RELEASE = "2026-12-16.0"
MARGIN_M = 300
CLASS_WIDTH_M = {  # per mapped centreline; dual carriageways are two lines
    "motorway": 10.5, "trunk": 10.5, "primary": 9.6, "secondary": 9.6, "tertiary": 8.0,
    "unclassified": 6.0, "residential": 6.0, "living_street": 5.0, "pedestrian": 4.0,
    "service": 4.0, "unknown": 4.0, "track": 3.0,
}
SKIP_CLASSES = {"footway", "path", "steps", "cycleway", "bridleway"}

# local metric plane
LON0, LAT0 = 100.565, 13.728
KY = 111_320.0
KX = KY * math.cos(math.radians(LAT0))
to_m = lambda g: shapely.transform(g, lambda c: (c - (LON0, LAT0)) * (KX, KY))
to_deg = lambda g: shapely.transform(g, lambda c: c / (KX, KY) + (LON0, LAT0))


def load(name):
    return json.loads((CACHE / f"{name}.geojson").read_text())["features"]


def rounded(g):
    """Snap to 6 decimals, keeping the geometry valid."""
    return shapely.set_precision(g, 1e-6)


def feature(geom, props):
    return {"type": "Feature", "properties": props, "geometry": mapping(geom)}


def write(name, features):
    body = {"type": "FeatureCollection", "features": features}
    (OUT / name).write_text(json.dumps(body, ensure_ascii=False, separators=(",", ":")) + "\n")


def names_of(props):
    n = props.get("names") or {}
    common = dict(n.get("common") or [])
    by_rule = {r["language"]: r["value"] for r in n.get("rules") or [] if r.get("language")}
    primary = n.get("primary")
    thai = common.get("th") or by_rule.get("th") or (primary if primary and re.search("[\u0e00-\u0e7f]", primary) else None)
    return primary, thai, common.get("en") or by_rule.get("en")


def width_of(props):
    rules = [r for r in props.get("width_rules") or [] if r.get("value")]
    if rules:  # longest stretch wins
        span = lambda r: (r["between"][1] - r["between"][0]) if r.get("between") else 1.0
        return float(max(rules, key=span)["value"]), "tag"
    return CLASS_WIDTH_M.get(props.get("class"), 4.0), "class"  # Overture has no lane count


segments = [f for f in load("segment") if f["properties"].get("subtype") == "road"
            and f["properties"].get("class") not in SKIP_CLASSES]


# ---- zone y.10-7 ----------------------------------------------------------
def named(f):
    return (f["properties"].get("names") or {}).get("primary")


def route(names, start, end):
    """Shortest path between the road vertices nearest start and end, using only the named roads."""
    graph = collections.defaultdict(list)
    for f in segments:
        if named(f) not in names:
            continue
        line = [tuple(p) for p in f["geometry"]["coordinates"]]
        for a, b in zip(line, line[1:]):
            d = math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY)
            graph[a].append((b, d))
            graph[b].append((a, d))
    # join the two carriageways of a dual road and any small breaks: link vertices under 25 m apart
    pts = list(graph)
    for i, a in enumerate(pts):
        for b in pts[i + 1:]:
            d = math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY)
            if d < 25:
                graph[a].append((b, 3 * d))
                graph[b].append((a, 3 * d))
    near = lambda p: min(graph, key=lambda q: math.hypot((q[0] - p[0]) * KX, (q[1] - p[1]) * KY))
    s, t = near(start), near(end)
    queue, seen = [(0.0, s, [s])], set()
    while queue:
        d, node, path = heapq.heappop(queue)
        if node == t:
            return path
        if node in seen:
            continue
        seen.add(node)
        for nxt, w in graph[node]:
            heapq.heappush(queue, (d + w, nxt, path + [nxt]))
    raise SystemExit(f"no path along {names} from {start} to {end}")


SUKHUMVIT, RATCHADA, RAMA4 = "ถนนสุขุมวิท", "ถนนรัชดาภิเษก", "ถนนพระรามที่ 4"
SOI24 = ("ซอยสุขุมวิท 24", "ซอยสุขุมวิท 24 (ถนนเรารักในหลวง)", "ถนนพละพงศ์พานิช", "ซอยอรรถกวี")
A = (100.5611, 13.7369)          # Sukhumvit x Ratchadaphisek / Asok
B = (100.5697135, 13.7303787)    # Sukhumvit x Soi 24
D = (100.5653486, 13.7197188)    # Soi 24 chain (via Soi Atthakawi) x Rama IV
E = (100.5590, 13.7222)          # Rama IV x Ratchadaphisek
loop = (route([SUKHUMVIT], A, B) + route(SOI24, B, D) + route([RAMA4], D, E)
        + route([RATCHADA, "ถนนอโศกมนตรี"], E, A))
area = shapely.make_valid(to_m(Polygon(loop)))


def road_buffer(names, extra):
    return unary_union([
        to_m(shape(f["geometry"])).buffer(width_of(f["properties"])[0] / 2 + extra, quad_segs=4)
        for f in segments if named(f) in names
    ])


parks = [shape(f["geometry"]) for f in load("land_use")
         if "Benchasiri Park" in json.dumps(f["properties"].get("names") or {}, ensure_ascii=False)]
if len(parks) != 1:
    raise SystemExit(f"expected 1 Benchasiri Park polygon, got {len(parks)}")
area = area.difference(unary_union([
    # north: south side of Sukhumvit, plus Benchasiri Park; the 40 m closing fills the verge between them
    unary_union([road_buffer([SUKHUMVIT], 0), to_m(parks[0])]).buffer(40).buffer(-40),
    road_buffer(SOI24, 0),           # east: west side of Soi 24
    road_buffer([RAMA4], 200),       # south: 200 m from the Rama IV right-of-way
    road_buffer([RATCHADA], 200),    # west: 200 m from the Ratchadaphisek right-of-way
]))
pieces = sorted(getattr(area, "geoms", [area]), key=lambda g: -g.area)
print("zone pieces m2:", [round(p.area) for p in pieces])
if pieces[0].interiors:
    raise SystemExit("zone has holes; a boundary feature is not joined to the edge")
zone = rounded(to_deg(pieces[0].simplify(0.5)))
zone_m = to_m(zone)

lines = ANNEX.read_text().splitlines()
i = next(n for n, l in enumerate(lines) if l.startswith("ย.๑๐-๗"))
j = next(n for n in range(i + 1, len(lines)) if lines[n].startswith(("===", "ย.")))
annex_text = "\n".join(lines[i:j])
write("zone-y10-7.geojson", [feature(zone, {
    "zone": "ย.10-7",
    "annex_text": annex_text,
    "annex_source": "Bangkok Comprehensive Plan B.E. 2556 annex; verbatim from a PDF text extraction (some Thai vowel and tone marks are lost)",
    "sides": {
        "north": "South side of Sukhumvit Road (centreline minus half width) and the Benchasiri Park polygon (Overture land_use), park excluded",
        "east": "West side of Soi Sukhumvit 24, continued south along Thanon Phalaphongphanit and Soi Atthakawi (assumed to be the same Soi Kasem route)",
        "south": "Line 200 m north of the Rama IV right-of-way, joining Soi 24",
        "west": "Line 200 m east of the Ratchadaphisek right-of-way",
    },
    "unresolved": "The south-side text also names a line 200 m from the south side of Sukhumvit. No stretch of this trace follows it: the text does not say where it applies, and the north side is Sukhumvit itself.",
    "status": "hand interpretation for a concept tool, not an official zoning boundary",
})])

# ---- extent ---------------------------------------------------------------
minx, miny, maxx, maxy = zone_m.bounds
extent = to_deg(box(minx - MARGIN_M, miny - MARGIN_M, maxx + MARGIN_M, maxy + MARGIN_M))

# ---- buildings -------------------------------------------------------------
buildings, dropped, repaired, sources = [], 0, 0, collections.Counter()
for f in load("building"):
    p, g = f["properties"], shape(f["geometry"])
    if not g.intersects(extent) or p.get("is_underground"):
        continue
    if not g.is_valid:
        g, repaired = shapely.make_valid(g), repaired + 1
    g = rounded(g)
    polys = [x for part in getattr(g, "geoms", [g]) for x in getattr(part, "geoms", [part])
             if x.geom_type == "Polygon" and not x.is_empty]
    if not polys:
        dropped += 1
        continue
    if (p.get("height") or 0) > 0:
        h, src = float(p["height"]), "height"
    elif (p.get("num_floors") or 0) > 0:
        h, src = p["num_floors"] * 3.0, "num_floors"
    else:
        h, src = 9.0, "default"
    sources.update({s.get("dataset") for s in p.get("sources") or []})
    buildings.append(feature(polys[0] if len(polys) == 1 else MultiPolygon(polys),
                             {"id": f.get("id") or p.get("id"), "height_m": round(h, 1), "height_source": src}))
write("buildings.geojson", buildings)

# ---- roads -----------------------------------------------------------------
roads = []
for f in segments:
    p, g = f["properties"], shape(f["geometry"])
    if not g.intersects(extent):
        continue
    g = shapely.remove_repeated_points(LineString([(round(x, 6), round(y, 6)) for x, y in g.coords]))
    if len(g.coords) < 2 or g.length == 0:
        continue
    primary, thai, english = names_of(p)
    width, src = width_of(p)
    roads.append(feature(g, {"id": f.get("id") or p.get("id"), "name": primary, "name_th": thai, "name_en": english,
                             "class": p.get("class"), "width_m": width, "width_source": src}))


# A dual road is mapped as two one-way carriageway lines. Right-of-way = gap between them + one carriageway.
DUAL_CLASSES = {"trunk", "primary", "secondary", "tertiary"}
oneway = {}  # road id -> +1 traffic follows the geometry, -1 against it
for f in segments:
    for r in f["properties"].get("access_restrictions") or []:
        when = r.get("when") or {}
        if r.get("access_type") == "denied" and set(k for k, v in when.items() if v) == {"heading"} and not r.get("between"):
            oneway[f.get("id") or f["properties"].get("id")] = 1 if when["heading"] == "backward" else -1


def carriageway_gap(road, others):
    """Median perpendicular distance to an opposite-direction line of the same road within 80 m, or None."""
    line = to_m(shape(road["geometry"]))
    way = oneway[road["properties"]["id"]]
    count = max(int(line.length // 5), 1)
    gaps = []
    for k in range(count):
        s = (k + 0.5) * line.length / count
        p, a, b = (line.interpolate(v) for v in (s, max(s - 1, 0), min(s + 1, line.length)))
        ux, uy = (b.x - a.x) * way, (b.y - a.y) * way
        ul = math.hypot(ux, uy)
        best = None
        for other, other_way in others:
            c = other.coords
            for (x1, y1), (x2, y2) in zip(c, c[1:]):
                dx, dy = x2 - x1, y2 - y1
                length = math.hypot(dx, dy)
                if not length or not ul:
                    continue
                t = ((p.x - x1) * dx + (p.y - y1) * dy) / length ** 2
                if not 0 <= t <= 1:  # must be alongside, not end to end
                    continue
                if other_way * (ux * dx + uy * dy) / (ul * length) > -math.cos(math.radians(20)):
                    continue
                d = math.hypot(p.x - x1 - t * dx, p.y - y1 - t * dy)
                if 3 <= d <= 80 and (best is None or d < best):
                    best = d
        if best is not None:
            gaps.append(best)
    return statistics.median(gaps) if gaps else None


def dual_candidate(r):
    p = r["properties"]
    return p["name"] and p["class"] in DUAL_CLASSES and p["id"] in oneway


measured = []
for road in roads:
    if road["properties"]["id"] in oneway:
        road["properties"]["oneway"] = oneway[road["properties"]["id"]]  # +1 along the geometry, -1 against
for road in filter(dual_candidate, roads):
    others = [(to_m(shape(o["geometry"])), oneway[o["properties"]["id"]]) for o in roads
              if o is not road and dual_candidate(o) and o["properties"]["name"] == road["properties"]["name"]]
    gap = carriageway_gap(road, others)
    if gap is not None:
        measured.append((road["properties"], gap))
for p, gap in measured:
    p["carriageway_width_m"] = p["width_m"]
    p["width_m"] = round((gap + p["width_m"]) * 2) / 2
    p["width_source"] = "measured"
write("roads.geojson", roads)

north_edge = [r for r in roads if r["properties"]["name"] == SUKHUMVIT
              and shape(r["geometry"]).intersects(box(zone.bounds[0], zone.bounds[1], zone.bounds[2], zone.bounds[3]))]
suk = sorted(r["properties"]["width_m"] for r in north_edge if r["properties"]["width_source"] == "measured")
suk_text = (f"median {statistics.median(suk):.1f} m, range {suk[0]:.1f} to {suk[-1]:.1f} m "
            f"over {len(suk)} of {len(north_edge)} segments")
print("Sukhumvit right-of-way along the zone north edge:", suk_text)

# ---- stations --------------------------------------------------------------
STATIONS = {  # Thai name in the data -> (English name, network)
    "นานา": ("Nana", "BTS"), "อโศก": ("Asok", "BTS"), "พร้อมพงษ์": ("Phrom Phong", "BTS"),
    "สุขุมวิท": ("Sukhumvit", "MRT"), "ศูนย์การประชุมแห่งชาติสิริกิติ์": ("Queen Sirikit National Convention Centre", "MRT"),
    "คลองเตย": ("Khlong Toei", "MRT"),
}
infra = load("infrastructure")
platforms = [(shape(f["geometry"]), dict(f["properties"].get("source_tags") or []),
              (f["properties"].get("names") or {}).get("primary"))
             for f in infra if f["properties"].get("class") == "platform" and f["geometry"]["type"] == "Polygon"]
stations = []
for f in infra:
    p = f["properties"]
    name = (p.get("names") or {}).get("primary")
    if p.get("class") != "subway_station" or name not in STATIONS:
        continue
    node = shape(f["geometry"])
    english, network = STATIONS[name]
    # a platform must be tagged with the station's network, and match its name if it has one
    near = [g for g, tags, platform_name in platforms
            if tags.get("network") == network and platform_name in (None, name)
            and to_m(g).distance(to_m(node)) < 100]
    geom = rounded(MultiPolygon(near)) if near else rounded(node)
    stations.append(feature(geom, {"name": english, "name_th": name, "network": network,
                                   "geometry_source": "platform" if near else "node",
                                   "node": [round(node.x, 6), round(node.y, 6)]}))
stations.sort(key=lambda s: (s["properties"]["network"], s["properties"]["name"]))
write("stations.geojson", stations)


# ---- README ----------------------------------------------------------------
def share(features, key, values):
    c = collections.Counter(f["properties"][key] for f in features)
    return ", ".join(f"{v} {c[v]} ({100 * c[v] / len(features):.1f}%)" for v in values)


def inside(s):
    return "inside" if extent.intersects(shape(s["geometry"])) else "outside"


ext = ", ".join(f"{v:.6f}" for v in extent.bounds)
station_lines = "\n".join(
    f"- {s['properties']['network']} {s['properties']['name']}: {s['properties']['geometry_source']}, {inside(s)} the extent"
    for s in stations)
(OUT / "README.md").write_text(f"""# Site data: zone ย.10-7 (Asok / Phrom Phong)

Static files, extracted at developer time. The site never calls Overpass or Overture at runtime.

Attribution: © OpenStreetMap contributors, © Overture Maps Foundation. Licence: ODbL 1.0.

## Extraction

Overture Maps release `{RELEASE}`, queried 2026-12-22, bbox `100.553,13.712,100.575,13.743`, `overturemaps` 2.2.0.

```sh
python3 -m venv .venv && .venv/bin/pip install overturemaps==2.2.0
sh scripts/data/download.sh
.venv/bin/python -I scripts/data/build.py
node scripts/data/validate.mjs
```

One Overpass query (`scripts/data/overpass.ql`) was tried first on 2026-12-22 and returned HTTP 502 (server at capacity), so roads and stations come from Overture.

Extent used for buildings and roads (zone bbox + {MARGIN_M} m; W, S, E, N): {ext}. Features that cross it are kept whole.

## Files

| File | Features | Source (all Overture `{RELEASE}`, ODbL) |
|---|---|---|
| `buildings.geojson` | {len(buildings)} | `building` (datasets: {", ".join(sorted(x for x in sources if x))}) |
| `roads.geojson` | {len(roads)} | `segment`, subtype road, without footways, paths, steps, cycleways, bridleways |
| `stations.geojson` | {len(stations)} | `infrastructure`: subway_station nodes and platform polygons |
| `zone-y10-7.geojson` | 1 | traced from the plan annex over `segment` roads and the `land_use` Benchasiri Park polygon |

Buildings repaired: {repaired}. Dropped as degenerate: {dropped}. Underground buildings are excluded.

## Real versus estimated

Building heights: {share(buildings, "height_source", ["height", "num_floors", "default"])}.
`height` is the Overture value, `num_floors` is floors × 3 m, `default` is 9 m.

Road widths: {share(roads, "width_source", ["tag", "lanes", "class", "measured"])}.
Overture carries no lane count, so `lanes` cannot occur. Class defaults in metres: {", ".join(f"{k} {v}" for k, v in CLASS_WIDTH_M.items())}.
A `class` or `tag` width is for one mapped centreline.

`measured` is for named trunk, primary, secondary and tertiary roads drawn as two one-way carriageway lines. Each line is sampled every 5 m for the nearest line of the same name that runs the opposite way, within 20 degrees of parallel and 80 m. Where any sample finds one, `width_m` = median perpendicular gap over the matching samples + one carriageway class width (half a carriageway on each outer side), rounded to 0.5 m, and `carriageway_width_m` keeps the class value. Lines with no pair keep the class default. This is an estimate from map geometry, not a surveyed right-of-way; it leaves out pavements and verges.

Sukhumvit right-of-way along the zone north edge: {suk_text}.

## Stations

{station_lines}

## Zone boundary

A hand interpretation of the annex text for a concept tool, not an official boundary. The per-side road geometry and one unresolved clause are in the feature properties.
Phrom Phong BTS stands over the Sukhumvit / Soi 24 junction, on the zone's boundary roads: the station centre is about 10 m outside this polygon and about 6% of its platform footprint overlaps it.
""")

for f in sorted(OUT.iterdir()):
    print(f.name, f.stat().st_size, "gzip", len(gzip.compress(f.read_bytes())))
print("zone area m2", round(zone_m.area), "vertices", len(zone.exterior.coords), "bounds", zone.bounds)
for s in stations:
    g = to_m(shape(s["geometry"]))
    print(s["properties"]["name"], s["properties"]["geometry_source"], "intersects zone:", zone_m.intersects(g), "distance m:", round(zone_m.distance(g), 1))
