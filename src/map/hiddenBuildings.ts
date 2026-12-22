// Context buildings that stand on the plot are hidden, so the envelope inside the plot is never buried (S5 W3).
// "Stands on the plot" is measured by area, not by centroid: a big neighbour can cover most of a small plot while
// its centroid is outside it.
import { area, areaPaths, FillRule, intersect, type Paths64 } from 'clipper2-ts';
import { localProjection, type LonLat } from '../core/geo/projection';
import type { BuildingFeature, FeatureCollection } from '../state/siteData';

/** A building is hidden when this share of its own footprint is on the plot... */
export const HIDE_SHARE_OF_BUILDING = 0.5;
/** ...or when it covers this much of the plot (m²)... */
export const HIDE_AREA_M2 = 50;
/** ...or this share of a small plot. */
export const HIDE_SHARE_OF_PLOT = 0.05;

/** Clipper grid: centimetres. */
const SCALE = 100;

interface Shape {
  id: string;
  /** lon/lat box: west, south, east, north. */
  box: [number, number, number, number];
  /** Polygons, each an outer ring then holes. */
  polygons: LonLat[][][];
}

const shapes = new WeakMap<FeatureCollection<BuildingFeature>, Shape[]>();

function shapesOf(buildings: FeatureCollection<BuildingFeature>): Shape[] {
  let out = shapes.get(buildings);
  if (!out) {
    out = buildings.features.map((f) => {
      const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      const box: Shape['box'] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const poly of polygons) {
        for (const [lon, lat] of poly[0]) {
          box[0] = Math.min(box[0], lon);
          box[1] = Math.min(box[1], lat);
          box[2] = Math.max(box[2], lon);
          box[3] = Math.max(box[3], lat);
        }
      }
      return { id: f.properties.id, box, polygons };
    });
    shapes.set(buildings, out);
  }
  return out;
}

/** Ids of the buildings that stand on the plot, sorted. */
export function buildingsOnPlot(buildings: FeatureCollection<BuildingFeature>, plot: LonLat[] | null): string[] {
  if (!plot || plot.length < 3) return [];
  const lons = plot.map((p) => p[0]);
  const lats = plot.map((p) => p[1]);
  const [w, e, s, n] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  const { toXY } = localProjection(plot[0]);
  const toPath = (ring: LonLat[]) =>
    ring.map((p) => {
      const [x, y] = toXY(p);
      return { x: Math.round(x * SCALE), y: Math.round(y * SCALE) };
    });
  const plotPaths: Paths64 = [toPath(plot)];
  const plotArea = Math.abs(areaPaths(plotPaths)) / (SCALE * SCALE);
  const minCover = Math.min(HIDE_AREA_M2, HIDE_SHARE_OF_PLOT * plotArea);

  const hidden: string[] = [];
  for (const b of shapesOf(buildings)) {
    if (b.box[2] < w || b.box[0] > e || b.box[3] < s || b.box[1] > n) continue;
    // Each polygon of the building with its holes, read even-odd.
    const rings = b.polygons.map((poly) => poly.map(toPath));
    const paths: Paths64 = rings.flat();
    // Outer ring less its holes, whatever winding the data uses.
    const own =
      rings.reduce((sum, [outer, ...holes]) => sum + Math.abs(area(outer)) - holes.reduce((h, r) => h + Math.abs(area(r)), 0), 0) /
      (SCALE * SCALE);
    const on = Math.abs(areaPaths(intersect(paths, plotPaths, FillRule.EvenOdd))) / (SCALE * SCALE);
    if (on > 0 && (on >= minCover || on >= HIDE_SHARE_OF_BUILDING * own)) hidden.push(b.id);
  }
  return hidden.sort();
}
