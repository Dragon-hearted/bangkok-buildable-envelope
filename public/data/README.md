# Site data: zone ย.10-7 (Asok / Phrom Phong)

Static files, extracted at developer time. The site never calls Overpass or Overture at runtime.

Attribution: © OpenStreetMap contributors, © Overture Maps Foundation. Licence: ODbL 1.0.

## Extraction

Overture Maps release `2026-12-16.0`, queried 2026-12-22, bbox `100.553,13.712,100.575,13.743`, `overturemaps` 2.2.0.

```sh
python3 -m venv .venv && .venv/bin/pip install overturemaps==2.2.0
sh scripts/data/download.sh
.venv/bin/python -I scripts/data/build.py
node scripts/data/validate.mjs
```

One Overpass query (`scripts/data/overpass.ql`) was tried first on 2026-12-22 and returned HTTP 502 (server at capacity), so roads and stations come from Overture.

Extent used for buildings and roads (zone bbox + 300 m; W, S, E, N): 100.558786, 13.718080, 100.572436, 13.737727. Features that cross it are kept whole.

## Files

| File | Features | Source (all Overture `2026-12-16.0`, ODbL) |
|---|---|---|
| `buildings.geojson` | 4601 | `building` (datasets: Google Open Buildings, Microsoft ML Buildings, OpenStreetMap) |
| `roads.geojson` | 1103 | `segment`, subtype road, without footways, paths, steps, cycleways, bridleways |
| `stations.geojson` | 6 | `infrastructure`: subway_station nodes and platform polygons |
| `zone-y10-7.geojson` | 1 | traced from the plan annex over `segment` roads and the `land_use` Benchasiri Park polygon |

Buildings repaired: 0. Dropped as degenerate: 0. Underground buildings are excluded.

## Real versus estimated

Building heights: height 40 (0.9%), num_floors 230 (5.0%), default 4331 (94.1%).
`height` is the Overture value, `num_floors` is floors × 3 m, `default` is 9 m.

Road widths: tag 0 (0.0%), lanes 0 (0.0%), class 1005 (91.1%), measured 98 (8.9%).
Overture carries no lane count, so `lanes` cannot occur. Class defaults in metres: motorway 10.5, trunk 10.5, primary 9.6, secondary 9.6, tertiary 8.0, unclassified 6.0, residential 6.0, living_street 5.0, pedestrian 4.0, service 4.0, unknown 4.0, track 3.0.
A `class` or `tag` width is for one mapped centreline.

`measured` is for named trunk, primary, secondary and tertiary roads drawn as two one-way carriageway lines. Each line is sampled every 5 m for the nearest line of the same name that runs the opposite way, within 20 degrees of parallel and 80 m. Where any sample finds one, `width_m` = median perpendicular gap over the matching samples + one carriageway class width (half a carriageway on each outer side), rounded to 0.5 m, and `carriageway_width_m` keeps the class value. Lines with no pair keep the class default. This is an estimate from map geometry, not a surveyed right-of-way; it leaves out pavements and verges.

Sukhumvit right-of-way along the zone north edge: median 21.0 m, range 20.0 to 22.5 m over 15 of 15 segments.

## Stations

- BTS Asok: platform, inside the extent
- BTS Nana: platform, outside the extent
- BTS Phrom Phong: platform, inside the extent
- MRT Khlong Toei: node, outside the extent
- MRT Queen Sirikit National Convention Centre: node, inside the extent
- MRT Sukhumvit: node, inside the extent

## Zone boundary

A hand interpretation of the annex text for a concept tool, not an official boundary. The per-side road geometry and one unresolved clause are in the feature properties.
Phrom Phong BTS stands over the Sukhumvit / Soi 24 junction, on the zone's boundary roads: the station centre is about 10 m outside this polygon and about 6% of its platform footprint overlaps it.
