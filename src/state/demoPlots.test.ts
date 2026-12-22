import { describe, expect, it } from 'vitest';
import { compute } from '../core/compute';
import { DEMO_PLOTS } from './demoPlots';
import { nearestRoad } from './nearestRoad';
import { plotError } from './plotCheck';
import { nearestStation } from './stationDistance';
import { realRoads, realStations, realZone } from './testkit';
import { zoneStatus } from './zoneStatus';

/** What the map data gives each demo's road edges, as the store would pre-fill them. */
function prefill(id: string) {
  const demo = DEMO_PLOTS.find((d) => d.id === id)!;
  const { plot } = demo;
  const roads = demo.roadEdges.map((i) => nearestRoad(plot[i], plot[(i + 1) % plot.length], realRoads, { plot }));
  const station = nearestStation(plot, realStations);
  const result = compute({
    plot,
    roadEdges: roads.map((r, k) => ({ edgeIndex: demo.roadEdges[k], roadName: r!.name, widthM: r!.widthM, widthSource: r!.source })),
    type: demo.type,
    stationDistanceM: station?.distanceM ?? null,
    insideZone: zoneStatus(plot, realZone.geometry.coordinates),
  });
  return { demo, roads, result };
}

describe('demo plots', () => {
  it.each(DEMO_PLOTS.map((d) => [d.id, d] as const))('%s: a valid plot inside zone ย.10-7, no warning', (_, demo) => {
    expect(plotError(demo.plot)).toBeNull();
    expect(zoneStatus(demo.plot, realZone.geometry.coordinates)).toBe('inside');
    const { roads, result } = prefill(demo.id);
    for (const r of roads) expect(r, 'a road within 30 m').not.toBeNull();
    expect(result.warnings).toEqual([]);
    expect(result.designs[0].checklist.filter((c) => c.status === 'fail')).toEqual([]);
  });

  it('Sukhumvit Road: an irregular plot (8 corners) on Sukhumvit Road, high-rise access passes', () => {
    const { demo, roads, result } = prefill('sukhumvit');
    expect(demo.plot.length).toBe(8);
    expect(roads[0]).toMatchObject({ name: 'Sukhumvit Road', source: 'measured', parallel: true });
    expect(roads[0]!.widthM).toBeGreaterThanOrEqual(20);
    expect(result.access.ok).toBe(true);
    expect(result.envelope.highRise.maxHeightM).toBeGreaterThan(23);
  });

  it('narrow soi: a 6 m soi, so no high-rise (Reg 33 ข้อ 2) and B fails access', () => {
    const { roads, result } = prefill('soi');
    expect(roads[0]).toMatchObject({ name: 'Soi Sukhumvit 20', widthM: 6, parallel: true });
    expect(result.access.ok).toBe(false);
    expect(result.envelope.highRise.bands).toEqual([]);
    expect(result.designs[1].checklist.filter((c) => c.status === 'fail').map((c) => c.id)).toEqual(['access']);
  });

  it('corner plot: Sukhumvit Road and Soi Sukhumvit 22, the plane goes to the wider road (Reg 55 ข้อ 46)', () => {
    const { roads, result } = prefill('corner');
    expect(roads.map((r) => r!.name)).toEqual(['Sukhumvit Road', 'Soi Sukhumvit 22']);
    expect(result.site.roadGroups.map((g) => g.ownPlane)).toEqual([true, false]);
    expect(result.rules.find((r) => r.id === 'reg55-two-roads')!.applies).toBe('yes');
    expect(result.designs[1].checklist.filter((c) => c.status === 'fail')).toEqual([]);
  });
});
