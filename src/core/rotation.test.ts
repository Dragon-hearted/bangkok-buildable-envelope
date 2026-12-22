// Rotation sweeps (validation finding C1): the setback geometry must not depend on the plot's orientation.
// Every check here uses its own geometry code (distances, point-in-polygon, half-plane inset), not the module's.
// Area tolerance 0.05 m²: rounding to Clipper's 0.1 mm grid moves a 176 m outline by under 0.02 m², and the arcs
// (1 cm overshoot at most) add under 0.04 m² on the L's one reflex corner. The bug this guards against was off by
// up to 1,800 m².
import { describe, expect, it } from 'vitest';
import { compute } from './compute';
import { L_PLOT, rng, siteInput } from './compute.fixtures';
import type { XY } from './geo/projection';
import { multiPolygonAreaM2, setbackPolygon } from './geo/setback';
import type { MultiPolygonXY } from './types';

const rotate = (p: XY, deg: number): XY => {
  const t = (deg * Math.PI) / 180;
  return [p[0] * Math.cos(t) - p[1] * Math.sin(t), p[0] * Math.sin(t) + p[1] * Math.cos(t)];
};
const rectAt = (w: number, h: number, deg: number): XY[] =>
  (
    [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ] as XY[]
  ).map((p) => rotate(p, deg));

