import { describe, expect, it } from 'vitest';
import { compute } from './compute';
import { rect, siteInput } from './compute.fixtures';
import type { XY } from './geo/projection';
import { RULE_IDS, RULES, type RuleDef } from './rules/data';
import type { BuildingType } from './types';

const TYPES: BuildingType[] = ['condo', 'hotel', 'office'];

describe('rules in the result', () => {
  it.each(TYPES)('%s: every rule has a document and a clause', (type) => {
    const r = compute(siteInput(rect(40, 60), [{ edge: 0, widthM: 12 }], { type }));
    expect(r.rules.map((x) => x.id)).toEqual(RULE_IDS);
    for (const rule of r.rules) {
      expect(rule.doc.trim(), rule.id).not.toBe('');
      expect(rule.clause.trim(), rule.id).not.toBe('');
      expect(rule.reason.trim(), rule.id).not.toBe('');
      expect(['yes', 'no', 'info']).toContain(rule.applies);
    }
  });

  it('covers the rules the plan names', () => {
    const want = [
      'plan-use',
      'plan-hotel-rooms',
      'plan-office-area',
      'plan-far',
      'plan-osr',
      'plan-planting',
      'plan-far-bonus',
      'reg55-open-space',
      'reg33-open-space',
      'reg55-road-setback',
      'reg55-height-plane',
      'reg55-two-roads',
      'reg55-side-setback',
      'reg33-high-rise',
      'reg33-extra-large',
      'reg33-access',
      'reg33-fire-ring',
      'reg33-setback',
      'reg33-far-cap',
      'floor-height',
      'parking',
      'eia',
      'height-limits',
    ];
    expect([...RULE_IDS].sort()).toEqual([...want].sort());
  });

  it('keeps the clause values: FAR 8, OSR 4%, planting 50%, 23 m, 10,000 m², 6 m, FAR cap 10', () => {
    expect(RULES['plan-far'].value).toBe(8);
    expect(RULES['plan-osr'].value).toBe(4);
    expect(RULES['plan-planting'].value).toBe(50);
    expect(RULES['reg33-high-rise'].value).toBe(23);
    expect(RULES['reg33-extra-large'].value).toBe(10000);
    expect(RULES['reg33-setback'].value).toBe(6);
    expect(RULES['reg33-far-cap'].value).toBe(10);
    const secondary = Object.entries(RULES)
      .filter(([, d]) => (d as RuleDef).confidence === 'secondary')
      .map(([id]) => id);
    expect(secondary.sort()).toEqual(['eia', 'floor-height', 'height-limits', 'parking']);
  });

  it('gives per-type values for the chosen type', () => {
    const get = (type: BuildingType, id: string) =>
      compute(siteInput(rect(40, 60), [{ edge: 0, widthM: 12 }], { type })).rules.find((x) => x.id === id)!;
    expect(get('condo', 'floor-height').value).toBe(2.8);
    expect(get('hotel', 'floor-height').value).toBe(3.2);
    expect(get('office', 'floor-height').value).toBe(3.8);
    expect(get('office', 'reg55-open-space').value).toBe(10);
    expect(get('condo', 'plan-hotel-rooms').applies).toBe('no');
    expect(get('hotel', 'plan-hotel-rooms').applies).toBe('yes');
    expect(get('office', 'plan-office-area').applies).toBe('yes');
    expect(get('condo', 'reg55-road-setback').value).toBeCloseTo(1.2, 9);
  });

  it('labels hotel open space 30% as an interpretation and names the 10% reading', () => {
    for (const id of ['reg55-open-space', 'reg33-open-space'] as const) {
      expect(RULES[id].byType!.hotel).toBe(30);
      expect(RULES[id].interpretation).toMatch(/interpretation/);
      const rule = compute(siteInput(rect(40, 60), [{ edge: 0, widthM: 12 }], { type: 'hotel' })).rules.find(
        (x) => x.id === id,
      )!;
      expect(rule.value).toBe(30);
      expect(rule.reason).toContain('interpretation');
      expect(rule.reason).toContain('10%');
      expect(rule.reason).toContain('อาคารสาธารณะ');
    }
  });

  it('access reason says Reg 33 ข้อ 2 ¶3 (12 m wide through to the building) is not checked', () => {
    const r = compute(siteInput(rect(40, 60), [{ edge: 0, widthM: 12 }]));
    expect(r.access.ok).toBe(true);
    expect(r.access.reason).toContain('ข้อ 2 ¶3');
    expect(r.access.reason).toContain('Not checked');
  });

  it('art. 17 (8) exception: a 12 m road or a platform within 500 m', () => {
    const reason = (widthM: number, stationDistanceM: number | null) =>
      compute(
        siteInput(rect(40, 60), [{ edge: 0, widthM }], {
          type: 'hotel',
          stationDistanceM,
        }),
      ).rules.find((x) => x.id === 'plan-hotel-rooms')!.reason;
    expect(reason(12, null)).toMatch(/^Allowed/);
    expect(reason(8, null)).toMatch(/^Not allowed/);
    expect(reason(8, 450)).toMatch(/^Allowed/);
    expect(reason(8, 650)).toMatch(/^Not allowed/);
  });
});

