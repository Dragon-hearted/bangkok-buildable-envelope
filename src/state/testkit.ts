// Test helpers: build lon/lat shapes from metric ones, and read the real site data without fetch.
import { localProjection, type LonLat, type XY } from '../core/geo/projection';
import roadsRaw from '../../public/data/roads.geojson?raw';
import stationsRaw from '../../public/data/stations.geojson?raw';
import zoneRaw from '../../public/data/zone-y10-7.geojson?raw';
import type { FeatureCollection, RoadFeature, StationFeature, ZoneFeature } from './siteData';

export const ORIGIN: LonLat = [100.5648, 13.7318];
const proj = localProjection(ORIGIN);
export const ll = (p: XY): LonLat => proj.toLonLat(p);
export const lls = (ring: XY[]): LonLat[] => ring.map(ll);

export const realRoads = (JSON.parse(roadsRaw) as FeatureCollection<RoadFeature>).features;
export const realStations = (JSON.parse(stationsRaw) as FeatureCollection<StationFeature>).features;
export const realZone = (JSON.parse(zoneRaw) as FeatureCollection<ZoneFeature>).features[0];

/**
 * A 40 x 45 m plot just inside the zone's north edge, its edge 0 along the south side of Sukhumvit Road
 * (the e2e tests use the same corners).
 */
export const SUKHUMVIT_PLOT: LonLat[] = [
  [100.564268, 13.7341387],
  [100.5645685, 13.7339285],
  [100.564325, 13.7336001],
  [100.5640245, 13.7338103],
];

/** SUKHUMVIT_PLOT with edge 0 (corners 0 and 1) moved `m` metres into the plot, away from Sukhumvit Road. */
export function sukhumvitEdgeMovedBack(m: number): LonLat[] {
  const proj = localProjection(SUKHUMVIT_PLOT[0]);
  const xy = SUKHUMVIT_PLOT.map(proj.toXY);
  const dx = xy[3][0] - xy[0][0];
  const dy = xy[3][1] - xy[0][1];
  const len = Math.hypot(dx, dy);
  return xy.map((p, i) => proj.toLonLat(i < 2 ? [p[0] + (dx / len) * m, p[1] + (dy / len) * m] : p));
}

/** A 20 x 20 m plot in the middle of a block west of Soi 22: about 50 m from any road line. */
export const BLOCK_PLOT: LonLat[] = [
  [100.56443, 13.73212],
  [100.56461, 13.73212],
  [100.56461, 13.7323],
  [100.56443, 13.7323],
];
