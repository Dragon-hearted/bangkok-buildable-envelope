// Regression inputs from validation cycle 3 (findings C2, C3) and a family of multi-notch plots. clipper2-js hung on
// several of these inputs, and a synchronous loop cannot be stopped from the test's own thread, so every
// setbackPolygon and compute call here runs in a worker thread that is ended after a time limit. Every check uses
// geometry written in this file: distances, point-in-polygon, and the exact area by scanlines. The worker loads the
// project's TypeScript through Node's own type stripping (Node 22.18 or later).
import { describe, expect, it } from 'vitest';
import { distToSegment, rng } from '../compute.fixtures';
import type { MultiPolygonXY, SiteResult } from '../types';
import type { XY } from './projection';
import { ARC_TOLERANCE_M } from './setback';
import { HANG_RINGS, REGRESSION_SITES, SHORT_RINGS } from './setback.cycle3.fixtures';
import { FAILING_RINGS } from './setback.fixtures';

/** Kept points may sit this far inside a setback (Clipper's 0.1 mm grid, with slack). */
const KEPT_SLACK_M = 0.002;
/** The outline may stray this far from the setback it lies on: the circumscribed arcs, plus the grid. */
const TIGHT_SLACK_M = ARC_TOLERANCE_M + KEPT_SLACK_M;
/** The arcs remove a little more than the true circles do: allowed shortfall against the exact area, in m². */
const ARC_SHORTFALL_M2 = 0.5;
/** Hard limit for one batch of calls in the worker. clipper2-ts runs each of these in milliseconds. */
const LIMIT_MS = 20_000;
/** Vitest's own limit for a test that waits on the worker (it cannot stop a busy thread, only a waiting one). */
const TEST_MS = 60_000;

// ---------------------------------------------------------------- worker with a time limit

/** Worker body (CommonJS): loads a project module with Node's type stripping, runs one export on each argument list. */
const BOOT = `
const { parentPort, workerData } = require('node:worker_threads');
const { registerHooks } = require('node:module');
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (e) {
      if (/^\\.\\.?\\//.test(specifier)) return next(specifier + '.ts', context);
      throw e;
    }
  },
});
import(workerData.url).then(
  (m) => {
    const out = workerData.calls.map((args) => {
      let checkFailed = false;
      const t = performance.now();
      const result = m[workerData.name](...args, () => { checkFailed = true; });
      return { ms: performance.now() - t, checkFailed, result };
    });
    parentPort.postMessage({ out });
  },
  (e) => parentPort.postMessage({ error: String((e && e.stack) || e) }),
);
`;

interface WorkerLike {
  on(event: 'message' | 'error', listener: (value: never) => void): void;
  terminate(): Promise<number>;
}
type WorkerCtor = new (source: string, options: { eval: boolean; workerData: unknown }) => WorkerLike;

interface Run<T> {
  ms: number;
  /** onCheckFailed was called (the module's geometry check failed on every try). */
  checkFailed: boolean;
  result: T;
}

/** Runs export name of file on each argument list (plus an onCheckFailed callback) in a worker; rejects after limitMs. */
async function inWorker<T>(file: string, name: string, calls: unknown[][], limitMs = LIMIT_MS): Promise<Run<T>[]> {
  const { Worker } = (await import(/* @vite-ignore */ 'node:worker_threads' as string)) as { Worker: WorkerCtor };
  const url = new URL(file, import.meta.url).href;
  const worker = new Worker(BOOT, { eval: true, workerData: { url, name, calls } });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      void worker.terminate();
      reject(new Error(`${name}: ${calls.length} calls gave no result within ${limitMs} ms (hang?)`));
    }, limitMs);
    worker.on('message', (m: { out?: Run<T>[]; error?: string }) => {
      clearTimeout(timer);
      void worker.terminate();
      if (m.out) resolve(m.out);
      else reject(new Error(m.error));
    });
    worker.on('error', (e: Error) => {
      clearTimeout(timer);
      reject(e);
    });
  });
}

const setbackRuns = (calls: { ring: XY[]; d: number[] }[]) =>
  inWorker<MultiPolygonXY>(
    './setback.ts',
    'setbackPolygon',
    calls.map(({ ring, d }) => [ring, d]),
  );

// ---------------------------------------------------------------- independent geometry

