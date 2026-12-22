import { describe, expect, it } from 'vitest';
import { compute } from './compute';
import { allVertices, distToSegment, L_PLOT, rect, rng, siteInput, toTestFrame } from './compute.fixtures';
import { bandAt, roadSetback41M, sideSetbackM, sliceAt, toLonLatMultiPolygon } from './envelope';
import { localProjection, type XY } from './geo/projection';
import { ARC_TOLERANCE_M, multiPolygonAreaM2, pointInMultiPolygon } from './geo/setback';

const MM = 0.002;

describe('Reg 55 ข้อ 41 converted to a distance from the plot edge', () => {
  // Clause: road < 6 m: 3 m from the centreline (para 1). Buildings over 2 storeys or 8 m, commercial or public
  // (para 2): (1) road < 10 m: 6 m from the centreline; (2) 10-20 m: at least 1/10 of the width from the road
  // boundary; (3) over 20 m: at least 2 m from the road boundary. The plot edge is the near road boundary (AS1),
  // so X m from the centreline is X − W/2 from the plot edge.
  const fromCentre = (x: number, w: number) => x - w / 2;
  it.each([
    [5, Math.max(fromCentre(3, 5), fromCentre(6, 5))], // 3.5: para 2 (1) beats para 1
    [8, fromCentre(6, 8)], // 2
    [12, 12 / 10], // 1.2
    [25, 2], // 2
  ])('road %d m → %d m', (w, expected) => {
    expect(roadSetback41M(w)).toBeCloseTo(expected, 9);
  });

  it('is continuous at the 10 m and 20 m thresholds', () => {
    expect(roadSetback41M(9.999)).toBeCloseTo(1, 2);
    expect(roadSetback41M(10)).toBeCloseTo(1, 9);
    expect(roadSetback41M(20)).toBeCloseTo(2, 9);
    expect(roadSetback41M(20.5)).toBe(2);
  });
});

describe('Reg 55 ข้อ 50 side setback', () => {
  it('is 2 m up to 9 m and 3 m above', () => {
    expect(sideSetbackM(9)).toBe(2);
    expect(sideSetbackM(9.5)).toBe(3);
    expect(sideSetbackM(22.9)).toBe(3);
  });
});

describe('ordinary envelope', () => {
  // Road on edge 0, the 40 m edge from (0, 0) to (40, 0). Edges 1-3 are plain sides.
  const input = siteInput(rect(40, 60), [{ edge: 0, widthM: 12 }]);
  const result = compute(input);

  it('band at 5 m: 1.2 m from the road edge, 2 m from the sides, area (40 − 4) × (60 − 3.2)', () => {
    const band = bandAt(result.envelope.ordinary, 5)!;
    expect(band.baseM).toBeLessThan(5);
    expect(band.topM).toBeGreaterThanOrEqual(5);
    expect(band.areaM2).toBeCloseTo((40 - 2 * 2) * (60 - 1.2 - 2), 1);
    const pts = allVertices(toTestFrame(result, band.polygon));
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    expect(Math.min(...ys)).toBeCloseTo(1.2, 2);
    expect(Math.max(...ys)).toBeCloseTo(58, 2);
    expect(Math.min(...xs)).toBeCloseTo(2, 2);
    expect(Math.max(...xs)).toBeCloseTo(38, 2);
  });

  it('steps to 3 m sides above 9 m and stops at 23 m', () => {
    const env = result.envelope.ordinary;
    expect(bandAt(env, 9)!.areaM2).toBeCloseTo(36 * 56.8, 1);
    expect(bandAt(env, 10)!.areaM2).toBeCloseTo((40 - 6) * (60 - 1.2 - 3), 1);
    expect(env.maxHeightM).toBe(23);
    expect(env.bands).toHaveLength(2); // merged: (0, 9] and (9, 23]
    expect(env.reason).toContain('ข้อ 1');
  });

  it('a building over 9 m needs 3 m sides at every height (sliceAt with the building height)', () => {
    const slice = sliceAt(result.site, 'ordinary', 5, new Set(), 22);
    expect(multiPolygonAreaM2(slice)).toBeCloseTo(34 * 55.8, 1);
  });

  it('turns back into closed lon/lat rings', () => {
    const band = bandAt(result.envelope.ordinary, 5)!;
    const ll = toLonLatMultiPolygon(band.polygon, result.site.origin);
    const ring = ll[0][0];
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    const back = localProjection(result.site.origin).toXY(ring[0]);
    expect(back[0]).toBeCloseTo(band.polygon[0][0][0][0], 6);
  });

  it('concave L via compute: 2,000 sampled points obey the band setbacks of each edge', () => {
    // Road 12 m on the long bottom edge; band at 15 m: road 1.2 m, sides 3 m.
    const r = compute(siteInput(L_PLOT, [{ edge: 0, widthM: 12 }]));
    const band = bandAt(r.envelope.ordinary, 15)!;
    const d = r.site.edges.map((e) => (e.road ? 1.2 : 3));
    const ring = r.site.ringXY;
    const rand = rng(7);
    const xs = ring.map((p) => p[0]);
    const ys = ring.map((p) => p[1]);
    let sampled = 0;
    while (sampled < 2000) {
      const p: XY = [
        Math.min(...xs) + rand() * (Math.max(...xs) - Math.min(...xs)),
        Math.min(...ys) + rand() * (Math.max(...ys) - Math.min(...ys)),
      ];
      if (!pointInMultiPolygon(p, [[ring]])) continue;
      sampled++;
      const gaps = r.site.edges.map((e, i) => distToSegment(p, e.a, e.b) - d[i]);
      if (pointInMultiPolygon(p, band.polygon)) expect(Math.min(...gaps)).toBeGreaterThan(-MM);
      else expect(Math.min(...gaps)).toBeLessThan(ARC_TOLERANCE_M + MM);
    }
  });
});

