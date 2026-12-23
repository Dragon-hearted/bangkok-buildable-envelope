import { describe, expect, it } from 'vitest';
import { compute } from './compute';
import { L_PLOT, rect, siteInput, type TestRoad } from './compute.fixtures';
import type { XY } from './geo/projection';
import type { BuildingType, CheckId, Design, SiteInput } from './types';

const TYPES: BuildingType[] = ['condo', 'hotel', 'office'];

const designs = (pts: XY[], roads: TestRoad[], extra: Partial<SiteInput> = {}) =>
  compute(siteInput(pts, roads, extra)).designs;
const check = (d: Design, id: CheckId) => d.checklist.find((c) => c.id === id)!;
const fails = (d: Design) => d.checklist.filter((c) => c.status === 'fail').map((c) => c.id);
const REG33_ITEMS: CheckId[] = ['access', 'high-rise-setback', 'fire-ring', 'far-cap'];

/** The 20-vertex plot of the performance test: 45 × 55 m with 1 m jogs, a 12 m road on the five bottom edges. */
function jogged(): { pts: XY[]; roads: TestRoad[] } {
  const pts: XY[] = [];
  const jog = [0, 0.6, -0.4, 0.8, -0.7];
  for (let k = 0; k < 5; k++) pts.push([k * 9, jog[k]]);
  for (let k = 0; k < 5; k++) pts.push([45 + jog[k], k * 11]);
  for (let k = 0; k < 5; k++) pts.push([45 - k * 9, 55 + jog[k]]);
  for (let k = 0; k < 5; k++) pts.push([jog[k], 55 - k * 11]);
  return { pts, roads: [0, 1, 2, 3, 4].map((edge) => ({ edge, widthM: 12 })) };
}

describe('floor table', () => {
  const cases: [string, XY[], TestRoad[]][] = [
    ['40 × 60, 12 m road', rect(40, 60), [{ edge: 0, widthM: 12 }]],
    ['40 × 60, 8 m road', rect(40, 60), [{ edge: 0, widthM: 8 }]],
    ['L plot, 12 m road', L_PLOT, [{ edge: 0, widthM: 12 }]],
    ['20-vertex plot', jogged().pts, jogged().roads],
  ];
  it.each(cases)('%s: floors sum to the GFA within 0.5 m², FAR = GFA / plot', (_, pts, roads) => {
    for (const type of TYPES) {
      const r = compute(siteInput(pts, roads, { type }));
      for (const d of r.designs) {
        expect(d.floors.length, `${type} ${d.id}`).toBeGreaterThan(0);
        expect(d.floors.length).toBe(d.floorCount);
        const sum = d.floors.reduce((s, f) => s + f.areaM2, 0);
        expect(Math.abs(sum - d.gfaM2)).toBeLessThan(0.5);
        expect(d.far).toBeCloseTo(d.gfaM2 / r.plotAreaM2, 9);
        d.floors.forEach((f, i) => {
          expect(f.index).toBe(i);
          expect(f.baseM).toBeCloseTo(i * d.floorToFloorM, 6);
          expect(f.topM).toBeCloseTo((i + 1) * d.floorToFloorM, 6);
        });
        expect(d.heightM).toBeCloseTo(d.floorCount * d.floorToFloorM, 6);
        expect(d.footprintM2).toBe(d.floors[0].areaM2);
        expect(d.openSpaceM2).toBeCloseTo(r.plotAreaM2 - d.footprintM2, 6);
      }
    }
  });
});