function inRing([px, py]: XY, ring: XY[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const shoelace = (ring: XY[]) =>
  ring.reduce((s, [x1, y1], i) => s + x1 * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * y1, 0) / 2;

const areaOf = (mp: MultiPolygonXY) =>
  mp.reduce(
    (s, [outer, ...holes]) => s + Math.abs(shoelace(outer)) - holes.reduce((h, r) => h + Math.abs(shoelace(r)), 0),
    0,
  );

/** Distance to edge i minus its setback, at the edge that comes closest (negative inside a setback). */
function margin(p: XY, ring: XY[], d: number[]): number {
  let m = Infinity;
  for (let i = 0; i < ring.length; i++) m = Math.min(m, distToSegment(p, ring[i], ring[(i + 1) % ring.length]) - d[i]);
  return m;
}

const distToRing = (p: XY, ring: XY[]) => margin(p, ring, ring.map(() => 0));

/**
 * Points every 10 cm along every result edge. worstKept: the lowest margin (or minus the distance outside the plot).
 * loosest: the highest margin, which is about 0 wherever the outline lies on a setback line, arc or zero-setback edge.
 */
function outlineMargins(mp: MultiPolygonXY, ring: XY[], d: number[]) {
  let worstKept = Infinity;
  let loosest = -Infinity;
  for (const r of mp.flat()) {
    for (let j = 0; j < r.length; j++) {
      const [a, b] = [r[j], r[(j + 1) % r.length]];
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1));
      for (let s = 0; s < steps; s++) {
        const p: XY = [a[0] + (s / steps) * (b[0] - a[0]), a[1] + (s / steps) * (b[1] - a[1])];
        let m = margin(p, ring, d);
        loosest = Math.max(loosest, m);
        if (!inRing(p, ring)) m = Math.min(m, -distToRing(p, ring));
        worstKept = Math.min(worstKept, m);
      }
    }
  }
  return { worstKept, loosest };
}

/** Where on the line y = y0 the capsule of radius r around a-b lies (an interval: the capsule is convex). */
function capsuleSpan(y0: number, a: XY, b: XY, r: number): [number, number] | null {
  if (r <= 0) return null;
  const spans: [number, number][] = [];
  for (const c of [a, b]) {
    const dy = y0 - c[1];
    if (Math.abs(dy) < r) spans.push([c[0] - Math.sqrt(r * r - dy * dy), c[0] + Math.sqrt(r * r - dy * dy)]);
  }
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const l2 = dx * dx + dy * dy;
  if (l2 > 0) {
    // The rectangle: 0 ≤ projection ≤ 1 and |offset| < r, each linear in x along the line.
    let lo = -Infinity;
    let hi = Infinity;
    const bound = (k: number, c: number, min: number, max: number) => {
      if (Math.abs(k) < 1e-15) {
        if (c < min || c > max) [lo, hi] = [Infinity, -Infinity];
        return;
      }
      const [x1, x2] = [(min - c) / k, (max - c) / k].sort((u, v) => u - v);
      [lo, hi] = [Math.max(lo, x1), Math.min(hi, x2)];
    };
    bound(dx / l2, (-a[0] * dx + (y0 - a[1]) * dy) / l2, 0, 1);
    const l = Math.sqrt(l2);
    bound(-dy / l, (a[0] * dy + (y0 - a[1]) * dx) / l, -r, r);
    if (lo < hi) spans.push([lo, hi]);
  }
  return spans.length ? [Math.min(...spans.map((s) => s[0])), Math.max(...spans.map((s) => s[1]))] : null;
}

/**
 * Exact area of the points of the plot at least d[i] from edge i (true circles), by scanlines h metres apart (at
 * 2 cm the scanlines stay within 0.01 m² of 2 mm ones on every regression ring).
 */
function exactSetbackArea(ring: XY[], d: number[], h = 0.02): number {
  const ys = ring.map((p) => p[1]);
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const n = Math.ceil((y1 - y0) / h);
  const step = (y1 - y0) / n;
  let total = 0;
  for (let k = 0; k < n; k++) {
    const y = y0 + (k + 0.5) * step;
    const xs: number[] = [];
    for (let i = 0; i < ring.length; i++) {
      const [p, q] = [ring[i], ring[(i + 1) % ring.length]];
      if (p[1] > y !== q[1] > y) xs.push(p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0]));
    }
    xs.sort((u, v) => u - v);
    const cuts: [number, number][] = [];
    for (let i = 0; i < ring.length; i++) {
      const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
      if (y < Math.min(a[1], b[1]) - d[i] || y > Math.max(a[1], b[1]) + d[i]) continue;
      const c = capsuleSpan(y, a, b, d[i]);
      if (c) cuts.push(c);
    }
    cuts.sort((u, v) => u[0] - v[0]);
    const merged: [number, number][] = [];
    for (const c of cuts) {
      const last = merged[merged.length - 1];
      if (last && c[0] <= last[1]) last[1] = Math.max(last[1], c[1]);
      else merged.push([c[0], c[1]]);
    }
    for (let i = 0; i + 1 < xs.length; i += 2) {
      let len = xs[i + 1] - xs[i];
      for (const [l, r] of merged) len -= Math.max(0, Math.min(r, xs[i + 1]) - Math.max(l, xs[i]));
      total += len;
    }
  }
  return total * step;
}

