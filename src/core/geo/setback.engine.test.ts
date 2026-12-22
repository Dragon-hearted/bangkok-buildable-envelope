// Faults injected into the polygon engine (clipper2-ts' boolean, wrapped by vi.mock): each must be caught by the
// checks in difference, retried on a shifted grid, and reported through onCheckFailed when every run has it; compute
// must turn that report into the geometry-check-failed warning.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { compute } from '../compute';
import { rect, siteInput } from '../compute.fixtures';
import type { XY } from './projection';
import { cutByLines, insetMultiPolygon, multiPolygonAreaM2, SCALE, setbackPolygon } from './setback';

type Fault = 'none' | 'ignoreClip' | 'missingArea' | 'dropSubjectHoles';

/** The fault, and how many runs get it (the rest run clean). runs counts every boolean run. */
const engine = vi.hoisted(() => ({ fault: 'none' as Fault, faultyRuns: Infinity, runs: 0 }));

vi.mock('clipper2-ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('clipper2-ts')>();
  const run: typeof real.booleanOpWithPolyTree = (clipType, subject, clip, tree, fillRule) => {
    engine.runs++;
    const fault = engine.runs <= engine.faultyRuns ? engine.fault : 'none';
    if (fault === 'ignoreClip') return real.booleanOpWithPolyTree(clipType, subject, [], tree, fillRule);
    if (fault === 'dropSubjectHoles') {
      const outers = (subject ?? []).filter((path) => real.area(path) > 0);
      return real.booleanOpWithPolyTree(clipType, outers, clip, tree, fillRule);
    }
    if (fault === 'missingArea') {
      // Also keeps out a square in the middle of the subject (side 2, 3, 1, 2, ... m by run): as if area went missing.
      const b = real.getBoundsPaths(subject ?? []);
      const [cx, cy] = [(b.left + b.right) / 2, (b.top + b.bottom) / 2];
      const h = ((1 + (engine.runs % 3)) * SCALE) / 2;
      const square = [
        { x: cx - h, y: cy - h },
        { x: cx + h, y: cy - h },
        { x: cx + h, y: cy + h },
        { x: cx - h, y: cy + h },
      ];
      return real.booleanOpWithPolyTree(clipType, subject, [...(clip ?? []), square], tree, fillRule);
    }
    return real.booleanOpWithPolyTree(clipType, subject, clip, tree, fillRule);
  };
  return { ...real, booleanOpWithPolyTree: run };
});

function inject(fault: Fault, faultyRuns = Infinity) {
  Object.assign(engine, { fault, faultyRuns, runs: 0 });
}

afterEach(() => inject('none'));

/** 40 × 60 with 2 m on every edge: 36 × 56 m. */
const PLOT = rect(40, 60);
const CLEAN_M2 = 36 * 56;

describe('a run that holds forbidden area (setbacks not removed)', () => {
  it('is retried, and the next clean run is returned without a report', () => {
    inject('ignoreClip', 1);
    const onCheckFailed = vi.fn();
    const mp = setbackPolygon(PLOT, [2, 2, 2, 2], onCheckFailed);
    expect(engine.runs).toBe(2);
    expect(multiPolygonAreaM2(mp)).toBeCloseTo(CLEAN_M2, 1);
    expect(onCheckFailed).not.toHaveBeenCalled();
  });

  it('on every run: tried on every grid shift, then reported', () => {
    inject('ignoreClip');
    const onCheckFailed = vi.fn();
    setbackPolygon(PLOT, [2, 2, 2, 2], onCheckFailed);
    expect(engine.runs).toBe(8);
    expect(onCheckFailed).toHaveBeenCalledTimes(1);
  });
});