describe('design A (low-rise)', () => {
  it('40 × 60, 12 m road, condo: 5 floors, stopped before extra-large, footprint inset to meet Reg 55 ข้อ 33', () => {
    // Plate: road edge 1.2 m (ข้อ 41: 12/10), sides 3 m (ข้อ 50, over 9 m): 34 × 55.8 = 1,897.2 m².
    // 6 floors would be 11,383 m² ≥ 10,000 m² (extra-large), so 5 floors = 14.0 m.
    // Reg 55 ข้อ 33: 2,400 − F ≥ 0.30 F → F ≤ 1,846.15 m² (the OSR needs only 4% × 5F = 0.2F).
    // Uniform inset d: (34 − 2d)(55.8 − 2d) = 1,846.15 → d = 0.285 m.
    const [a] = designs(rect(40, 60), [{ edge: 0, widthM: 12 }]);
    expect(a.floorCount).toBe(5);
    expect(a.defaultFloorCount).toBe(5);
    expect(a.overridden).toBe(false);
    expect(a.heightM).toBe(14);
    expect(a.highRise).toBe(false);
    expect(a.extraLarge).toBe(false);
    expect(a.reason).toContain('extra-large');
    expect(a.insetM).toBeGreaterThan(0.285);
    expect(a.insetM).toBeLessThan(0.295);
    expect(a.footprintM2).toBeLessThanOrEqual(1846.16);
    expect(a.footprintM2).toBeGreaterThan(1843);
    for (const f of a.floors) expect(f.areaM2).toBeCloseTo(a.footprintM2, 6);
    expect(a.units).toBe(Math.floor((a.gfaM2 * 0.7) / 35));
    expect(a.rooms).toBeNull();
    expect(fails(a)).toEqual([]);
    expect(check(a, 'side-setback').measured).toBeCloseTo(3 + a.insetM, 2);
    expect(check(a, 'road-setback').measured).toBeCloseTo(1.2 + a.insetM, 2);
    expect(check(a, 'open-space').measured).toBeGreaterThanOrEqual(30 - 1e-6);
  });

  it('20 × 30, 12 m road: the most floors under 23 m for each type, no inset needed', () => {
    // Plate (20 − 6) × (30 − 3 − 1.2) = 14 × 25.8 = 361.2 m²; no 2x-plane cut below 2 × (12 + 1.2) = 26.4 m.
    const want = { condo: [8, 22.4], hotel: [7, 22.4], office: [6, 22.8] } as const;
    for (const type of TYPES) {
      const [a] = designs(rect(20, 30), [{ edge: 0, widthM: 12 }], { type });
      const [floors, height] = want[type];
      expect(a.floorCount, type).toBe(floors);
      expect(a.heightM).toBeCloseTo(height, 9);
      expect(a.heightM).toBeLessThan(23);
      expect(a.insetM).toBe(0);
      expect(a.gfaM2).toBeCloseTo(floors * 361.2, 1);
      expect(fails(a), type).toEqual([]);
    }
    expect(designs(rect(20, 30), [{ edge: 0, widthM: 12 }], { type: 'hotel' })[0].rooms).toBe(50); // 2,528.4 × 0.6 / 30
    expect(designs(rect(20, 30), [{ edge: 0, widthM: 12 }])[0].units).toBe(57); // 2,889.6 × 0.7 / 35
  });

  it.each(TYPES)('%s: height stays under 23 m on every test plot', (type) => {
    for (const [pts, roads] of [
      [rect(40, 60), [{ edge: 0, widthM: 12 }]],
      [rect(40, 60), [{ edge: 0, widthM: 8 }]],
      [L_PLOT, [{ edge: 0, widthM: 6 }]],
      [jogged().pts, jogged().roads],
    ] as [XY[], TestRoad[]][]) {
      const [a] = designs(pts, roads, { type });
      expect(a.heightM).toBeLessThan(23);
      expect(a.highRise).toBe(false);
      expect(fails(a)).toEqual([]);
    }
  });

  it('raising A to 9 floors (condo) flips the high-rise checks', () => {
    const roads = [{ edge: 0, widthM: 12 }];
    const [low] = designs(rect(20, 30), roads);
    expect(low.floorCount).toBe(8);
    expect(check(low, 'high-rise').note).toContain('not a high-rise');
    for (const id of REG33_ITEMS) expect(check(low, id).status, id).toBe('info');
    expect(check(low, 'open-space').clause).toBe('ข้อ 33');
    expect(check(low, 'side-setback').status).toBe('pass');

    const [high] = designs(rect(20, 30), roads, { floorsOverride: { A: 9 } });
    expect(high.floorCount).toBe(9);
    expect(high.defaultFloorCount).toBe(8);
    expect(high.overridden).toBe(true);
    expect(high.heightM).toBeCloseTo(25.2, 9);
    expect(high.highRise).toBe(true);
    expect(check(high, 'high-rise').note).toContain('a high-rise');
    expect(check(high, 'high-rise').op).toBe('≥');
    // The plate keeps 3 m sides and 1.2 m at the road: Reg 33 ข้อ 4 (6 m) and the fire ring fail; access passes.
    expect(check(high, 'high-rise-setback').status).toBe('fail');
    expect(check(high, 'high-rise-setback').measured).toBeCloseTo(1.2, 2);
    expect(check(high, 'fire-ring').status).toBe('fail');
    expect(check(high, 'access').status).toBe('pass');
    expect(check(high, 'far-cap').status).toBe('pass');
    expect(check(high, 'open-space').clause).toMatch(/^ข้อ 6/);
    expect(check(high, 'side-setback').status).toBe('info');
    // The 9th floor (22.4-25.2 m) is above the ordinary envelope's 23 m: it repeats floor 8's plate.
    expect(high.floors[8].beyondEnvelope).toBe(true);
    expect(high.floors[8].polygon).toBe(high.floors[7].polygon);
    expect(high.floors.slice(0, 8).every((f) => !f.beyondEnvelope)).toBe(true);
    expect(high.reason).toContain('set by hand');

    // On an 8 m road the raised A also fails access, and its repeated top floor breaks the 2x plane:
    // the plate's road edge sits at 3.2 m (cut at 22.4 m: 11.2 − 8), so 25.2 / (8 + 3.2) = 2.25 > 2.
    const [narrow] = designs(rect(20, 30), [{ edge: 0, widthM: 8 }], { floorsOverride: { A: 9 } });
    expect(check(narrow, 'access').status).toBe('fail');
    expect(check(narrow, 'height-plane').status).toBe('fail');
    const plane = check(narrow, 'height-plane');
    expect(plane.measured! / (plane.limit! / 2)).toBeCloseTo(2.25, 2); // height over distance
  });

  it('hotel over 80 rooms, no art. 17 (8) exception: A stops at 1 floor and takes 2 m sides (up to 9 m)', () => {
    // 60 × 60, 8 m road (ข้อ 41: 6 − 4 = 2 m), no station. 3 m sides: 54 × 55 = 2,970 m²; 2 floors = 118 rooms.
    // 1 floor is 3.2 m ≤ 9 m, so the sides drop to 2 m: 56 × 56 = 3,136 m² = 62 rooms.
    // Reg 55 ข้อ 33: F ≤ 3,600 / 1.3 = 2,769.2 m²: (56 − 2d)² = 2,769.2 → d = 1.688 m (plus the 1% margin).
    const [a] = designs(rect(60, 60), [{ edge: 0, widthM: 8 }], { type: 'hotel' });
    expect(a.floorCount).toBe(1);
    expect(a.reason).toContain('80 rooms');
    expect(check(a, 'side-setback').limit).toBe(2);
    expect(check(a, 'side-setback').measured).toBeCloseTo(2 + a.insetM, 2);
    expect(a.insetM).toBeGreaterThan(1.688);
    expect(a.insetM).toBeLessThan(1.72);
    expect(a.rooms).toBeLessThanOrEqual(80);
    expect(fails(a)).toEqual([]);
    // A platform within 500 m lifts the cap (art. 37): more floors.
    const [near] = designs(rect(60, 60), [{ edge: 0, widthM: 8 }], { type: 'hotel', stationDistanceM: 400 });
    expect(near.floorCount).toBeGreaterThan(1);
    expect(check(near, 'hotel-rooms').status).toBe('pass');
  });
});