/** Everything that can be wrong with a setback result, as text (empty when it is right). */
function problems(mp: MultiPolygonXY, ring: XY[], d: number[], exact = exactSetbackArea(ring, d)): string[] {
  const { worstKept, loosest } = outlineMargins(mp, ring, d);
  const area = areaOf(mp);
  const out: string[] = [];
  if (worstKept < -KEPT_SLACK_M) out.push(`outline ${(-worstKept).toFixed(3)} m inside a setback or outside the plot`);
  if (mp.length && loosest > TIGHT_SLACK_M)
    out.push(`outline ${loosest.toFixed(3)} m clear of every setback (area missing)`);
  if (area > exact + 0.05 || area < exact - ARC_SHORTFALL_M2)
    out.push(`area ${area.toFixed(3)} m², exact ${exact.toFixed(3)} m²`);
  return out;
}

// ---------------------------------------------------------------- the multi-notch family

/** Simple ring, and not nearly touching itself: edges that are not neighbours stay 5 cm apart. */
function isSimple(ring: XY[]): boolean {
  const n = ring.length;
  const cross = (o: XY, p: XY, q: XY) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const [a, b, c, e] = [ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n]];
      if (cross(c, e, a) * cross(c, e, b) < 0 && cross(a, b, c) * cross(a, b, e) < 0) return false;
      const ends = [distToSegment(a, c, e), distToSegment(b, c, e), distToSegment(c, a, b), distToSegment(e, a, b)];
      if (Math.min(...ends) < 0.05) return false;
    }
  }
  return true;
}

/**
 * A 25-60 m rectangle whose sides carry one to three features each, 3.5 m or more from the corners: notches (0.2-3 m
 * deep, 0.3-10 m wide, a quarter of them bumps outwards) and short jogs (the edge steps 0.2-1 m and carries on).
 */
function multiNotch(rand: () => number): XY[] {
  const W = 25 + rand() * 35;
  const H = 25 + rand() * 35;
  const corners: XY[] = [
    [0, 0],
    [W, 0],
    [W, H],
    [0, H],
  ];
  const ring: XY[] = [];
  for (let s = 0; s < 4; s++) {
    const [a, b] = [corners[s], corners[(s + 1) % 4]];
    const L = s % 2 ? H : W;
    const t: XY = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const at = (u: number, o: number): XY => [a[0] + t[0] * u - t[1] * o, a[1] + t[1] * u + t[0] * o];
    ring.push(a);
    let u = 3.5 + rand() * 3;
    let off = 0;
    for (let k = 1 + Math.floor(rand() * 3); k > 0 && u < L - 3.5; k--) {
      if (rand() < 0.5) {
        const depth = (rand() < 0.7 ? 0.2 + rand() * 0.8 : 1 + rand() * 2) * (rand() < 0.75 ? 1 : -1);
        const width = rand() < 0.3 ? 0.3 + rand() * 0.7 : 1 + rand() * 9;
        if (u + width > L - 3.5) break;
        ring.push(at(u, off), at(u, off + depth), at(u + width, off + depth), at(u + width, off));
        u += width + 0.5 + rand() * 8;
      } else {
        const next = Math.max(-2, Math.min(2, off + (rand() < 0.5 ? -1 : 1) * (0.2 + rand() * 0.8)));
        ring.push(at(u, off), at(u, next));
        off = next;
        u += 0.3 + rand() * (rand() < 0.3 ? 1 : 10);
      }
    }
    if (off) {
      const end = Math.min(u, L - 3.5);
      ring.push(at(end, off), at(end, 0));
    }
  }
  return ring;
}

/** Random rotation and translation, and half the time clockwise (setbacks follow their edges). */
function place(ring: XY[], d: number[], rand: () => number): { ring: XY[]; d: number[] } {
  const th = rand() * 2 * Math.PI;
  const [tx, ty] = [(rand() - 0.5) * 300, (rand() - 0.5) * 300];
  const [c, s] = [Math.cos(th), Math.sin(th)];
  const moved = ring.map(([x, y]): XY => [x * c - y * s + tx, x * s + y * c + ty]);
  if (rand() < 0.5) return { ring: moved, d };
  // Reversed, edge i runs from the old vertex n − 1 − i to n − 2 − i: the old edge n − 2 − i.
  const n = ring.length;
  return { ring: [...moved].reverse(), d: moved.map((_, i) => d[(((n - 2 - i) % n) + n) % n]) };
}

