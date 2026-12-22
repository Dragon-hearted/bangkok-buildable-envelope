import { describe, expect, it, vi } from 'vitest';
import { distToSegment, L_PLOT, rect, rng } from '../compute.fixtures';
import type { XY } from './projection';
import {
  ARC_TOLERANCE_M,
  CHECK_SLACK_M,
  cutByLines,
  difference,
  discRing,
  insetMultiPolygon,
  lineGapM,
  multiPolygonAreaM2,
  outsideM,
  pointInMultiPolygon,
  SCALE,
  setbackPolygon,
} from './setback';

/** Rounding to Clipper's grid (0.1 mm), twice for slack. */
const GRID_M = 2 / SCALE;

function pointInRing([px, py]: XY, ring: XY[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

describe('setbackPolygon', () => {
  it('rectangle 40 × 60 with 1.2 m on one 40 m edge and 2 m elsewhere: area (40 − 4) × (60 − 3.2)', () => {
    const mp = setbackPolygon(rect(40, 60), [1.2, 2, 2, 2]);
    expect(mp).toHaveLength(1);
    expect(multiPolygonAreaM2(mp)).toBeCloseTo(36 * 56.8, 1);
  });

  it('L plot with 2 m everywhere: area by hand', () => {
    // Foot: x 2..48, y 2..18. Arm: x 2..18, y 18..48. At the reflex corner (20, 20) the edges end, so the square
    // x 18..20, y 18..20 is kept except the quarter disc of radius 2 around the corner: 2² − π·2²/4.
    const mp = setbackPolygon(L_PLOT, [2, 2, 2, 2, 2, 2]);
    expect(multiPolygonAreaM2(mp)).toBeCloseTo(46 * 16 + 16 * 30 + (4 - Math.PI), 1);
  });

  it('concave L: 2,000 sampled points obey the per-edge distances both ways', () => {
    const d = [1.2, 3, 2, 5, 3, 4];
    const mp = setbackPolygon(L_PLOT, d);
    const edges = L_PLOT.map((a, i) => [a, L_PLOT[(i + 1) % L_PLOT.length]] as const);
    const rand = rng(42);
    let inside = 0;
    let outside = 0;
    let sampled = 0;
    while (sampled < 2000) {
      const p: XY = [rand() * 50, rand() * 50];
      if (!pointInRing(p, L_PLOT)) continue;
      sampled++;
      const gaps = edges.map(([a, b], i) => distToSegment(p, a, b) - d[i]);
      if (pointInMultiPolygon(p, mp)) {
        inside++;
        // Kept: at least d_i from every edge i (circumscribed arcs, so only grid rounding is allowed).
        expect(Math.min(...gaps)).toBeGreaterThan(-GRID_M);
      } else {
        outside++;
        // Removed: closer than d_i to some edge i, up to the arc tolerance.
        expect(Math.min(...gaps)).toBeLessThan(ARC_TOLERANCE_M + GRID_M);
      }
    }
    expect(inside).toBeGreaterThan(500);
    expect(outside).toBeGreaterThan(300);
  });

  it('splits a concave plot into pieces when the setbacks cut it apart', () => {
    // A U shape whose 6 m bottom bar disappears under 4 m setbacks, leaving two arms.
    const u: XY[] = [
      [0, 0],
      [40, 0],
      [40, 40],
      [30, 40],
      [30, 6],
      [10, 6],
      [10, 40],
      [0, 40],
    ];
    const mp = setbackPolygon(
      u,
      u.map(() => 3.5),
    );
    // Each arm keeps x 3.5..6.5 by y 3.5..36.5 (99 m²) plus a sliver under the reflex corner, outside the 3.5 m disc.
    expect(mp).toHaveLength(2);
    for (const piece of mp) {
      const area = multiPolygonAreaM2([piece]);
      expect(area).toBeGreaterThan(99);
      expect(area).toBeLessThan(102);
    }
  });
});

describe('setbackPolygon on random plots that tripped it before', () => {
  // From a 3,000-plot random sweep (star-shaped plots, 5-20 vertices, setbacks 0-6 m), checked by sampling.
  const cases = [
    {
      // Random plot 1342: a convex vertex needs its disc: short edges bring the ring back within 6 m of it.
      ring: [
        [115.044078, -43.091441],
        [128.785769, -19.426878],
        [120.858065, -14.478185],
        [108.783676, -32.335614],
        [107.093392, -16.713085],
        [73.298141, -27.662657],
        [66.517773, -24.014222],
        [64.791768, -28.27105],
        [78.920717, -37.540022],
        [68.637652, -36.606131],
        [56.325901, -48.638935],
        [83.093812, -51.04981],
        [80.621266, -52.938134],
        [80.053538, -55.17502],
        [110.990074, -65.864127],
        [117.462183, -72.73608],
        [123.937381, -50.615667],
      ] as XY[],
      d: [6, 3, 0, 1.2, 1.2, 2, 3, 6, 3, 0, 0, 6, 6, 2, 0, 1.2, 0],
    },
    {
      // Random plot 1603: clipper2-js 1.2.4 got it wrong (+16 m²) on the unshifted grid.
      ring: [
        [131.148067, -40.622463],
        [116.836046, -33.901894],
        [106.904719, -32.731958],
        [103.693961, -17.249999],
        [98.728298, -16.665031],
        [89.381939, -10.529431],
        [92.592698, -26.011389],
        [66.009476, -37.983537],
        [65.424508, -42.9492],
        [68.635266, -58.431159],
        [72.430992, -68.947454],
        [71.846024, -73.913117],
        [82.362319, -70.11739],
        [87.91295, -65.736695],
        [92.878614, -66.321664],
        [101.055035, -82.388591],
        [113.326235, -63.695874],
        [118.291899, -64.280842],
        [128.223225, -65.450779],
        [128.808194, -60.485116],
      ] as XY[],
      d: [0, 2, 2, 0, 2, 2, 6, 2, 2, 1.2, 6, 3, 3, 3, 0, 1.2, 1.2, 6, 3, 6],
    },
    {
      // Random plot 2551: clipper2-js 1.2.4 got it wrong (+47 m²) on the unshifted grid.
      ring: [
        [123.574228, -48.779197],
        [128.825236, -20.10121],
        [111.860739, -31.8147],
        [104.352685, -25.209465],
        [99.69584, -7.793559],
        [86.936779, -29.86631],
        [79.428725, -23.261075],
        [87.388188, -36.922955],
        [84.085571, -40.676982],
        [67.121074, -52.390471],
        [77.931745, -55.24168],
        [71.32651, -62.749733],
        [90.548053, -86.319465],
        [103.758523, -71.303358],
        [107.061141, -67.549331],
      ] as XY[],
      d: [1.2, 6, 1.2, 0, 6, 2, 2, 1.2, 6, 1.2, 0, 3, 6, 2, 3],
    },
  ];
  it.each(cases.map((c, i) => [i, c] as const))(
    'case %i: 3,000 sampled points obey each edge distance both ways',
    (_, { ring, d }) => {
      const mp = setbackPolygon(ring, d);
      const rand = rng(5);
      const xs = ring.map((p) => p[0]);
      const ys = ring.map((p) => p[1]);
      let worstKept = Infinity;
      let worstRemoved = -Infinity;
      for (let sampled = 0; sampled < 3000;) {
        const p: XY = [
          Math.min(...xs) + rand() * (Math.max(...xs) - Math.min(...xs)),
          Math.min(...ys) + rand() * (Math.max(...ys) - Math.min(...ys)),
        ];
        if (!pointInRing(p, ring)) continue;
        sampled++;
        const gap = Math.min(...ring.map((a, i) => distToSegment(p, a, ring[(i + 1) % ring.length]) - d[i]));
        if (pointInMultiPolygon(p, mp)) worstKept = Math.min(worstKept, gap);
        else worstRemoved = Math.max(worstRemoved, gap);
      }
      expect(worstKept).toBeGreaterThan(-GRID_M);
      expect(worstRemoved).toBeLessThan(ARC_TOLERANCE_M + GRID_M);
    },
  );
});

describe('discRing', () => {
  it('contains the true disc and overshoots it by at most the arc tolerance', () => {
    const c: XY = [3, -4];
    for (const r of [7.3, 1.2, 0.02, 0.001]) {
      const ring = discRing(c, r);
      expect(ring.length).toBeGreaterThanOrEqual(3);
      for (let i = 0; i < ring.length; i++) {
        const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
        expect(Math.hypot(a[0] - c[0], a[1] - c[1])).toBeLessThanOrEqual(r + ARC_TOLERANCE_M + 1e-9);
        // Each side touches the circle at its midpoint (circumscribed), so no side cuts into the disc.
        expect(distToSegment(c, a, b)).toBeGreaterThan(r - 1e-9);
      }
    }
  });
});

describe('difference', () => {
  it('subtracts the union of overlapping clip rings', () => {
    const square = (x: number, y: number, s: number): XY[] => [
      [x, y],
      [x + s, y],
      [x + s, y + s],
      [x, y + s],
    ];
    // 10 × 10 minus two 4 × 4 squares, x −1..3 and x 1..5 at y 3..7: inside the square they cover x 0..5.
    const mp = difference([square(0, 0, 10)], [square(-1, 3, 4), square(1, 3, 4)]);
    expect(multiPolygonAreaM2(mp)).toBeCloseTo(100 - 5 * 4, 3);
  });
});

describe('difference: checked runs', () => {
  const square: XY[] = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];

  it('returns the first run that passes, and retries on a shifted grid only when a run fails', () => {
    let calls = 0;
    const once = vi.fn(() => 0);
    expect(multiPolygonAreaM2(difference([square], [], { excess: once }))).toBeCloseTo(100, 6);
    expect(once).toHaveBeenCalledTimes(1);
    const failFirst = () => (++calls === 1 ? 1 : 0);
    expect(multiPolygonAreaM2(difference([square], [], { excess: failFirst }))).toBeCloseTo(100, 6);
    expect(calls).toBe(2); // the first run is rejected, the second passes
  });

  it('reports when no run passes, and returns the run that breaks the check least', () => {
    const onCheckFailed = vi.fn();
    const mp = difference([square], [], { excess: () => 1 }, onCheckFailed);
    expect(onCheckFailed).toHaveBeenCalledTimes(1);
    expect(multiPolygonAreaM2(mp)).toBeCloseTo(100, 6);
  });

  it('retries a run whose boundary strays from every constraint, then reports it if no run is tight', () => {
    let calls = 0;
    const looseFirst = () => (++calls === 1 ? 0.5 : 0);
    const onCheckFailed = vi.fn();
    difference([square], [], { gap: looseFirst }, onCheckFailed);
    expect(calls).toBe(2);
    expect(onCheckFailed).not.toHaveBeenCalled();
    difference([square], [], { gap: () => 0.5 }, onCheckFailed);
    expect(onCheckFailed).toHaveBeenCalledTimes(1);
  });

  it('accepts clean runs without a report', () => {
    const onCheckFailed = vi.fn();
    difference([square], [], undefined, onCheckFailed);
    expect(onCheckFailed).not.toHaveBeenCalled();
  });
});

describe('outsideM: a result must lie inside the subject (finding W8)', () => {
  // 40 × 30 plot with a 10 × 4 m notch in its top edge, and the plain rectangle with a 10 × 10 m hole (clockwise).
  const notched: XY[] = [
    [0, 0],
    [40, 0],
    [40, 30],
    [25, 30],
    [25, 26],
    [15, 26],
    [15, 30],
    [0, 30],
  ];
  const hole: XY[] = [
    [15, 10],
    [15, 20],
    [25, 20],
    [25, 10],
  ];

  it('accepts the subject itself and a shape inside it', () => {
    expect(outsideM([notched], [[notched]])).toBeLessThanOrEqual(CHECK_SLACK_M);
    expect(outsideM([rect(40, 30), hole], [[rect(40, 30), hole]])).toBeLessThanOrEqual(CHECK_SLACK_M);
    expect(outsideM([L_PLOT], [[rect(10, 10)]])).toBeLessThanOrEqual(CHECK_SLACK_M);
  });

  it('rejects a filled-in notch: every vertex is on the plot, but the notch is outside it', () => {
    expect(outsideM([notched], [[rect(40, 30)]])).toBeGreaterThan(1);
  });

  it('rejects a dropped hole, and a hole returned as an outer ring', () => {
    expect(outsideM([rect(40, 30), hole], [[rect(40, 30)]])).toBeGreaterThan(1);
    expect(outsideM([rect(40, 30), hole], [[rect(40, 30)], [[...hole].reverse()]])).toBeGreaterThan(CHECK_SLACK_M);
  });

  it("rejects an edge that cuts across the L's inner corner", () => {
    // (30, 15) and (15, 30) are inside the L, but the edge between them passes 3.5 m outside its corner (20, 20).
    const shortcut: XY[] = [
      [2, 2],
      [48, 2],
      [48, 15],
      [30, 15],
      [15, 30],
      [15, 48],
      [2, 48],
    ];
    expect(outsideM([L_PLOT], [[shortcut]])).toBeGreaterThan(1);
  });
});

describe('cutByLines', () => {
  // Line y = −5 with the plot above it (n = +y), near = 5: the plot edge's own line is y = 0.
  const line = { p: [0, -5] as XY, n: [0, 1] as XY, near: 5 };

  it('removes the points of the plot within r of the line, along the whole line', () => {
    const mp = cutByLines([[rect(40, 60)]], [line], 12);
    expect(multiPolygonAreaM2(mp)).toBeCloseTo(40 * (60 - 7), 6);
    expect(lineGapM([[rect(40, 60)]], [line])).toBeCloseTo(5, 9);
  });

  it('cuts a concave ring into separate pieces', () => {
    // U opening downwards: two legs reach y = 0, joined by a bar at y 20..30.
    const u: XY[] = [
      [0, 30],
      [0, 0],
      [10, 0],
      [10, 20],
      [30, 20],
      [30, 0],
      [40, 0],
      [40, 30],
    ];
    const mp = cutByLines([[u]], [line], 15); // keeps y ≥ 10: the legs from 10 to 20 and the bar
    expect(multiPolygonAreaM2(mp)).toBeCloseTo(2 * 10 * 10 + 40 * 10, 6);
    const cut = cutByLines([[u]], [line], 30); // keeps y ≥ 25: the top of the bar only
    expect(cut).toHaveLength(1);
    expect(multiPolygonAreaM2(cut)).toBeCloseTo(40 * 5, 6);
    // A road above the bar (far line y = 35, edge line y = 30): r = 20 keeps y ≤ 15, the two legs apart.
    const legs = cutByLines([[u]], [{ p: [0, 35], n: [0, -1], near: 5 }], 20);
    expect(legs).toHaveLength(2);
    for (const leg of legs) expect(multiPolygonAreaM2([leg])).toBeCloseTo(10 * 15, 6);
  });

  it('falls back to Clipper for a polygon with a hole', () => {
    const hole: XY[] = [
      [15, 25],
      [15, 35],
      [25, 35],
      [25, 25],
    ];
    // Keeps y ≥ 25 (40 × 35) minus the 10 × 10 hole, which lies in that part.
    expect(multiPolygonAreaM2(cutByLines([[rect(40, 60), hole]], [line], 30))).toBeCloseTo(40 * 35 - 100, 2);
  });

  it('does not measure points beside the edge (s < near)', () => {
    // Points with y < 0 are past the edge's own line: they are not measured to this road.
    const mp = cutByLines([[rect(40, 60).map(([x, y]): XY => [x, y - 20])]], [line], 12);
    // Kept: y < 0 (20 m) and y ≥ 7 (33 m).
    expect(multiPolygonAreaM2(mp)).toBeCloseTo(40 * 20 + 40 * 33, 6);
  });
});

describe('insetMultiPolygon', () => {
  it('shrinks a 40 × 60 rectangle by 1 m to 38 × 58', () => {
    expect(multiPolygonAreaM2(insetMultiPolygon([[rect(40, 60)]], 1))).toBeCloseTo(38 * 58, 1);
  });
});
