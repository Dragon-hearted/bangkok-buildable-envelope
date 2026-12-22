// Reg 55 ข้อ 46 (corner plot) end to end, with a hand value: the corner relief, Reg 33 ข้อ 4, the 2x plane and
// the art. 17 (8) hotel exception together.
import { expect, it } from 'vitest';
import { compute } from './compute';
import { rect, siteInput } from './compute.fixtures';

it('corner hotel on a 30 m road: high-rise closes at 2 × (54 + 30) = 168 m, so the last band tops at 167 m', () => {
  // 6 m all round puts the deepest point at y = 54, 54 + 30 m from the wide road's far boundary. Were the soi's own
  // plane kept by mistake, it would close near 2 × (34 + 8) = 84 m.
  const roads = [
    { edge: 0, widthM: 30, name: 'Sukhumvit' },
    { edge: 3, widthM: 8, name: 'Soi 8' },
  ];
  const r = compute(siteInput(rect(40, 60), roads, { type: 'hotel', stationDistanceM: 650 }));
  expect(r.envelope.highRise.maxHeightM).toBe(167);
  expect(r.rules.find((x) => x.id === 'plan-hotel-rooms')!.reason).toMatch(/^Allowed/);
});
