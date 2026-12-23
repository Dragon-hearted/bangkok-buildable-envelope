import { describe, expect, it } from 'vitest';
import { compute } from '../core/compute';
import { rng, siteInput } from '../core/compute.fixtures';
import type { XY } from '../core/geo/projection';
import { multiPolygonAreaM2, ringSignedArea } from '../core/geo/setback';
import type { Band, MultiPolygonXY, SiteResult } from '../core/types';
import { DEMO_PLOTS } from '../state/demoPlots';
import { CONTOUR_M, EDGE_HEIGHT_M, EDGE_OUT_M, EDGE_WIDTH_M, envelopeEdges, MIN_RIM_BAND_M2, MIN_STEP_M } from './envelopeEdges';

const rect = (x0: number, y0: number, x1: number, y1: number): XY[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const band = (baseM: number, topM: number, polygon: MultiPolygonXY): Band => ({ baseM, topM, polygon, areaM2: multiPolygonAreaM2(polygon) });
/** The area of a square ring of side s grown by EDGE_OUT_M outside and EDGE_WIDTH_M inside. */
const squareRim = (s: number) => (s + 2 * EDGE_OUT_M) ** 2 - (s - 2 * EDGE_WIDTH_M) ** 2;
const points = (mp: MultiPolygonXY) => mp.flat(2);

describe('envelopeEdges', () => {
  it('a rim 0.6 m wide and 0.6 m tall, 0.1 m outside the walls: at the footprint and at the top of a single band', () => {
    expect([EDGE_WIDTH_M, EDGE_HEIGHT_M, EDGE_OUT_M]).toEqual([0.6, 0.6, 0.1]);
    const edges = envelopeEdges([band(0, 23, [[rect(0, 0, 10, 10)]])]);
    expect(edges.map((e) => [e.baseM, e.topM])).toEqual([
      [0, 0.6],
      [22.4, 23.1],
    ]);
    for (const e of edges) {
      expect(multiPolygonAreaM2(e.polygon)).toBeCloseTo(squareRim(10), 3);
      // One ring with its hole: outer counter-clockwise, hole clockwise, open.
      expect(e.polygon).toHaveLength(1);
      const [outer, hole] = e.polygon[0];
      expect(ringSignedArea(outer)).toBeGreaterThan(0);
      expect(ringSignedArea(hole)).toBeLessThan(0);
      expect(outer).toHaveLength(4);
      for (const [x, y] of outer) expect([x, y].map((v) => Math.min(Math.abs(v + 0.1), Math.abs(v - 10.1)))).toEqual([expect.closeTo(0, 3), expect.closeTo(0, 3)]);
    }
  });

  it('a step set back on every side gets a full rim; where the band above stands on the same wall there is none', () => {
    const edges = envelopeEdges([
      band(0, 10, [[rect(0, 0, 10, 10)]]),
      band(10, 20, [[rect(2, 2, 8, 8)]]),
      // Set back from the east only: its west, south and north walls go on up from the band below.
      band(20, 30, [[rect(2, 2, 6, 8)]]),
    ]);
    expect(edges.map((e) => [e.baseM, e.topM])).toEqual([
      [0, 0.6],
      [9.4, 10.1],
      [19.4, 20.1],
      [29.4, 30.1],
    ]);
    // The first step: the band above is 2 m in on every side, more than the rim's 0.6 m.
    expect(multiPolygonAreaM2(edges[1].polygon)).toBeCloseTo(squareRim(10), 3);
    // The second: only the east part, a U from x = 6.12 (the band above, grown 0.12 m) to x = 8.1.
    const second = edges[2].polygon;
    for (const [x] of points(second)) expect(x).toBeGreaterThan(6.11);
    expect(multiPolygonAreaM2(second)).toBeCloseTo((8.1 - 6.12) * 6.2 - (7.4 - 6.12) * 4.8, 3);
    // The roof: a full rim around the top band.
    expect(multiPolygonAreaM2(edges[3].polygon)).toBeCloseTo(4.2 * 6.2 - 2.8 * 4.8, 3);
  });

  it('no rim where a band goes on up unchanged on every side; empty bands are skipped; a short band gets a short rim', () => {
    const square = [[rect(0, 0, 10, 10)]];
    const edges = envelopeEdges([band(0, 0.4, square), band(0.4, 5, square), band(5, 6, []), band(6, 9, [])]);
    // The bottom band: footprint only (its top is not a step), 0.4 m tall like the band; the next: its roof.
    expect(edges.map((e) => [e.baseM, +e.topM.toFixed(6)])).toEqual([
      [0, 0.4],
      [4.4, 5.1],
    ]);
    expect(envelopeEdges([])).toEqual([]);
    expect(envelopeEdges([band(0, 3, [])])).toEqual([]);
  });

  it('a courtyard (a hole) gets its own rim; two pieces get one each', () => {
    const edges = envelopeEdges([band(0, 9, [[rect(0, 0, 20, 20), rect(8, 8, 12, 12).reverse()], [rect(30, 0, 40, 10)]])]);
    const roof = edges[1].polygon;
    expect(roof).toHaveLength(3); // outer rim with its hole, the courtyard's rim, the second piece's rim
    const outer = (20.2 ** 2 - 18.8 ** 2);
    const courtyard = 5.2 ** 2 - 3.8 ** 2;
    expect(multiPolygonAreaM2(roof)).toBeCloseTo(outer + courtyard + squareRim(10), 2);
  });

  it('is cheap: under 4 ms per envelope pair at the median on 30 random 20-corner corner plots (the drag budget is 16 ms)', () => {
    const next = rng(13_2026_12_23);
    // Envelopes only (designs passed through as none), so this test does not crowd compute.test.ts's own timing.
    const results = Array.from({ length: 30 }, () => {
      const size = 25 + next() * 45;
      const pts = Array.from({ length: 20 }, (_, i) => {
        const t = ((i + 0.2 + 0.6 * next()) / 20) * 2 * Math.PI;
        const r = size * (0.7 + 0.3 * next());
        return [r * Math.cos(t), r * Math.sin(t)] as XY;
      });
      const edge = Math.floor(next() * 20);
      return compute(
        siteInput(pts, [
          { edge, widthM: 21, name: 'Main Road' },
          { edge: (edge + 1) % 20, widthM: 10, name: 'Side Road' },
        ]),
        { designs: [] as unknown as SiteResult['designs'] },
      );
    });
    // One warm-up pass, then the timed one; the median, as compute.test.ts does, as other test files share the CPU.
    for (const r of results) envelopeEdges(r.envelope.highRise.bands);
    const times = results.map((r) => {
      const t0 = performance.now();
      const n = envelopeEdges(r.envelope.ordinary.bands).length + envelopeEdges(r.envelope.highRise.bands).length;
      expect(n).toBeGreaterThan(0);
      return performance.now() - t0;
    });
    times.sort((a, b) => a - b);
    const bands = results.map((r) => r.envelope.ordinary.bands.length + r.envelope.highRise.bands.length).sort((a, b) => a - b);
    const p95 = times[Math.floor(0.95 * times.length)];
    console.log(`envelopeEdges: bands p50 ${bands[15]} max ${bands.at(-1)}; ms p50 ${times[15].toFixed(2)} p95 ${p95.toFixed(2)} max ${times.at(-1)!.toFixed(2)}`);
    expect(times[15]).toBeLessThan(4);
  });
});

describe('envelopeEdges on a slope (the 2x plane)', () => {
  it('1 m terraces 0.5 m in on one side are a slope: no rim on each, a closed contour ring every 10 m, the roof', () => {
    // A 40 x 20 m band to 13 m, then terraces stepping 0.5 m in from the south side each metre up to 33 m.
    const bands = [band(0, 13, [[rect(0, 0, 40, 20)]])];
    for (let k = 0; k < 20; k++) bands.push(band(13 + k, 14 + k, [[rect(0, 0.5 * (k + 1), 40, 20)]]));
    const edges = envelopeEdges(bands);
    expect(edges.map((e) => +e.topM.toFixed(6))).toEqual([0.6, 20.1, 30.1, 33.1]);
    // Only the rings at 20 and 30 m are flagged as contours (hidden by default); the footprint and the roof are not.
    expect(edges.map((e) => e.contourM)).toEqual([0, 20, 30, 0]);
    // The contour at 20 m: the whole outline of the terrace 19-20 m (3.5 m in, 40 x 16.5 m), on every side, not only
    // the ledge on the south side (S13 C1), with its hole.
    const contour = edges[1].polygon;
    expect(contour).toHaveLength(1);
    expect(contour[0]).toHaveLength(2);
    const ys = points(contour).map(([, y]) => y);
    expect(Math.min(...ys)).toBeCloseTo(3.4, 3);
    expect(Math.max(...ys)).toBeCloseTo(20.1, 3);
    expect(multiPolygonAreaM2(contour)).toBeCloseTo(40.2 * 16.7 - 38.8 * 15.3, 2);
    expect(MIN_STEP_M).toBe(0.3);
    expect(CONTOUR_M).toBe(10);
  });

  it('no speck at the tip: a band under 16 m² gets no rim or ring, a 4 x 4 m roof keeps its rim', () => {
    expect(MIN_RIM_BAND_M2).toBe(16);
    const base = band(0, 19, [[rect(0, 0, 40, 20)]]);
    // Narrowing to 3 x 3 m at 20 m (a contour height), then to a 0.5 x 0.5 m tip.
    const tip = [base, band(19, 20, [[rect(0, 0, 3, 3)]]), band(20, 21, [[rect(0, 0, 0.5, 0.5)]])];
    expect(envelopeEdges(tip).map((e) => +e.topM.toFixed(6))).toEqual([0.6, 19.1]);
    expect(envelopeEdges([base, band(19, 21, [[rect(0, 0, 4, 4)]])]).map((e) => +e.topM.toFixed(6))).toEqual([0.6, 19.1, 21.1]);
    // On a small envelope the limit is a tenth of its ground band: a 3 x 3 m roof on 5 x 10 m is real, a 2 x 2 m tip is not.
    const small = band(0, 9, [[rect(0, 0, 5, 10)]]);
    expect(envelopeEdges([small, band(9, 23, [[rect(0, 0, 3, 3)]])]).map((e) => +e.topM.toFixed(6))).toEqual([0.6, 9.1, 23.1]);
    expect(envelopeEdges([small, band(9, 23, [[rect(0, 0, 2, 2)]])]).map((e) => +e.topM.toFixed(6))).toEqual([0.6, 9.1]);
  });

  it('the roofs of small real plots keep their rim: 7 x 15 m and 5 x 20 m condo plots on a 12 m road', () => {
    for (const [w, d] of [[7, 15], [5, 20]]) {
      const { bands } = compute(siteInput(rect(0, 0, w, d), [{ edge: 0, widthM: 12 }])).envelope.ordinary;
      const roof = bands.filter((b) => b.polygon.length).at(-1)!;
      expect(roof.areaM2, `${w} x ${d}: under the 16 m² limit`).toBeLessThan(MIN_RIM_BAND_M2 + 1);
      const top = envelopeEdges(bands).at(-1)!;
      expect(top.topM, `${w} x ${d}: a rim on the ${roof.areaM2.toFixed(1)} m² roof at ${roof.topM} m`).toBeCloseTo(roof.topM + EDGE_OUT_M, 6);
      expect(top.contourM).toBe(0);
    }
  });

  it('the high-rise tips of the Sukhumvit and corner demos stay clean: no rim or ring on a band under 16 m²', () => {
    const widths = { sukhumvit: [20.5], corner: [21, 6] };
    for (const id of ['sukhumvit', 'corner'] as const) {
      const demo = DEMO_PLOTS.find((d) => d.id === id)!;
      const roadEdges = demo.roadEdges.map((edgeIndex, i) => ({ edgeIndex, roadName: `Road ${i}`, widthM: widths[id][i], widthSource: 'user' as const }));
      const { bands } = compute({ ...siteInput([], []), plot: demo.plot, roadEdges, type: demo.type }).envelope.highRise;
      expect(bands.at(-1)!.areaM2, `${id} narrows to a tip`).toBeLessThan(1);
      const small = bands.filter((b) => b.areaM2 < 16).map((b) => b.topM);
      const rims = envelopeEdges(bands).map((e) => e.topM - EDGE_OUT_M);
      expect(rims.length).toBeGreaterThan(5);
      expect(rims.filter((t) => small.some((s) => Math.abs(s - t) < 1e-6)), id).toEqual([]);
    }
  });

  it('a real step (2 m in on every side) is a step whatever its height', () => {
    const stepped = [band(0, 7, [[rect(0, 0, 40, 20)]]), band(7, 9, [[rect(2, 2, 38, 18)]])];
    expect(envelopeEdges(stepped).map((e) => +e.topM.toFixed(6))).toEqual([0.6, 7.1, 9.1]);
    expect(envelopeEdges(stepped).map((e) => e.contourM)).toEqual([0, 0, 0]);
    // A step on a 10 m mark is still a step, not a contour.
    const at10 = [band(0, 10, [[rect(0, 0, 40, 20)]]), band(10, 15, [[rect(2, 2, 38, 18)]])];
    expect(envelopeEdges(at10).map((e) => e.contourM)).toEqual([0, 0, 0]);
  });
});