describe('Reg 55 ข้อ 44: 2x plane', () => {
  it('ordinary, 6 m road: every band point is at least h/2 from the far road boundary; at 23 m the plane sets 5.5 m', () => {
    // Road on edge 0 along y = 0, so the far boundary is y = −6 (AS1). ข้อ 41: 6 − 6/2 = 3 m.
    const r = compute(siteInput(rect(40, 60), [{ edge: 0, widthM: 6 }]));
    for (const band of r.envelope.ordinary.bands) {
      for (const [, y] of allVertices(toTestFrame(r, band.polygon))) expect(y + 6).toBeGreaterThan(band.topM / 2 - MM);
    }
    const top = bandAt(r.envelope.ordinary, 23)!;
    const minY = Math.min(...allVertices(toTestFrame(r, top.polygon)).map((p) => p[1]));
    expect(minY).toBeCloseTo(23 / 2 - 6, 2);
    // Below 18 m the plane is inside the 3 m road setback: h/2 − 6 ≤ 3.
    const low = bandAt(r.envelope.ordinary, 18)!;
    expect(Math.min(...allVertices(toTestFrame(r, low.polygon)).map((p) => p[1]))).toBeCloseTo(3, 2);
  });

  it('high-rise, 12 m road: every band point is at least h/2 from the far boundary, and it closes at 131 m', () => {
    // Deepest point is 6 m from the back edge: y = 54. h/2 − 12 < 54 gives h < 132, so the last 1 m band tops at 131 m.
    const r = compute(siteInput(rect(40, 60), [{ edge: 0, widthM: 12 }]));
    const env = r.envelope.highRise;
    expect(env.bands.length).toBeGreaterThan(50);
    for (const band of env.bands) {
      for (const [, y] of allVertices(toTestFrame(r, band.polygon))) expect(y + 12).toBeGreaterThan(band.topM / 2 - MM);
    }
    expect(env.maxHeightM).toBe(131);
    expect(env.capped).toBe(false);
    expect(env.reason).toContain('ข้อ 44');
    const at60 = bandAt(env, 60)!;
    expect(Math.min(...allVertices(toTestFrame(r, at60.polygon)).map((p) => p[1]))).toBeCloseTo(60 / 2 - 12, 2);
  });
});

