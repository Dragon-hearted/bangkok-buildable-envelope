import { describe, expect, it } from 'vitest';
import {
  buildChecklist,
  type CheckContext,
  designClass,
  type DesignMetrics,
  openSpaceNeedM2,
  plateToSegmentM,
} from './checklist';
import { compute } from './compute';
import { rect, siteInput, type TestRoad } from './compute.fixtures';
import type { RuleId } from './rules/data';
import type { BuildingType, CheckId, CheckItem, DesignFloor, MultiPolygonXY } from './types';

/** A 40 × 60 m plot, its road on edge 0 (the bottom side). Plates are built by hand from the plot's own bounds. */
function plot(
  roads: TestRoad[] = [{ edge: 0, widthM: 12 }],
  type: BuildingType = 'condo',
  stationDistanceM: number | null = null,
) {
  const r = compute(siteInput(rect(40, 60), roads, { type, stationDistanceM }));
  const xs = r.site.ringXY.map((p) => p[0]);
  const ys = r.site.ringXY.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  /** The plate set back by the given distances from the bottom (road), right, top and left edges. */
  const plate = (bottom: number, right: number, top: number, left: number): MultiPolygonXY => [
    [
      [
        [x0 + left, y0 + bottom],
        [x1 - right, y0 + bottom],
        [x1 - right, y1 - top],
        [x0 + left, y1 - top],
      ],
    ],
  ];
  const ctx = (off: RuleId[] = []): CheckContext => ({
    site: r.site,
    type,
    plotAreaM2: r.plotAreaM2,
    stationDistanceM,
    off: new Set(off),
  });
  return { r, plate, ctx, area: (x1 - x0) * (y1 - y0) };
}

/** n floors of floorToFloor on one plate, with plot area for the open space. */
function metrics(
  plate: MultiPolygonXY,
  n: number,
  ftf: number,
  plotAreaM2: number,
  over: Partial<DesignMetrics> = {},
): DesignMetrics {
  const [[ring]] = plate;
  const a = Math.abs((ring[1][0] - ring[0][0]) * (ring[2][1] - ring[1][1]));
  const floors: DesignFloor[] = Array.from({ length: n }, (_, i) => ({
    index: i,
    baseM: i * ftf,
    topM: (i + 1) * ftf,
    polygon: plate,
    areaM2: a,
    beyondEnvelope: false,
  }));
  return {
    floors,
    gfaM2: n * a,
    heightM: n * ftf,
    footprintM2: a,
    openSpaceM2: plotAreaM2 - a,
    units: null,
    rooms: null,
    ...over,
  };
}

const get = (items: CheckItem[], id: CheckId) => items.find((c) => c.id === id)!;