function distToSegment([px, py]: XY, [ax, ay]: XY, [bx, by]: XY): number {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

function insideRing([px, py]: XY, ring: XY[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const insideMulti = (p: XY, mp: MultiPolygonXY) =>
  mp.some(([outer, ...holes]) => insideRing(p, outer) && !holes.some((h) => insideRing(p, h)));

const shoelace = (ring: XY[]) =>
  Math.abs(
    ring.reduce((s, [x1, y1], i) => s + x1 * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y1, 0),
  ) / 2;

/** Exact per-edge inset of a convex ring by half-plane clipping (Sutherland-Hodgman). */
function halfPlaneInset(ring: XY[], d: number[]): XY[] {
  const ccw =
    ring.reduce((s, [x1, y1], i) => s + x1 * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y1, 0) >
    0;
  let poly = ring;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const s = ccw ? 1 : -1;
    const nx = (-s * (b[1] - a[1])) / len;
    const ny = (s * (b[0] - a[0])) / len;
    const f = (p: XY) => (p[0] - a[0]) * nx + (p[1] - a[1]) * ny - d[i];
    const next: XY[] = [];
    for (let j = 0; j < poly.length; j++) {
      const p = poly[j];
      const q = poly[(j + 1) % poly.length];
      if (f(p) >= 0) next.push(p);
      if (f(p) >= 0 !== f(q) >= 0) {
        const u = f(p) / (f(p) - f(q));
        next.push([p[0] + u * (q[0] - p[0]), p[1] + u * (q[1] - p[1])]);
      }
    }
    poly = next;
  }
  return poly;
}

describe('setbackPolygon at every orientation', () => {
  it.each([
    [35, 50, 6],
    [40, 60, 2],
    [40, 60, 3],
    [40, 60, 6],
    [23.7, 41.3, 2.5],
  ])('rectangle %d × %d with %d m on every edge: area by hand at 0-359°', (w, h, d) => {
    const bad: number[] = [];
    for (let deg = 0; deg < 360; deg++) {
      const area = multiPolygonAreaM2(setbackPolygon(rectAt(w, h, deg), [d, d, d, d]));
      if (Math.abs(area - (w - 2 * d) * (h - 2 * d)) > 0.05) bad.push(deg);
    }
    expect(bad).toEqual([]);
  });

  it('concave L at every 5°: area by hand, and 400 sampled points obey each edge distance both ways', () => {
    const d = [1.2, 3, 2, 5, 3, 4];
    const rand = rng(11);
    const bad: number[] = [];
    for (let deg = 0; deg < 360; deg += 5) {
      const ring = L_PLOT.map((p) => rotate(p, deg));
      // Uniform 2 m: foot 46 × 16, arm 16 × 30, plus the square at the reflex corner minus a quarter disc.
      const uniform = multiPolygonAreaM2(setbackPolygon(ring, [2, 2, 2, 2, 2, 2]));
      if (Math.abs(uniform - (46 * 16 + 16 * 30 + 4 - Math.PI)) > 0.05) bad.push(deg);
      const mp = setbackPolygon(ring, d);
      let sampled = 0;
      while (sampled < 400) {
        const local: XY = [rand() * 50, rand() * 50];
        if (!insideRing(local, L_PLOT)) continue;
        sampled++;
        const p = rotate(local, deg);
        const gap = Math.min(...ring.map((a, i) => distToSegment(p, a, ring[(i + 1) % ring.length]) - d[i]));
        // Kept points are never closer than d_i (2 mm slack); removed ones are closer, up to the 1 cm arc tolerance.
        if (insideMulti(p, mp) ? gap < -0.002 : gap > 0.012) bad.push(deg);
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });

  it('jittered near-rectangles at random orientations match an exact half-plane inset', () => {
    const rand = rng(777);
    const bad: number[] = [];
    for (let k = 0; k < 300; k++) {
      const deg = rand() * 360;
      const jitter = k % 3 === 0 ? 0 : k % 3 === 1 ? 0.05 : 0.3;
      const ring = (
        [
          [0, 0],
          [40, 0],
          [40, 60],
          [0, 60],
        ] as XY[]
      ).map(([x, y]) => rotate([x + (rand() - 0.5) * 2 * jitter, y + (rand() - 0.5) * 2 * jitter], deg));
      const d = [1.2, 3, 2, 6];
      const got = multiPolygonAreaM2(setbackPolygon(ring, d));
      if (Math.abs(got - shoelace(halfPlaneInset(ring, d))) > 0.05) bad.push(k);
    }
    expect(bad).toEqual([]);
  });
});

describe('compute at every orientation', () => {
  it('40 × 60 on a 12 m road, 0-359°: band areas by hand, 6 m high-rise setback, 2x plane, top at 131 m', () => {
    const bad: string[] = [];
    for (let deg = 0; deg < 360; deg++) {
      const pts = rectAt(40, 60, deg);
      const r = compute(siteInput(pts, [{ edge: 0, widthM: 12 }]));
      const ring = r.site.ringXY;
      const ord = r.envelope.ordinary.bands.find((b) => 5 <= b.topM)!;
      const hr = r.envelope.highRise;
      if (Math.abs(ord.areaM2 - 36 * 56.8) > 0.05) bad.push(`${deg}: ordinary area ${ord.areaM2}`);
      if (Math.abs(hr.bands[0].areaM2 - 28 * 48) > 0.05) bad.push(`${deg}: high-rise area ${hr.bands[0].areaM2}`);
      if (hr.maxHeightM !== 131) bad.push(`${deg}: high-rise top ${hr.maxHeightM}`);
      // Road edge 0 is ring[0]-ring[1]; the far boundary line is 12 m outside it.
      const [a, b] = [ring[0], ring[1]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const inward: XY = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
      for (const band of hr.bands) {
        for (const p of band.polygon.flat(2)) {
          const nearest = Math.min(...ring.map((q, i) => distToSegment(p, q, ring[(i + 1) % 4])));
          const toFarLine = (p[0] - a[0]) * inward[0] + (p[1] - a[1]) * inward[1] + 12;
          if (nearest < 6 - 0.002) bad.push(`${deg}: vertex ${nearest.toFixed(3)} m from an edge`);
          if (toFarLine < band.topM / 2 - 0.002)
            bad.push(`${deg}: vertex ${toFarLine.toFixed(3)} m from the far line at ${band.topM} m`);
        }
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });
});