describe('Reg 55 ข้อ 44: the far boundary is a line', () => {
  // Trapezoid wider than its frontage: 20 m on a 20 m road (edge 0, y = 0), 60 m wide at the back (y = 60).
  // ข้อ 44 measures perpendicular to the far boundary line y = −20, also beside the frontage (x < 20 or x > 40).
  const T: XY[] = [
    [20, 0],
    [40, 0],
    [60, 60],
    [0, 60],
  ];
  /** Keeps the part of a convex polygon where n·p ≥ c (Sutherland-Hodgman), written here for an independent check. */
  const clip = (poly: XY[], n: XY, c: number): XY[] => {
    const f = (p: XY) => n[0] * p[0] + n[1] * p[1] - c;
    const out: XY[] = [];
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length];
      if (f(p) >= 0) out.push(p);
      if (f(p) >= 0 !== f(q) >= 0) {
        const t = f(p) / (f(p) - f(q));
        out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
      }
    });
    return out;
  };
  const shoelace = (ring: XY[]) =>
    Math.abs(
      ring.reduce((s, p, i) => s + p[0] * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * p[1], 0),
    ) / 2;
  // Reg 33 ข้อ 4: 6 m inside every edge (convex plot, so the inset is the intersection of the edge half-planes).
  const inset = T.reduce((poly, a, i) => {
    const b = T[(i + 1) % T.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n: XY = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len]; // inward: T is CCW
    return clip(poly, n, n[0] * a[0] + n[1] * a[1] + 6);
  }, T);

  it('high-rise: every band matches the 6 m inset cut at y = h/2 − 20, and the envelope closes at 147 m', () => {
    const r = compute(siteInput(T, [{ edge: 0, widthM: 20 }]));
    const env = r.envelope.highRise;
    expect(r.access.ok).toBe(true);
    for (const band of env.bands) {
      const verts = allVertices(toTestFrame(r, band.polygon));
      for (const [, y] of verts) expect(y + 20).toBeGreaterThan(band.topM / 2 - MM);
      const expected = shoelace(clip(inset, [0, 1], band.topM / 2 - 20));
      expect(Math.abs(band.areaM2 - expected)).toBeLessThan(0.05);
    }
    // At 109 m the cut line y = 34.5 runs beside the frontage: the band spans well past x 20..40 there.
    const at109 = allVertices(toTestFrame(r, bandAt(env, 109)!.polygon));
    expect(Math.min(...at109.map((p) => p[0]))).toBeLessThan(10);
    expect(Math.min(...at109.map((p) => p[1]))).toBeCloseTo(109 / 2 - 20, 3);
    // Deepest point y = 54 (6 m from the back edge): 54 + 20 ≥ h/2 holds up to h = 148, so the last band tops at 147 m.
    expect(env.maxHeightM).toBe(147);
  });
});

describe('Reg 33 ข้อ 2: high-rise access', () => {
  it('passes on a 12 m road with 40 m of frontage, with 6 m setbacks all round', () => {
    const r = compute(siteInput(rect(40, 60), [{ edge: 0, widthM: 12 }]));
    expect(r.access.ok).toBe(true);
    expect(bandAt(r.envelope.highRise, 5)!.areaM2).toBeCloseTo(28 * 48, 1);
  });

  it('road 8 m: the high-rise envelope is empty and the reason cites ข้อ 2 and 8 m', () => {
    const r = compute(siteInput(rect(40, 60), [{ edge: 0, widthM: 8, name: 'Soi 8' }]));
    expect(r.envelope.highRise.bands).toHaveLength(0);
    expect(r.envelope.highRise.reason).toContain('Reg 33 ข้อ 2');
    expect(r.envelope.highRise.reason).toContain('8 m wide');
    expect(r.access.ok).toBe(false);
  });

  it('frontage 10 m: the high-rise envelope is empty and the reason cites ข้อ 2 and the frontage', () => {
    const r = compute(siteInput(rect(10, 60), [{ edge: 0, widthM: 12 }]));
    expect(r.envelope.highRise.bands).toHaveLength(0);
    expect(r.envelope.highRise.reason).toContain('Reg 33 ข้อ 2');
    expect(r.envelope.highRise.reason).toContain('10 m of frontage');
  });

  it('no road edge: empty, with the reason', () => {
    const r = compute(siteInput(rect(40, 60), []));
    expect(r.envelope.highRise.bands).toHaveLength(0);
    expect(r.envelope.highRise.reason).toContain('ข้อ 2');
  });
});