describe('checklist items', () => {
  it('every item has its measured value, limit, status and clause', () => {
    for (const type of ['condo', 'hotel', 'office'] as const) {
      const p = plot(undefined, type);
      // 33 × 55 = 1,815 m², 5 floors: FAR 3.78, open 585 m² (32% of the floor, 6.4% of the GFA).
      const items = buildChecklist(metrics(p.plate(1.5, 3.5, 3.5, 3.5), 5, 2.8, p.area, { rooms: 40 }), p.ctx());
      const ids = items.map((c) => c.id);
      expect(ids).toEqual([
        'far',
        'osr',
        'planting',
        'open-space',
        'side-setback',
        'road-setback',
        'height-plane',
        'high-rise',
        'extra-large',
        'access',
        'high-rise-setback',
        'fire-ring',
        'far-cap',
        ...(type === 'hotel' ? ['hotel-rooms'] : type === 'office' ? ['office-area'] : []),
        'parking',
        'eia',
      ]);
      for (const c of items) {
        expect(['pass', 'fail', 'info']).toContain(c.status);
        expect(c.doc.trim(), c.id).not.toBe('');
        expect(c.clause.trim(), c.id).not.toBe('');
        expect(c.label.trim(), c.id).not.toBe('');
        expect(c.note.trim(), c.id).not.toBe('');
        if (c.status !== 'info') {
          expect(typeof c.measured, c.id).toBe('number');
          expect(typeof c.limit, c.id).toBe('number');
          expect(c.op, c.id).not.toBeNull();
        }
      }
      expect(items.filter((c) => c.status === 'fail').map((c) => c.id)).toEqual([]);
    }
  });

  it('measures setbacks from the plates to each plot edge', () => {
    const p = plot();
    const items = buildChecklist(metrics(p.plate(1.5, 3.5, 3.4, 3.6), 5, 2.8, p.area), p.ctx());
    expect(get(items, 'side-setback').measured).toBeCloseTo(3.4, 4);
    expect(get(items, 'side-setback').limit).toBe(3);
    // Numbered from 1, as on the map and in the road list: the side on the right is index 1, the one on top index 2.
    expect(get(items, 'side-setback').note).toContain('Closest side: edge 3,');
    expect(get(items, 'road-setback').note).toContain('Least margin: edge 1 (');
    expect(get(items, 'high-rise-setback').note).toContain('Closest plot edge: edge 1 (');
    expect(get(items, 'road-setback').measured).toBeCloseTo(1.5, 4);
    expect(get(items, 'road-setback').limit).toBe(1.2);
    expect(get(items, 'high-rise-setback').measured).toBeCloseTo(1.5, 4);
  });

  it('side setback: 3 m over 9 m, 2 m up to 9 m (Reg 55 ข้อ 50); fails at 2.9 m on a 14 m building', () => {
    const p = plot();
    const tall = buildChecklist(metrics(p.plate(1.5, 2.9, 3.5, 3.5), 5, 2.8, p.area), p.ctx());
    expect(get(tall, 'side-setback').status).toBe('fail');
    expect(get(tall, 'side-setback').measured).toBeCloseTo(2.9, 4);
    const low = buildChecklist(metrics(p.plate(1.5, 2.5, 3.5, 3.5), 3, 2.8, p.area), p.ctx());
    expect(get(low, 'side-setback').limit).toBe(2);
    expect(get(low, 'side-setback').status).toBe('pass');
  });

  it('road setback fails inside the ข้อ 41 distance; a plate across the boundary measures 0', () => {
    const p = plot();
    const inside = buildChecklist(metrics(p.plate(1.0, 3.5, 3.5, 3.5), 5, 2.8, p.area), p.ctx());
    expect(get(inside, 'road-setback').status).toBe('fail');
    const out = buildChecklist(metrics(p.plate(-1, 3.5, 3.5, 3.5), 5, 2.8, p.area), p.ctx());
    expect(get(out, 'road-setback').measured).toBe(0);
    expect(get(out, 'road-setback').status).toBe('fail');
  });

  it('2x plane: height over distance to the far road boundary (12 m road + the setback)', () => {
    const p = plot();
    // One 30 m floor 2 m from the road edge: 30 / (12 + 2) = 2.14 > 2. At 3 m: 30 / 15 = 2.
    const at2 = buildChecklist(metrics(p.plate(2, 3.5, 3.5, 3.5), 1, 30, p.area), p.ctx());
    expect(get(at2, 'height-plane').measured).toBe(30);
    expect(get(at2, 'height-plane').limit).toBeCloseTo(2 * 14, 3);
    expect(get(at2, 'height-plane').unit).toBe('m');
    expect(get(at2, 'height-plane').status).toBe('fail');
    const at3 = buildChecklist(metrics(p.plate(3, 3.5, 3.5, 3.5), 1, 30, p.area), p.ctx());
    expect(get(at3, 'height-plane').measured).toBe(30);
    expect(get(at3, 'height-plane').limit).toBeCloseTo(2 * 15, 3);
    expect(get(at3, 'height-plane').status).toBe('pass');
  });

  it('FAR ≤ 8 and OSR ≥ 4% (plan art. 17)', () => {
    const p = plot();
    const m = metrics(p.plate(1.5, 3.5, 3.5, 3.5), 5, 2.8, p.area);
    const far = buildChecklist({ ...m, gfaM2: 19300, openSpaceM2: 1000 }, p.ctx());
    expect(get(far, 'far').measured).toBeCloseTo(19300 / 2400, 3);
    expect(get(far, 'far').status).toBe('fail');
    const osr = buildChecklist({ ...m, gfaM2: 3000, footprintM2: 2300, openSpaceM2: 100 }, p.ctx());
    expect(get(osr, 'osr').measured).toBeCloseTo(100 / 30, 4);
    expect(get(osr, 'osr').status).toBe('fail');
    expect(get(osr, 'planting')).toMatchObject({ status: 'info', measured: null, limit: 50 });
    expect(get(osr, 'planting').note).toContain('Allocated, not measured');
  });

  it('23.00 m makes a high-rise: the Reg 33 items switch from info to checks', () => {
    const p = plot();
    const m = metrics(p.plate(1.5, 3.5, 3.5, 3.5), 5, 2.8, p.area);
    const under = buildChecklist({ ...m, heightM: 22.99 }, p.ctx());
    for (const id of ['access', 'high-rise-setback', 'fire-ring', 'far-cap'] as const) {
      expect(get(under, id).status).toBe('info');
    }
    expect(get(under, 'open-space').clause).toBe('ข้อ 33');
    const at = buildChecklist({ ...m, heightM: 23 }, p.ctx());
    expect(get(at, 'high-rise').op).toBe('≥');
    expect(get(at, 'access').status).toBe('pass');
    expect(get(at, 'high-rise-setback').status).toBe('fail');
    expect(get(at, 'fire-ring').status).toBe('fail');
    expect(get(at, 'fire-ring').note).toContain('Assumption: taken as met by the 6 m setback strip');
    expect(get(at, 'far-cap').status).toBe('pass');
    expect(get(at, 'open-space').clause).toMatch(/^ข้อ 6/);
    expect(get(at, 'side-setback').status).toBe('info');
  });

  it('extra-large under 23 m brings in Reg 33; over 30,000 m² access needs an 18 m road', () => {
    const p = plot();
    const m = metrics(p.plate(6, 6, 6, 6), 5, 2.8, p.area);
    const xl = buildChecklist({ ...m, gfaM2: 10000 }, p.ctx());
    expect(get(xl, 'extra-large').note).toContain('even under 23 m');
    expect(get(xl, 'access').status).toBe('pass');
    expect(get(xl, 'access').limit).toBe(10);
    expect(get(xl, 'high-rise-setback').status).toBe('pass');
    const big = buildChecklist({ ...m, gfaM2: 30001 }, p.ctx());
    expect(get(big, 'access').limit).toBe(18);
    expect(get(big, 'access').status).toBe('fail');
    expect(get(big, 'access').note).toContain('another ≥ 18 m road');
    expect(get(xl, 'access').note).toContain('another ≥ 10 m road');
    expect(designClass(10, 5000, 10000).extraLarge).toBe(true);
    expect(designClass(22.99, 9999, 9999).reg33).toBe(false);
  });

  it('hotel over 80 rooms and office over 10,000 m²: allowed only with a 12 m road or a station within 500 m', () => {
    const narrow = [{ edge: 0, widthM: 8 }];
    const hotel = (rooms: number, station: number | null) => {
      const p = plot(narrow, 'hotel', station);
      return get(buildChecklist(metrics(p.plate(2, 3.5, 3.5, 3.5), 3, 3.2, p.area, { rooms }), p.ctx()), 'hotel-rooms');
    };
    expect(hotel(80, null).status).toBe('pass');
    expect(hotel(81, null).status).toBe('fail');
    expect(hotel(81, 400).status).toBe('pass');
    expect(hotel(81, null).limit).toBe(80);
    const office = (widthM: number) => {
      const p = plot([{ edge: 0, widthM }], 'office');
      const m = metrics(p.plate(6, 6, 6, 6), 8, 3.8, p.area);
      return get(buildChecklist({ ...m, gfaM2: 10001 }, p.ctx()), 'office-area');
    };
    expect(office(10).status).toBe('fail');
    expect(office(12).status).toBe('pass');
  });

  it('never gives a relation that is false, unless the item fails or passes by an exception', () => {
    let relations = 0;
    for (const type of ['condo', 'hotel', 'office'] as const) {
      for (const widthM of [6, 8, 12, 20, 40]) {
        for (const [w, h] of [[20, 30], [40, 60], [80, 90]]) {
          const input = (floors?: number) =>
            siteInput(rect(w, h), [{ edge: 0, widthM }], { type, ...(floors ? { floorsOverride: { A: floors, B: floors } } : {}) });
          for (const d of [undefined, 1, 5, 20].flatMap((n) => compute(input(n)).designs)) {
            for (const c of d.checklist) {
              if (c.status === 'fail' || c.byException || c.op === null || c.measured === null || c.limit === null) continue;
              relations++;
              const over = c.op === '≥' ? c.limit - c.measured : c.measured - c.limit;
              expect(over, `${type}, ${widthM} m road, ${w} x ${h} m, ${d.id}: ${c.id} ${c.measured} ${c.op} ${c.limit}`).toBeLessThan(0.01);
            }
          }
        }
      }
    }
    expect(relations).toBeGreaterThan(1000);
  });

  it('a rule switched off in preview is still checked, and says so', () => {
    const p = plot();
    const items = buildChecklist(metrics(p.plate(1.5, 2.9, 3.5, 3.5), 5, 2.8, p.area), p.ctx(['reg55-side-setback']));
    expect(get(items, 'side-setback').status).toBe('fail');
    expect(get(items, 'side-setback').note).toContain('Switched off in preview');
  });

  it('a design with no floors: nothing to measure', () => {
    const p = plot();
    const items = buildChecklist(
      { floors: [], gfaM2: 0, heightM: 0, footprintM2: 0, openSpaceM2: p.area, units: null, rooms: null },
      p.ctx(),
    );
    for (const id of ['osr', 'side-setback', 'road-setback', 'height-plane', 'high-rise-setback'] as const)
      expect(get(items, id).status, id).toBe('info');
    expect(items.filter((c) => c.status === 'fail')).toEqual([]);
  });
});

describe('helpers', () => {
  it('open space need: the larger of OSR 4% of GFA and the national minimum', () => {
    expect(openSpaceNeedM2('condo', 2400, 1800, 9000, false)).toBeCloseTo(540, 6); // 30% of the largest floor
    expect(openSpaceNeedM2('condo', 2400, 1800, 9000, true)).toBeCloseTo(720, 6); // 30% of the plot
    expect(openSpaceNeedM2('office', 2400, 1800, 9000, true)).toBeCloseTo(360, 6); // 4% of 9,000 beats 10% of the plot
  });

  it('plate to segment distance', () => {
    const square: MultiPolygonXY = [
      [
        [
          [0, 0],
          [2, 0],
          [2, 2],
          [0, 2],
        ],
      ],
    ];
    expect(plateToSegmentM(square, [4, -5], [4, 5])).toBeCloseTo(2, 9);
    expect(plateToSegmentM(square, [1, -5], [1, 5])).toBe(0);
    expect(plateToSegmentM(square, [5, 6], [8, 6])).toBeCloseTo(5, 9); // nearest corner (2, 2) to (5, 6)
  });
});
