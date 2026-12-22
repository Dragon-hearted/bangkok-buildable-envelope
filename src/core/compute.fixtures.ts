// Test fixtures: plots drawn in metres around Asok, turned into lon/lat SiteInput.
import { type LonLat, localProjection, type XY } from './geo/projection';
import type { MultiPolygonXY, SiteInput, SiteResult } from './types';

export const ASOK: LonLat = [100.5603, 13.737];
const proj = localProjection(ASOK);

export interface TestRoad {
  edge: number;
  widthM: number;
  name?: string;
}

export function siteInput(points: XY[], roads: TestRoad[], extra: Partial<SiteInput> = {}): SiteInput {
  return {
    plot: points.map(proj.toLonLat),
    roadEdges: roads.map((r) => ({
      edgeIndex: r.edge,
      roadName: r.name ?? 'Test Road',
      widthM: r.widthM,
      widthSource: 'user',
    })),
    type: 'condo',
    stationDistanceM: null,
    insideZone: 'inside',
    ...extra,
  };
}

/** Result metres (centred on the result's origin) back to the test's frame (centred on ASOK). */
export function toTestFrame(result: SiteResult, mp: MultiPolygonXY): MultiPolygonXY {
  const back = localProjection(result.site.origin).toLonLat;
  return mp.map((poly) => poly.map((ring) => ring.map((p) => proj.toXY(back(p)))));
}

export function rect(w: number, h: number): XY[] {
  return [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
}

/** Concave L: a 50 × 20 m foot and a 20 × 30 m arm on its left end. */
export const L_PLOT: XY[] = [
  [0, 0],
  [50, 0],
  [50, 20],
  [20, 20],
  [20, 50],
  [0, 50],
];

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function allVertices(mp: MultiPolygonXY): XY[] {
  return mp.flatMap((poly) => poly.flat());
}

/** Distance from p to the segment a-b, written here so tests do not lean on the module's own geometry. */
export function distToSegment([px, py]: XY, [ax, ay]: XY, [bx, by]: XY): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
