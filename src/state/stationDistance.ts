// Distance from the plot to the nearest mass-transit station (plan art. 37 measures from the platform).
import { localProjection, type LonLat, type XY } from '../core/geo/projection';
import { pointInRing, pointSegmentDistance, ringEdges, segmentDistance } from './planar';
import type { StationFeature } from './siteData';

export interface StationDistance {
  name: string;
  nameTh: string;
  network: 'BTS' | 'MRT';
  /** platform: measured to the platform polygon (art. 37). node: no platform in the data, measured to the station point (AS7). */
  source: 'platform' | 'node';
  /** Shortest distance between the plot and the platform (or node), metres; 0 if they touch or overlap. */
  distanceM: number;
}

function polygonsOf(f: StationFeature): LonLat[][][] {
  if (f.geometry.type === 'Polygon') return [f.geometry.coordinates];
  if (f.geometry.type === 'MultiPolygon') return f.geometry.coordinates;
  return [];
}

/** Shortest distance between two rings (open or closed), 0 if they cross or one holds a point of the other. */
function ringDistance(a: XY[], b: XY[]): number {
  if (a.some((p) => pointInRing(p, b)) || b.some((p) => pointInRing(p, a))) return 0;
  let best = Infinity;
  for (const [p, q] of ringEdges(a)) for (const [r, s] of ringEdges(b)) best = Math.min(best, segmentDistance(p, q, r, s));
  return best;
}

function pointRingDistance(p: XY, ring: XY[]): number {
  if (pointInRing(p, ring)) return 0;
  return Math.min(...ringEdges(ring).map(([a, b]) => pointSegmentDistance(p, a, b)));
}

/** The station nearest to the plot. Platform geometry when there is one, else the station node (flagged). */
export function nearestStation(plot: LonLat[], stations: readonly StationFeature[]): StationDistance | null {
  if (plot.length < 3) return null;
  const { toXY } = localProjection(plot[0]);
  const plotXY = plot.map(toXY);

  let best: StationDistance | null = null;
  for (const f of stations) {
    const polygons = f.properties.geometry_source === 'platform' ? polygonsOf(f) : [];
    const source = polygons.length ? 'platform' : 'node';
    const distanceM = polygons.length
      ? Math.min(...polygons.map((poly) => ringDistance(plotXY, poly[0].map(toXY))))
      : pointRingDistance(toXY(f.properties.node), plotXY);
    if (!best || distanceM < best.distanceM) {
      best = {
        name: f.properties.name,
        nameTh: f.properties.name_th,
        network: f.properties.network,
        source,
        distanceM,
      };
    }
  }
  return best;
}
