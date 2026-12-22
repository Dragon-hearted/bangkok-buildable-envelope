// Notched and stepped plots (validation finding C1, cycle 2): a short jog between near-parallel edges made
// clipper2-js 1.2.4 (the engine before clipper2-ts) return pieces inside the setbacks. Every check here uses
// distance and point-in-polygon code written in this file.
import { describe, expect, it } from 'vitest';
import { compute } from '../compute';
import { rng } from '../compute.fixtures';
import type { MultiPolygonXY } from '../types';
import type { XY } from './projection';
import { multiPolygonAreaM2, setbackPolygon } from './setback';
import { FAILING_RINGS, PLOT_467 } from './setback.fixtures';

/** Kept points may sit this far inside a setback (Clipper's 0.1 mm grid, with slack). */
const KEPT_SLACK_M = 0.002;

function dSeg([px, py]: XY, [ax, ay]: XY, [bx, by]: XY): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

function inRing([px, py]: XY, ring: XY[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const inMulti = (p: XY, mp: MultiPolygonXY) =>
  mp.some(([outer, ...holes]) => inRing(p, outer) && !holes.some((h) => inRing(p, h)));

/** Smallest margin (distance to edge i minus d_i) over every vertex of the result. */
function worstVertexMargin(mp: MultiPolygonXY, ring: XY[], d: number[]): number {
  let worst = Infinity;
  for (const v of mp.flat(2)) {
    for (let i = 0; i < ring.length; i++) worst = Math.min(worst, dSeg(v, ring[i], ring[(i + 1) % ring.length]) - d[i]);
  }
  return worst;
}

/** Sampled plot points at least 2 cm clear of every setback that the result leaves out. */
function missingSamples(mp: MultiPolygonXY, ring: XY[], d: number[], rand: () => number, samples: number): number {
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  let missing = 0;
  for (let k = 0; k < samples; k++) {
    const p: XY = [
      Math.min(...xs) + rand() * (Math.max(...xs) - Math.min(...xs)),
      Math.min(...ys) + rand() * (Math.max(...ys) - Math.min(...ys)),
    ];
    if (!inRing(p, ring)) continue;
    const margin = Math.min(...ring.map((a, i) => dSeg(p, a, ring[(i + 1) % ring.length]) - d[i]));
    if (margin > 0.02 && !inMulti(p, mp)) missing++;
  }
  return missing;
}

/** A rectangle with a notch cut into its top edge (a short jog down, a run, a short jog up). */
function notched(rand: () => number): XY[] {
  const w = 30 + rand() * 40;
  const h = 30 + rand() * 40;
  const x1 = w * (0.2 + 0.3 * rand());
  const x2 = x1 + 1 + rand() * 10;
  const e = 0.2 + rand() * 3;
  return [
    [0, 0],
    [w, 0],
    [w, h],
    [x2, h],
    [x2, h - e],
    [x1, h - e],
    [x1, h],
    [0, h],
  ];
}

/** A rectangle whose bottom edge (and, half the time, its right edge) steps out by 0.1-2.1 m part way along. */
function stepped(rand: () => number): XY[] {
  const w = 30 + rand() * 40;
  const h = 25 + rand() * 40;
  const a = w * (0.2 + 0.6 * rand());
  const s = 0.1 + rand() * 2;
  if (rand() < 0.5)
    return [
      [0, 0],
      [a, 0],
      [a, -s],
      [w, -s],
      [w, h],
      [0, h],
    ];
  const b = h * (0.2 + 0.6 * rand());
  const s2 = 0.1 + rand() * 2;
  return [
    [0, 0],
    [a, 0],
    [a, -s],
    [w, -s],
    [w, b],
    [w + s2, b],
    [w + s2, h],
    [0, h],
  ];
}

/** Random rotation and translation, and half the time clockwise. */
function place(pts: XY[], rand: () => number): XY[] {
  const t = rand() * 2 * Math.PI;
  const [tx, ty] = [(rand() - 0.5) * 200, (rand() - 0.5) * 200];
  const out = pts.map(([x, y]): XY => [x * Math.cos(t) - y * Math.sin(t) + tx, x * Math.sin(t) + y * Math.cos(t) + ty]);
  return rand() < 0.5 ? out.reverse() : out;
}

function setbacks(n: number, rand: () => number): number[] {
  const mode = rand();
  const choices = [0, 1.2, 2, 3, 6];
  return Array.from({ length: n }, () =>
    mode < 0.3 ? 2 : mode < 0.5 ? 6 : choices[Math.floor(rand() * choices.length)],
  );
}

describe('setbackPolygon on the rings that failed in cycle 2', () => {
  it.each(FAILING_RINGS.map((c) => [c.id, c] as const))(
    '%s: every vertex keeps its setbacks and no clear point is lost',
    (_, { ring, d }) => {
      const mp = setbackPolygon(ring, d);
      expect(worstVertexMargin(mp, ring, d)).toBeGreaterThan(-KEPT_SLACK_M);
      expect(missingSamples(mp, ring, d, rng(1), 3000)).toBe(0);
    },
  );

  it('#2670 with 6 m all round: one piece of about 1,236.6 m² (4 cm grid estimate), not 1,301.6 m² in 4', () => {
    const { ring, d } = FAILING_RINGS.find((c) => c.id === '#2670')!;
    const mp = setbackPolygon(ring, d);
    expect(mp).toHaveLength(1);
    expect(Math.abs(multiPolygonAreaM2(mp) - 1236.6)).toBeLessThan(0.5);
  });
});

describe('compute on plot 467', () => {
  it('every band vertex keeps the ข้อ 50 side setbacks, and band (0, 9] is one piece', () => {
    // Road setbacks and Reg 33 ข้อ 4 are switched off, so the side edges 0-3 carry 2 m up to 9 m and 3 m above.
    const r = compute(PLOT_467);
    const ring = r.site.ringXY;
    expect(r.warnings.map((w) => w.code)).not.toContain('geometry-check-failed');
    for (const band of r.envelope.ordinary.bands) {
      const side = band.topM <= 9 ? 2 : 3;
      const d = ring.map((_, i) => (i === 4 || i === 5 ? 0 : side));
      expect(worstVertexMargin(band.polygon, ring, d)).toBeGreaterThan(-KEPT_SLACK_M);
    }
    const low = r.envelope.ordinary.bands.find((b) => b.topM <= 9)!;
    expect(low.polygon).toHaveLength(1);
    expect(low.areaM2).toBeCloseTo(1175.43, 1);
  });
});

describe('notched and stepped plots: every result vertex keeps its setbacks', () => {
  it.each([11, 23, 37])('seed %i: 400 plots, no vertex inside a setback, no clear point lost', (seed) => {
    const rand = rng(seed);
    const bad: string[] = [];
    for (let k = 0; k < 400; k++) {
      const ring = place(k % 2 ? notched(rand) : stepped(rand), rand);
      const d = setbacks(ring.length, rand);
      const mp = setbackPolygon(ring, d);
      const margin = worstVertexMargin(mp, ring, d);
      const missing = missingSamples(mp, ring, d, rand, 150);
      if (margin < -KEPT_SLACK_M || missing) bad.push(`plot ${k}: margin ${margin.toFixed(3)} m, ${missing} lost`);
    }
    expect(bad).toEqual([]);
  });
});