describe('result basics', () => {
  it('plot area and max GFA = area × 8', () => {
    const r = compute(siteInput(rect(40, 60), [{ edge: 0, widthM: 12 }]));
    expect(r.plotAreaM2).toBeCloseTo(2400, 1);
    expect(r.maxGfaM2).toBeCloseTo(19200, 0);
    expect(r.site.origin).toHaveLength(2);
    expect(r.warnings).toEqual([]);
  });

  it('accepts a closed ring in either winding with the same result', () => {
    const pts = rect(40, 60);
    const closedCw: XY[] = [...pts, pts[0]].reverse();
    // Reversed ring: the road edge (0,0)-(40,0) becomes edge 3 ((40,0) -> (0,0)).
    const a = compute(siteInput(pts, [{ edge: 0, widthM: 12 }]));
    const b = compute(siteInput(closedCw, [{ edge: 3, widthM: 12 }]));
    expect(b.site.ringXY).toHaveLength(4);
    expect(b.envelope.highRise.maxHeightM).toBe(a.envelope.highRise.maxHeightM);
    expect(b.envelope.ordinary.bands[0].areaM2).toBeCloseTo(a.envelope.ordinary.bands[0].areaM2, 1);
  });

  it('warns: no road edge, plot partly or fully outside the zone, bad road edge, degenerate plot', () => {
    const codes = (extra: Parameters<typeof siteInput>[2], roads = [] as { edge: number; widthM: number }[]) =>
      compute(siteInput(rect(40, 60), roads, extra)).warnings.map((w) => w.code);
    expect(codes({})).toContain('no-road-edge');
    expect(codes({ insideZone: 'partial' })).toContain('zone-partial');
    expect(codes({ insideZone: 'outside' })).toContain('zone-outside');
    expect(codes({}, [{ edge: 9, widthM: 12 }])).toContain('road-edge-invalid');
    const flat = compute(
      siteInput(
        [
          [0, 0],
          [10, 0],
          [20, 0],
        ],
        [],
      ),
    );
    expect(flat.warnings.map((w) => w.code)).toContain('plot-degenerate');
    expect(flat.envelope.ordinary.bands).toEqual([]);
  });
});

describe('performance', () => {
  // 20 vertices: a 45 × 55 m plot with 1 m jogs, road (12 m) on the five bottom edges.
  const pts: XY[] = [];
  const jog = [0, 0.6, -0.4, 0.8, -0.7];
  for (let k = 0; k < 5; k++) pts.push([k * 9, jog[k]]);
  for (let k = 0; k < 5; k++) pts.push([45 + jog[k], k * 11]);
  for (let k = 0; k < 5; k++) pts.push([45 - k * 9, 55 + jog[k]]);
  for (let k = 0; k < 5; k++) pts.push([jog[k], 55 - k * 11]);
  const roads = [0, 1, 2, 3, 4].map((edge) => ({
    edge,
    widthM: 12,
    name: 'Sukhumvit Soi 24',
  }));
  const input = siteInput(pts, roads);

  it('compute median < 16 ms on a 20-vertex plot, designs included (31 runs after warm-up)', () => {
    expect(input.plot).toHaveLength(20);
    for (let i = 0; i < 5; i++) compute(input);
    const times: number[] = [];
    for (let i = 0; i < 31; i++) {
      const t = performance.now();
      compute(input);
      times.push(performance.now() - t);
    }
    times.sort((a, b) => a - b);
    const median = times[15];
    const r = compute(input);
    console.log(
      `compute median ${median.toFixed(2)} ms (min ${times[0].toFixed(2)}, max ${times[30].toFixed(2)}); ` +
        `high-rise ${r.envelope.highRise.maxHeightM} m in ${r.envelope.highRise.bands.length} bands; ` +
        r.designs.map((d) => `${d.id} ${d.floorCount} floors, inset ${d.insetM.toFixed(2)} m`).join(', '),
    );
    expect(r.envelope.highRise.bands.length).toBeGreaterThan(50);
    // Both designs are built in every timed run: A needs an inset here, so the timing covers that path too.
    expect(r.designs[0].floors.length).toBeGreaterThan(0);
    expect(r.designs[0].insetM).toBeGreaterThan(0);
    expect(r.designs[1].floors.length).toBeGreaterThan(0);
    expect(median).toBeLessThan(16);
  });
});
