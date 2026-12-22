// Probes the designs on random plots: each default design must pass its own checklist (design B may fail
// high-rise access, only where the site fails it and B is high-rise or extra-large), and its floor table must sum
// to its GFA. The checklist measures with its own distance code, so this also cross-checks the envelope.
import { describe, expect, it } from 'vitest';
import { compute } from './compute';
import { rng, siteInput, type TestRoad } from './compute.fixtures';
import type { XY } from './geo/projection';
import type { BuildingType } from './types';

const TYPES: BuildingType[] = ['condo', 'hotel', 'office'];
const WIDTHS = [6, 8, 10, 12, 16, 25];

/** Star-shaped plot: n corners at random radii around the origin (concave corners included). */
function randomPlot(next: () => number): XY[] {
  const n = 4 + Math.floor(next() * 7);
  const size = 15 + next() * 45;
  return Array.from({ length: n }, (_, i) => {
    const t = ((i + 0.2 + 0.6 * next()) / n) * 2 * Math.PI;
    const r = size * (0.6 + 0.4 * next());
    return [r * Math.cos(t), r * Math.sin(t)] as XY;
  });
}

describe('designs on random plots', () => {
  it('default designs pass their checklists; floors sum to the GFA (one road, then corner plots)', () => {
    const next = rng(20261222);
    for (let k = 0; k < 240; k++) {
      const pts = randomPlot(next);
      const edge = Math.floor(next() * pts.length);
      const width = () => WIDTHS[Math.floor(next() * WIDTHS.length)];
      const roads: TestRoad[] = [{ edge, widthM: width() }];
      if (k % 2) roads.push({ edge: (edge + 1) % pts.length, widthM: width(), name: 'Side Road' });
      const type = TYPES[k % 3];
      const r = compute(siteInput(pts, roads, { type, stationDistanceM: next() < 0.5 ? 300 : 900 }));
      const [a, b] = r.designs;
      const label = `plot ${k} (${type}, roads ${roads.map((x) => x.widthM).join(' + ')} m)`;
      expect(r.warnings.map((w) => w.code), label).not.toContain('geometry-check-failed');
      for (const d of [a, b]) {
        const sum = d.floors.reduce((s, f) => s + f.areaM2, 0);
        expect(Math.abs(sum - d.gfaM2), label).toBeLessThan(0.5);
        expect(d.floors.some((f) => f.beyondEnvelope), label).toBe(false);
      }
      expect(a.heightM, label).toBeLessThan(23);
      expect(a.checklist.filter((c) => c.status === 'fail').map((c) => c.id), `${label} A`).toEqual([]);
      if (b.floors.length)
        expect(b.checklist.filter((c) => c.status === 'fail').map((c) => c.id), `${label} B`).toEqual(
          r.access.ok || !(b.highRise || b.extraLarge) ? [] : ['access'],
        );
    }
  });
});