describe('design B (high-rise)', () => {
  it('40 × 60, 12 m road, condo: 14 floors to FAR 8, stepped back by the 2x plane above 36 m', () => {
    // Plate: 6 m all round (Reg 33 ข้อ 4): 28 × 48 = 1,344 m². The plane cuts above 2 × (12 + 6) = 36 m:
    // a floor with top z keeps y ≥ z/2 − 12. Floors 1-12 (to 33.6 m): 16,128 m². Floor 13 (36.4 m): 28 × 47.8 =
    // 1,338.4. Floor 14 (39.2 m): 28 × 46.4 = 1,299.2 → 18,765.6 m². Floor 15 (1,260) would pass 19,200 m².
    const r = compute(siteInput(rect(40, 60), [{ edge: 0, widthM: 12 }]));
    const b = r.designs[1];
    expect(b.id).toBe('B');
    expect(b.envelope).toBe('highRise');
    expect(b.floorCount).toBe(14);
    expect(b.heightM).toBeCloseTo(39.2, 9);
    expect(b.reason).toContain('FAR 8');
    expect(b.insetM).toBe(0);
    expect(b.footprintM2).toBeCloseTo(1344, 1);
    expect(b.floors[11].areaM2).toBeCloseTo(1344, 1);
    expect(b.floors[12].areaM2).toBeCloseTo(1338.4, 1);
    expect(b.floors[13].areaM2).toBeCloseTo(1299.2, 1);
    expect(b.gfaM2).toBeCloseTo(18765.6, 0);
    expect(b.far).toBeCloseTo(18765.6 / 2400, 3);
    expect(b.highRise).toBe(true);
    expect(b.extraLarge).toBe(true);
    expect(fails(b)).toEqual([]);
    expect(check(b, 'high-rise-setback').measured).toBeCloseTo(6, 2);
    expect(check(b, 'height-plane').measured! / check(b, 'height-plane').limit!).toBeCloseTo(1, 3);
    expect(check(b, 'open-space').measured).toBeCloseTo(44, 1); // (2,400 − 1,344) / 2,400
  });

  it('8 m road: B is drawn from the high-rise geometry and fails high-rise access', () => {
    // Plane above 2 × (8 + 6) = 28 m: y ≥ z/2 − 8. 10 floors × 1,344 + 1,304.8 + 1,265.6 + 1,226.4 + 1,187.2 = 18,424.
    const r = compute(siteInput(rect(40, 60), [{ edge: 0, widthM: 8 }]));
    expect(r.envelope.highRise.bands).toEqual([]);
    const b = r.designs[1];
    expect(b.floorCount).toBe(14);
    expect(b.gfaM2).toBeCloseTo(18424, 0);
    expect(b.reason).toContain('as if access passed');
    expect(check(b, 'access').status).toBe('fail');
    expect(check(b, 'access').measured).toBe(8);
    expect(check(b, 'access').limit).toBe(10);
    expect(fails(b)).toEqual(['access']);
    expect(fails(r.designs[0])).toEqual([]);
  });

  it.each([
    // [type, B high-rise or extra-large on the 8 m road, access status]
    ['condo', true, 'fail'],
    // Over 10,000 m² an office needs a 12 m road (art. 17 (10)), so B stays under it, but its height makes it high-rise.
    ['office', true, 'fail'],
    // Over 80 rooms a hotel needs a 12 m road (art. 17 (8)): B stops at 80 rooms, under 23 m and 10,000 m².
    ['hotel', false, 'info'],
  ] as const)('8 m road, %s: B access is checked where B is high-rise or extra-large (S4 W5)', (type, reg33, status) => {
    const r = compute(siteInput(rect(40, 60), [{ edge: 0, widthM: 8 }], { type }));
    const b = r.designs[1];
    expect(r.access.ok).toBe(false);
    expect(b.highRise || b.extraLarge).toBe(reg33);
    const access = check(b, 'access');
    expect(access.status).toBe(status);
    expect(access.limit).toBe(10);
    if (status === 'fail') {
      expect(access.measured).toBe(8);
      expect(fails(b)).toEqual(['access']);
    } else {
      expect(fails(b)).toEqual([]);
    }
    // The same plot on a 12 m road passes access for every type.
    const wide = compute(siteInput(rect(40, 60), [{ edge: 0, widthM: 12 }], { type })).designs[1];
    expect(check(wide, 'access').status).not.toBe('fail');
  });

  it('office over 10,000 m² needs a 12 m road or a station (art. 17 (10)): B stops below it on a 10 m road', () => {
    // 1,344 m² plates at 3.8 m: 7 floors = 9,408 m²; an 8th would be 10,752 m². No plane cut below 2 × (10 + 6) = 32 m.
    const [, b] = designs(rect(40, 60), [{ edge: 0, widthM: 10 }], { type: 'office' });
    expect(b.floorCount).toBe(7);
    expect(b.gfaM2).toBeCloseTo(9408, 0);
    expect(b.reason).toContain('art. 17 (10)');
    expect(check(b, 'office-area').status).toBe('pass');
    expect(fails(b)).toEqual([]);
    const [, near] = designs(rect(40, 60), [{ edge: 0, widthM: 10 }], { type: 'office', stationDistanceM: 300 });
    expect(near.gfaM2).toBeGreaterThan(10000);
    expect(check(near, 'office-area').status).toBe('pass');
  });

  it('large plot: the footprint is inset so the plan OSR holds at FAR 8', () => {
    // 100 × 100, 20 m road: plate 88 × 88 = 7,744 m². FAR 8 = 80,000 m² needs 4% = 3,200 m² open: F ≤ 6,800 m².
    const [, b] = designs(rect(100, 100), [{ edge: 0, widthM: 20 }]);
    expect(b.insetM).toBeGreaterThan(2.5);
    expect(b.footprintM2).toBeLessThanOrEqual(6800 + 0.01);
    expect(b.far).toBeLessThanOrEqual(8);
    expect(b.far).toBeGreaterThan(7);
    expect(fails(b)).toEqual([]);
  });

  it('over 30,000 m² needs an 18 m road (Reg 33 ข้อ 2): B stops below it on a 16 m road', () => {
    // 100 × 100, 16 m road: plate 88 × 88 = 7,744 m² is over 70% of the plot (Reg 33 ข้อ 6), so it is inset to
    // 7,000 m² (target 30,000 m²: 4% = 1,200 m² open is less than 30% = 3,000 m²).
    // 4 floors = 28,000 m²; a 5th passes 30,000 m².
    const [, b] = designs(rect(100, 100), [{ edge: 0, widthM: 16 }]);
    expect(b.floorCount).toBe(4);
    expect(b.footprintM2).toBeLessThanOrEqual(7000 + 0.01);
    expect(b.footprintM2).toBeGreaterThan(6950);
    expect(b.gfaM2).toBeLessThanOrEqual(30000);
    expect(b.reason).toContain('18 m road');
    expect(check(b, 'access').limit).toBe(10);
    expect(fails(b)).toEqual([]);
  });

  it('one full floor over a cap (hotel, 80 rooms, no exception): the plate is inset until one floor fits', () => {
    // 80 × 80, 8 m road, no station. A: 2 m sides (one floor is under 9 m): 76 × 76 = 5,776 m² = 115 rooms.
    // Inset to 4,000 m² (80 rooms): (76 − 2d)² = 4,000 → d = 6.38 m.
    const [a, b] = designs(rect(80, 80), [{ edge: 0, widthM: 8 }], { type: 'hotel' });
    expect(a.floorCount).toBe(1);
    expect(a.footprintM2).toBeLessThanOrEqual(4000);
    expect(a.insetM).toBeGreaterThan(6.37);
    expect(a.rooms).toBeLessThanOrEqual(80);
    expect(a.reason).toContain('one full floor would');
    expect(fails(a)).toEqual([]);
    // B (6 m sides, 68 × 68 = 4,624 m²) is inset the same way and stays a 1-floor building: access does not apply.
    expect(b.floorCount).toBe(1);
    expect(b.rooms).toBeLessThanOrEqual(80);
    expect(check(b, 'access').status).toBe('info');
    expect(fails(b)).toEqual([]);
  });

  it('floor override: fewer floors, more floors (FAR fails), floors above the envelope repeat the last plate', () => {
    const roads = [{ edge: 0, widthM: 12 }];
    const [, five] = designs(rect(40, 60), roads, { floorsOverride: { B: 5 } });
    expect(five.floorCount).toBe(5);
    expect(five.defaultFloorCount).toBe(14);
    expect(five.gfaM2).toBeCloseTo(5 * 1344, 0);
    expect(fails(five)).toEqual([]);

    // 16 floors: + 1,260 (42 m) + 1,220.8 (44.8 m) = 21,246.4 m², FAR 8.85.
    const [, sixteen] = designs(rect(40, 60), roads, { floorsOverride: { B: 16 } });
    expect(sixteen.gfaM2).toBeCloseTo(21246.4, 0);
    expect(fails(sixteen)).toEqual(['far']);

    // The plane closes the plate at 2 × (54 + 12) = 132 m: floor 47 (131.6 m) keeps 0.2 m; floors 48+ repeat it.
    const [, sixty] = designs(rect(40, 60), roads, { floorsOverride: { B: 60 } });
    expect(sixty.floorCount).toBe(60);
    expect(sixty.floors[46].beyondEnvelope).toBe(false);
    expect(sixty.floors[46].areaM2).toBeCloseTo(5.6, 1);
    expect(sixty.floors[47].beyondEnvelope).toBe(true);
    expect(sixty.floors[59].polygon).toBe(sixty.floors[46].polygon);
    expect(check(sixty, 'height-plane').status).toBe('fail');
    expect(sixty.reason).toContain('repeat floor 47');
  });

  it('floor override is a whole number from 1 to the 300 m cap', () => {
    const roads = [{ edge: 0, widthM: 12 }];
    expect(designs(rect(20, 30), roads, { floorsOverride: { A: 0 } })[0].floorCount).toBe(1);
    expect(designs(rect(20, 30), roads, { floorsOverride: { A: 2.6 } })[0].floorCount).toBe(3);
    expect(designs(rect(20, 30), roads, { floorsOverride: { B: 1e6 } })[1].floorCount).toBe(107); // 300 / 2.8
    expect(designs(rect(20, 30), roads, { floorsOverride: { A: Number.NaN } })[0].overridden).toBe(false);
  });
});

describe('edge cases', () => {
  it('degenerate plot: both designs are empty', () => {
    const r = compute(
      siteInput(
        [
          [0, 0],
          [10, 0],
          [20, 0],
        ],
        [],
      ),
    );
    for (const d of r.designs) {
      expect(d.floors).toEqual([]);
      expect(d.gfaM2).toBe(0);
      expect(d.reason).toContain('not a usable polygon');
    }
  });

  it('a plot too small for 6 m setbacks has no design B, with the reason', () => {
    const [a, b] = designs(rect(11, 20), [{ edge: 0, widthM: 12 }]);
    expect(a.floors.length).toBeGreaterThan(0);
    expect(b.floors).toEqual([]);
    expect(b.reason).toContain('Reg 33 ข้อ 4');
  });

  it('no road edge: no 2x plane, B is drawn as if access passed and fails access', () => {
    const [a, b] = designs(rect(40, 60), []);
    expect(check(a, 'height-plane').status).toBe('info');
    expect(check(a, 'road-setback').status).toBe('info');
    expect(check(b, 'access').status).toBe('fail');
    expect(b.floors.length).toBeGreaterThan(0);
  });
});