function familyCase(rand: () => number): { ring: XY[]; d: number[] } {
  for (let tries = 0; tries < 100; tries++) {
    const ring = multiNotch(rand);
    if (!isSimple(ring)) continue;
    const mode = rand();
    const choices = [0, 1, 1.2, 2, 3, 4.5, 6];
    const d = ring.map(() => (mode < 0.35 ? 6 : mode < 0.5 ? 2 : choices[Math.floor(rand() * choices.length)]));
    return place(ring, d, rand);
  }
  throw new Error('no simple multi-notch plot in 100 tries');
}

// ---------------------------------------------------------------- tests

describe('setbackPolygon on the inputs clipper2-js hung on (C2)', () => {
  it('every call returns within the time limit, in well under a second, with the right shape', async () => {
    const runs = await setbackRuns(HANG_RINGS);
    runs.forEach((run, k) => {
      const { id, ring, d } = HANG_RINGS[k];
      expect(run.ms, id).toBeLessThan(1000);
      expect(run.checkFailed, id).toBe(false);
      expect(problems(run.result, ring, d), id).toEqual([]);
    });
  }, TEST_MS);
});

describe('setbackPolygon on the inputs that came out short with no warning (C3)', () => {
  it('each result has the exact area (less the arcs), and its outline lies on the setbacks', async () => {
    const runs = await setbackRuns(SHORT_RINGS);
    runs.forEach((run, k) => {
      const { id, ring, d, exactM2 } = SHORT_RINGS[k];
      const exact = exactSetbackArea(ring, d);
      expect(Math.abs(exact - exactM2), `${id}: recorded exact area`).toBeLessThan(0.02);
      expect(run.checkFailed, id).toBe(false);
      expect(problems(run.result, ring, d, exact), id).toEqual([]);
    });
  }, TEST_MS);

  it('the cycle-2 rings still come out right', async () => {
    const runs = await setbackRuns(FAILING_RINGS);
    runs.forEach((run, k) => {
      const { id, ring, d } = FAILING_RINGS[k];
      expect(problems(run.result, ring, d), id).toEqual([]);
    });
  }, TEST_MS);
});

describe('compute on the sites that hung (C2) or came out short (C3)', () => {
  it('returns within the time limit with no geometry warning; the high-rise base is the exact 6 m inset', async () => {
    const runs = await inWorker<SiteResult>(
      '../compute.ts',
      'compute',
      REGRESSION_SITES.map((s) => [s.input]),
    );
    runs.forEach((run, k) => {
      const { id } = REGRESSION_SITES[k];
      const r = run.result;
      expect(run.ms, id).toBeLessThan(2000);
      expect(r.warnings.map((w) => w.code), id).not.toContain('geometry-check-failed');
      // Default setbacks give 6 m on every edge of the high-rise base (ข้อ 41 asks at most 3 m for roads ≥ 6 m), and
      // the first band stays below the 2x plane's reach (h / 2 ≤ the plane's road width + 6 m): it is the plain inset.
      const ring = r.site.ringXY;
      const d = ring.map(() => 6);
      const band = r.envelope.highRise.bands[0];
      expect(band, id).toBeDefined();
      expect(band.topM / 2, id).toBeLessThanOrEqual(Math.min(...r.site.planeSegments.map((p) => p.widthM)) + 6);
      expect(problems(band.polygon, ring, d), `${id} high-rise (${band.baseM}, ${band.topM}]`).toEqual([]);
      expect(band.areaM2, id).toBeCloseTo(areaOf(band.polygon), 6);
    });
  }, TEST_MS);
});

describe('multi-notch plots: several notches, bumps and short jogs on every side', () => {
  it.each([3, 17])('seed %i: 150 plots, right shape, no warning, each call fast', async (seed) => {
    const rand = rng(seed);
    const cases = Array.from({ length: 150 }, () => familyCase(rand));
    const runs = await setbackRuns(cases);
    const bad: string[] = [];
    runs.forEach((run, k) => {
      const { ring, d } = cases[k];
      const found = problems(run.result, ring, d);
      if (run.checkFailed) found.push('check failed');
      if (run.ms > 500) found.push(`${run.ms.toFixed(0)} ms`);
      const label = `plot ${k} (${ring.length} vertices, d ${[...new Set(d)].join('/')})`;
      if (found.length) bad.push(`${label}: ${found.join('; ')}`);
    });
    expect(bad).toEqual([]);
  }, TEST_MS);
});
