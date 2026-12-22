// Small planar helpers on metric (x, y) points, for the site checks in this folder.
import type { XY } from '../core/geo/projection';

/** Distance from p to the segment a-b. */
export function pointSegmentDistance(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

const cross = (o: XY, a: XY, b: XY) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/** True when the segments a-b and c-d cross at one point inside both (touching at an end does not count). */
export function segmentsCross(a: XY, b: XY, c: XY, d: XY): boolean {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Shortest distance between the segments a-b and c-d (0 when they cross). */
export function segmentDistance(a: XY, b: XY, c: XY, d: XY): number {
  if (segmentsCross(a, b, c, d)) return 0;
  return Math.min(
    pointSegmentDistance(a, c, d),
    pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b),
    pointSegmentDistance(d, a, b),
  );
}

/** Even-odd test of p against an open or closed ring. Points on the boundary may go either way. */
export function pointInRing(p: XY, ring: XY[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** p inside the outer ring and outside every hole. */
export function pointInPolygon(p: XY, rings: XY[][]): boolean {
  if (!rings.length || !pointInRing(p, rings[0])) return false;
  return !rings.slice(1).some((hole) => pointInRing(p, hole));
}

/** The edges of a ring (open or closed) as [start, end] pairs, closing the ring. */
export function ringEdges(ring: XY[]): [XY, XY][] {
  const closed = ring.length > 1 && ring[0][0] === ring.at(-1)![0] && ring[0][1] === ring.at(-1)![1];
  const pts = closed ? ring.slice(0, -1) : ring;
  return pts.map((p, i) => [p, pts[(i + 1) % pts.length]]);
}

/** Area-weighted centroid of a ring (open or closed); the vertex mean if the area is zero. */
export function ringCentroid(ring: XY[]): XY {
  const edges = ringEdges(ring);
  let a2 = 0;
  let cx = 0;
  let cy = 0;
  for (const [[x1, y1], [x2, y2]] of edges) {
    const f = x1 * y2 - x2 * y1;
    a2 += f;
    cx += (x1 + x2) * f;
    cy += (y1 + y2) * f;
  }
  if (Math.abs(a2) < 1e-12) {
    const pts = edges.map(([p]) => p);
    return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  }
  return [cx / (3 * a2), cy / (3 * a2)];
}
