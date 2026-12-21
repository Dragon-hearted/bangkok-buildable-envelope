# Context: Bangkok buildable envelope tool

Source of truth: `context/full-brief.md`. Decision log: `DECISIONS.md`.

## Clock

- Start 2026-12-22 01:44 IST. Deadline 2026-12-24 01:44 IST.
- Submit target: 2026-12-23 23:44 IST (deadline minus 2 h).

## Glossary

- **Plot**: the land parcel the user draws on the map as a polygon of any shape.
- **Zone**: the Bangkok city-plan land-use zone of the plot. Scope is one zone.
- **Road**: the public road the plot faces. Its width drives some rules.
- **Building type**: the use the developer wants, for example a condo.
- **FAR**: floor area ratio. Total floor area divided by plot area.
- **OSR**: open space ratio. Open space divided by total floor area.
- **Setback**: the minimum distance from a plot edge or road to the building.
- **Envelope**: the 3D space the building is allowed to fill after every rule.
- **Concept design**: a simple massing (floors and footprint) inside the envelope.
- **Checklist**: the pass/fail result of each rule for one concept design.
- **Site context**: the real buildings and roads around the plot, in 3D.

## Research digests

- `research/zoning.md`: Bangkok city plan, FAR/OSR per zone, zone map data.
- `research/building-code.md`: national building control rules as geometry.
- `research/site-and-stack.md`: site data sources, 3D and geometry libraries, hosting.

## Established decisions

- Q5 schedule: plan approved by ~03:30 IST 22 Dec. Builders work locally overnight (local commits only). Sleep 03:30-09:30 IST 22 Dec and 01:00-07:00 IST 23 Dec. Code freeze 18:00 IST 23 Dec. Write-up, transcripts and submit 18:00-23:44 IST 23 Dec.
- Q6 architecture: static site (Vite + React + TypeScript). Geometry and rule checks run in the browser. Site data for the chosen zone is pre-fetched and shipped as static files. No backend.
- Q7 building types: condo (deepest), hotel, office. One rule engine, per-type values: use permission in the zone, size caps by road width, floor-to-floor height, parking ratio, EIA threshold. A type the zone forbids shows as a failed rule.
- Q8 site context: MapLibre GL massing model. Base tiles live from OpenFreeMap. Surrounding buildings and roads from a static Overture extract of the zone area. Height: real, else floors x 3 m, else default, marked as estimated. Photoreal Google 3D Tiles toggle is a stretch slice gated on core deployed by 23 Dec 12:00 IST and candidate approval of the key.
- Q9 road: the user clicks the plot edge(s) that face a road (corner plots supported). Road name and width pre-filled from the OSM road extract (width tag, else lanes x 3.2 m, else class default), labelled estimated, editable.
- Q10 designs (delegated call): per type, A = low-rise under 23 m, B = high-rise inside the high-rise envelope, upper floors stepped by the 2x road plane. Floors are editable per design and the checklist reacts.
- Q11 zone: ย.10, sub-area ย.10-7 (Sukhumvit Rd to Rama IV, Ratchadaphisek Rd to Sukhumvit Soi 24). 2013 plan art. 17: FAR 8, OSR 4%, planting >=50% of open space, hotel >80 rooms and office >10,000 m2 need road >=12 m or station within 500 m. Boundary traced by hand from the annex text over OSM roads.
- Q12 hosting: public GitHub repo, live site on Cloudflare Pages (needs a Cloudflare account; deploy only after candidate approval).

## Open questions

(Filled in as the interview runs.)