describe('a run that misses allowed area (finding C3)', () => {
  it('is retried, and the next clean run is returned without a report', () => {
    inject('missingArea', 1);
    const onCheckFailed = vi.fn();
    const mp = setbackPolygon(PLOT, [2, 2, 2, 2], onCheckFailed);
    expect(engine.runs).toBe(2);
    expect(multiPolygonAreaM2(mp)).toBeCloseTo(CLEAN_M2, 1);
    expect(onCheckFailed).not.toHaveBeenCalled();
  });

  it('on every run: the largest run is returned (not the first two that agree), and reported', () => {
    inject('missingArea');
    const onCheckFailed = vi.fn();
    const mp = setbackPolygon(PLOT, [2, 2, 2, 2], onCheckFailed);
    // Runs 1-8 miss squares of side 2, 3, 1, 2, 3, 1, 2, 3 m; runs 1, 4 and 7 agree on 2,012 m², run 3 holds 2,015.
    expect(engine.runs).toBe(8);
    expect(multiPolygonAreaM2(mp)).toBeCloseTo(CLEAN_M2 - 1, 1);
    expect(onCheckFailed).toHaveBeenCalledTimes(1);
  });
});

describe('a run whose result covers a hole of the subject (finding W8)', () => {
  // 40 × 60 with a 10 × 10 hole (clockwise) in the middle.
  const hole: XY[] = [
    [15, 25],
    [15, 35],
    [25, 35],
    [25, 25],
  ];

  it('insetMultiPolygon: caught and retried; reported when every run has it', () => {
    // Inset by 1 m: 38 × 58, less the hole grown by 1 m with round corners (12 × 12 − (4 − π)).
    const expected = 38 * 58 - (144 - (4 - Math.PI));
    inject('dropSubjectHoles', 1);
    const onCheckFailed = vi.fn();
    expect(multiPolygonAreaM2(insetMultiPolygon([[rect(40, 60), hole]], 1, onCheckFailed))).toBeCloseTo(expected, 1);
    expect(engine.runs).toBe(2);
    expect(onCheckFailed).not.toHaveBeenCalled();
    inject('dropSubjectHoles');
    insetMultiPolygon([[rect(40, 60), hole]], 1, onCheckFailed);
    expect(onCheckFailed).toHaveBeenCalledTimes(1);
  });

  it('the cutByLines Clipper fallback: caught and retried; reported when every run has it', () => {
    const line = { p: [0, -5] as XY, n: [0, 1] as XY, near: 5 };
    inject('dropSubjectHoles', 1);
    const onCheckFailed = vi.fn();
    // Keeps y ≥ 25 (40 × 35) less the hole, which lies in that part.
    expect(multiPolygonAreaM2(cutByLines([[rect(40, 60), hole]], [line], 30, onCheckFailed))).toBeCloseTo(1300, 2);
    expect(engine.runs).toBe(2);
    expect(onCheckFailed).not.toHaveBeenCalled();
    inject('dropSubjectHoles');
    cutByLines([[rect(40, 60), hole]], [line], 30, onCheckFailed);
    expect(onCheckFailed).toHaveBeenCalledTimes(1);
  });
});

describe('compute', () => {
  const input = siteInput(rect(40, 60), [{ edge: 0, widthM: 12 }]);

  it('warns geometry-check-failed when every run of the engine fails its check', () => {
    inject('ignoreClip');
    const r = compute(input);
    expect(r.warnings.map((w) => w.code)).toContain('geometry-check-failed');
    expect(r.envelope.ordinary.geometryCheckFailed).toBe(true);
    expect(r.envelope.highRise.geometryCheckFailed).toBe(true);
  });

  it('does not warn when a retried run passes', () => {
    inject('missingArea', 1); // the first run: the ordinary base, 1.2 m on the 12 m road (ข้อ 41) and 2 m elsewhere
    const r = compute(input);
    expect(engine.runs).toBeGreaterThan(2);
    expect(r.warnings.map((w) => w.code)).not.toContain('geometry-check-failed');
    expect(r.envelope.ordinary.bands[0].areaM2).toBeCloseTo(36 * 56.8, 1);
  });
});
