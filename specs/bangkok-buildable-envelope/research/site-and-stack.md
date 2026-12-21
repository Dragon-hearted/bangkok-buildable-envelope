# Research digest: site data, 3D stack, hosting (pass 1, partial)

[C] = confirmed from a primary source in the research pass. [U] = unconfirmed.

## Site data

- Overpass (overpass-api.de): the OSM wiki says use from commercial apps and websites is against the usage policy in almost all cases. Probes returned HTTP 406 or empty bodies. [C] Do not call it from the public site.
- OpenFreeMap: OpenMapTiles schema, planet tilejson dated 2026-12-14, `access-control-allow-origin: *`, no key. The Liberty style has a `building-3d` fill-extrusion layer that uses `render_height`, which comes from OSM. [C] Bangkok height fill rate is not measured. [U]
- Overture Maps buildings: ODbL, release `2026-12-16.0`. It merges OSM, Esri Community Maps and ML footprints, and has optional `height` and `num_floors`. Distribution is Parquet on S3 and Azure, so we need a one-off extract (DuckDB or the `overturemaps` CLI) for a bbox. [C] Bangkok height fill rate is not measured. [U]
- Google Open Buildings: Thailand is covered, CC BY-4.0 or ODbL, footprints only. [C] The 2.5D height product was not found. [U]
- Microsoft ML footprints: CDLA Permissive 2.0, with heights where measured. [C] Thailand coverage is unknown. [U]
- Google Photorealistic 3D Tiles: needs a billing-enabled Google Cloud key. Only root requests are billed. Attribution is required. Overlays are allowed. No caching or extraction. Supported in CesiumJS 1.91 and later. [C] Bangkok coverage and the 2026 free tier are not confirmed. [U] If the quota or billing fails, the demo breaks for everyone.
- Roads: take the width from the OSM `width` tag, else `lanes` x 3.2 m, else a class default. Label it as an estimate and let the user edit it. [U] Tag coverage is not measured.

## Libraries (versions from the npm registry) [C]

| Package | Version | Licence |
|---|---|---|
| maplibre-gl | 6.23.0 | BSD-3-Clause |
| deck.gl, @deck.gl/mapbox | 9.4.2 | MIT |
| cesium | 1.148.1 | Apache-2.0 |
| three | 0.188.0 | MIT |
| 3d-tiles-renderer | 0.5.5 | Apache-2.0 |
| pmtiles | 4.5.0 | BSD-3-Clause |
| terra-draw | 1.41.0 | MIT |
| terra-draw-maplibre-gl-adapter | 1.5.0 | MIT |
| clipper2-js | 1.2.4 | Boost |
| polygon-clipping | 0.15.7 | MIT |
| jsts | 2.12.1 | EPL/EDL |
| @turf/turf | 7.5.1 | MIT |

- MapLibre `fill-extrusion` from a GeoJSON source, updated with `setData`, fits the envelope and the concept designs. deck.gl is optional. CesiumJS is only justified for photoreal tiles.
- terra-draw polygon editing with the MapLibre adapter is believed to work. Its docs were not read. [U]

## Setback geometry

- turf.buffer works on the sphere and distorts, so it is not suitable.
- Project lon/lat to a local metric plane (local equirectangular at the plot centroid, or UTM 47N EPSG:32647).
- Per-edge setbacks (orchestrator note, to verify in the build): for each edge i, offset the open segment by its setback d_i with round ends (Clipper2 open-path offset), union all of them, and subtract the union from the plot. That is exactly "every point at least d_i from edge i", and it handles concave plots. The researcher's plain rectangle strips miss the round corner at reflex vertices.

## Hosting [C]

- Cloudflare Pages free: 20,000 files, 25 MiB per asset, 500 builds a month.
- Vercel Hobby: 100 deployments a day, 100 MB static upload.

## Researcher's suggested default

MapLibre + OpenFreeMap tiles + terra-draw + metric projection with Clipper2 setbacks + fill-extrusion + Cloudflare Pages. Main risk: Bangkok building heights are sparse, so surrounding buildings may look flat. Mitigation: a pre-extracted Overture bbox with a height fallback from levels or a default.