describe('Reg 55 ข้อ 46: corner plot', () => {
  // Wide road on edge 0 (bottom, 40 m), 8 m soi on edge 3 (the left edge, from (0, h) to (0, 0)).
  const roads = [
    { edge: 0, widthM: 30, name: 'Sukhumvit' },
    { edge: 3, widthM: 8, name: 'Soi 8' },
  ];

  it('frontage on the soi ≤ 60 m: the plane is measured to the wider road only', () => {
    const r = compute(siteInput(rect(40, 60), roads));
    const soi = r.site.roadGroups.find((g) => g.name === 'Soi 8')!;
    expect(soi.ownPlane).toBe(false);
    // At 23 m the soi side keeps only its ข้อ 41 setback, 6 − 8/2 = 2 m (its own plane would need 23/2 − 8 = 3.5 m).
    const top = bandAt(r.envelope.ordinary, 23)!;
    expect(Math.min(...allVertices(toTestFrame(r, top.polygon)).map((p) => p[0]))).toBeCloseTo(2, 2);
    expect(r.rules.find((x) => x.id === 'reg55-two-roads')!.applies).toBe('yes');
  });

  it('frontage on the soi over 60 m: each road keeps its own plane, with a warning', () => {
    const r = compute(siteInput(rect(40, 70), roads));
    const top = bandAt(r.envelope.ordinary, 23)!;
    expect(Math.min(...allVertices(toTestFrame(r, top.polygon)).map((p) => p[0]))).toBeCloseTo(3.5, 2);
    expect(r.warnings.map((w) => w.code)).toContain('corner-over-60m');
  });
});

describe('disabled rules (preview)', () => {
  const base = siteInput(rect(40, 60), [{ edge: 0, widthM: 12 }]);
  const on = compute(base);
  const area = (r: ReturnType<typeof compute>, kind: 'ordinary' | 'highRise', z: number) =>
    bandAt(r.envelope[kind], z)!.areaM2;

  it('side setback off: sides go to 0', () => {
    const r = compute({ ...base, disabledRules: ['reg55-side-setback'] });
    expect(area(r, 'ordinary', 5)).toBeCloseTo(40 * 58.8, 1);
    expect(r.rules.find((x) => x.id === 'reg55-side-setback')!.disabled).toBe(true);
    expect(area(on, 'ordinary', 5)).toBeCloseTo(36 * 56.8, 1);
  });

  it('road setback off: the road edge goes to 0', () => {
    const r = compute({ ...base, disabledRules: ['reg55-road-setback'] });
    expect(area(r, 'ordinary', 5)).toBeCloseTo(36 * 58, 1);
  });

  it('2x plane off: the high-rise envelope runs to the cap', () => {
    const r = compute({ ...base, disabledRules: ['reg55-height-plane'] });
    expect(r.envelope.highRise.capped).toBe(true);
    expect(r.envelope.highRise.bands).toHaveLength(1);
    expect(r.warnings.map((w) => w.code)).toContain('high-rise-capped');
  });

  it('high-rise setback off: the road edge keeps ข้อ 41, the sides go to 0', () => {
    const r = compute({ ...base, disabledRules: ['reg33-setback'] });
    expect(area(r, 'highRise', 5)).toBeCloseTo(40 * 58.8, 1);
  });

  it('high-rise access off: an 8 m road still gets a high-rise envelope', () => {
    const narrow = siteInput(rect(40, 60), [{ edge: 0, widthM: 8 }]);
    expect(compute(narrow).envelope.highRise.bands).toHaveLength(0);
    const r = compute({ ...narrow, disabledRules: ['reg33-access'] });
    expect(r.envelope.highRise.bands.length).toBeGreaterThan(0);
    const rule = r.rules.find((x) => x.id === 'reg33-access')!;
    expect(rule.disabled).toBe(true);
    expect(rule.reason).toMatch(/^Switched off in preview/);
  });
});
