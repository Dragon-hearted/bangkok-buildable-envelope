// Pre-fill for a road edge: the road in roads.geojson that the plot edge most likely faces.
import { localProjection, type LonLat, type XY } from '../core/geo/projection';
import { pointInRing, segmentDistance } from './planar';
import { roadName, type RoadFeature, type RoadWidthSource } from './siteData';

/** Roads further than this from the edge are not offered. */
export const NEAREST_ROAD_MAX_M = 30;
/** A road segment within this angle of the edge counts as parallel, and parallel roads win. */
export const PARALLEL_DEG = 30;

export interface RoadEstimate {
  name: string;
  widthM: number;
  source: RoadWidthSource;
  roadClass: string;
  /** Shortest distance from the plot edge to the road's centreline (or carriageway line), metres. */
  distanceM: number;
  /** Angle between the edge and the nearest road segment, 0 to 90 degrees. */
  angleDeg: number;
  parallel: boolean;
}

const DEG_PER_M_LAT = 1 / 111_195;

/** Acute angle in degrees between the directions u and v. */
function angleBetween(u: XY, v: XY): number {
  const a = Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) * (180 / Math.PI);
  return a > 90 ? 180 - a : a;
}

/** Road segments a little inside the edge line still count: a plot edge drawn over the kerb is common. */
export const INNER_SLACK_M = 0.5;

/** Each road's lon/lat box, worked out once, so far roads are skipped without looking at their segments. */
const boxes = new WeakMap<RoadFeature, [number, number, number, number]>();
function boxOf(road: RoadFeature): [number, number, number, number] {
  let box = boxes.get(road);
  if (!box) {
    const cs = road.geometry.coordinates;
    box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [lon, lat] of cs) {
      box[0] = Math.min(box[0], lon);
      box[1] = Math.min(box[1], lat);
      box[2] = Math.max(box[2], lon);
      box[3] = Math.max(box[3], lat);
    }
    boxes.set(road, box);
  }
  return box;
}

function signedArea(ring: XY[]): number {
  let a2 = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    a2 += x1 * y2 - x2 * y1;
  }
  return a2 / 2;
}

/** The part of segment p-q with s(point) >= min, where s is the offset along n from o; null if none. */
function clipToSide(p: XY, q: XY, o: XY, n: XY, min: number): [XY, XY] | null {
  const sp = (p[0] - o[0]) * n[0] + (p[1] - o[1]) * n[1];
  const sq = (q[0] - o[0]) * n[0] + (q[1] - o[1]) * n[1];
  if (sp < min && sq < min) return null;
  if (sp >= min && sq >= min) return [p, q];
  const t = (min - sp) / (sq - sp);
  const cut: XY = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  return sp >= min ? [p, cut] : [cut, q];
}

/**
 * The road a plot edge a-b most likely faces: among road segments within maxM of the edge, parallel ones
 * (within PARALLEL_DEG) first, then the nearest. With `plot` (a-b must be one of its edges, in ring order),
 * only the part of a road on the outer side of the edge counts, so a rear edge does not take the road
 * across the plot, and segments with both ends inside the plot (a driveway) are skipped.
 * Null when no road is within maxM.
 */
export function nearestRoad(
  a: LonLat,
  b: LonLat,
  roads: readonly RoadFeature[],
  { maxM = NEAREST_ROAD_MAX_M, plot }: { maxM?: number; plot?: LonLat[] } = {},
): RoadEstimate | null {
  const origin: LonLat = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const { toXY } = localProjection(origin);
  const ea = toXY(a);
  const eb = toXY(b);
  const dir: XY = [eb[0] - ea[0], eb[1] - ea[1]];
  const len = Math.hypot(dir[0], dir[1]);
  const plotXY = plot?.map(toXY);
  // Outward normal of the edge: to the right of a-b on a counter-clockwise ring, to the left on a clockwise one.
  const out: XY | null =
    plotXY && plotXY.length >= 3 && len > 0
      ? signedArea(plotXY) > 0
        ? [dir[1] / len, -dir[0] / len]
        : [-dir[1] / len, dir[0] / len]
      : null;

  // Quick reject in degrees: the edge's box grown by maxM (and a little more for the longitude scale).
  const padLat = maxM * DEG_PER_M_LAT * 1.01;
  const padLon = padLat / Math.cos((origin[1] * Math.PI) / 180);
  const minLon = Math.min(a[0], b[0]) - padLon;
  const maxLon = Math.max(a[0], b[0]) + padLon;
  const minLat = Math.min(a[1], b[1]) - padLat;
  const maxLat = Math.max(a[1], b[1]) + padLat;

  let best: RoadEstimate | null = null;
  for (const road of roads) {
    const box = boxOf(road);
    if (box[2] < minLon || box[0] > maxLon || box[3] < minLat || box[1] > maxLat) continue;
    const cs = road.geometry.coordinates;
    for (let i = 0; i < cs.length - 1; i++) {
      const p = cs[i];
      const q = cs[i + 1];
      if (Math.max(p[0], q[0]) < minLon || Math.min(p[0], q[0]) > maxLon) continue;
      if (Math.max(p[1], q[1]) < minLat || Math.min(p[1], q[1]) > maxLat) continue;
      const pp = toXY(p);
      const qq = toXY(q);
      if (plotXY && pointInRing(pp, plotXY) && pointInRing(qq, plotXY)) continue;
      const outer = out ? clipToSide(pp, qq, ea, out, -INNER_SLACK_M) : [pp, qq];
      if (!outer) continue;
      const distanceM = segmentDistance(ea, eb, outer[0], outer[1]);
      if (distanceM > maxM) continue;
      const angleDeg = angleBetween(dir, [qq[0] - pp[0], qq[1] - pp[1]]);
      const parallel = angleDeg <= PARALLEL_DEG;
      const better =
        !best || (parallel && !best.parallel) || (parallel === best.parallel && distanceM < best.distanceM);
      if (better) {
        best = {
          name: roadName(road.properties),
          widthM: road.properties.width_m,
          source: road.properties.width_source,
          roadClass: road.properties.class,
          distanceM,
          angleDeg,
          parallel,
        };
      }
    }
  }
  return best;
}
