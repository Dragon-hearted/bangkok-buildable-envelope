import { describe, expect, it } from 'vitest';
import type { XY } from '../core/geo/projection';
import { nearestRoad } from './nearestRoad';
import type { RoadFeature, RoadProps } from './siteData';
import { ll, lls, realRoads, SUKHUMVIT_PLOT } from './testkit';

function road(coords: XY[], props: Partial<RoadProps> = {}): RoadFeature {
  return {
    type: 'Feature',
    properties: { id: 'r', name: 'Test Road', class: 'residential', width_m: 6, width_source: 'class', ...props },
    geometry: { type: 'LineString', coordinates: lls(coords) },
  };
}

// Plot edge along y = 0 from x = 0 to x = 40; the plot lies at y < 0.
const A = ll([0, 0]);
const B = ll([40, 0]);

describe('nearestRoad', () => {
  it('takes a parallel road over a nearer cross street', () => {
    const along = road([[-50, 8], [90, 8]], { name: 'Along', width_m: 12, width_source: 'measured' });
    const cross = road([[42, -60], [42, 60]], { name: 'Cross', width_m: 6 });
    const hit = nearestRoad(A, B, [cross, along])!;
    expect(hit.name).toBe('Along');
    expect(hit.widthM).toBe(12);
    expect(hit.source).toBe('measured');
    expect(hit.parallel).toBe(true);
    expect(hit.distanceM).toBeCloseTo(8, 1);
  });

  it('takes the nearer of two parallel roads', () => {
    const near = road([[-10, 5], [50, 5]], { name: 'Near' });
    const far = road([[-10, 20], [50, 20]], { name: 'Far' });
    expect(nearestRoad(A, B, [far, near])!.name).toBe('Near');
  });

  it('falls back to a cross street when no parallel road is within 30 m', () => {
    const cross = road([[45, -60], [45, 60]], { name: 'Cross' });
    const farAlong = road([[-10, 35], [50, 35]], { name: 'Too far' });
    const hit = nearestRoad(A, B, [farAlong, cross])!;
    expect(hit.name).toBe('Cross');
    expect(hit.parallel).toBe(false);
    expect(hit.distanceM).toBeCloseTo(5, 1);
  });

  it('returns null when no road is within 30 m', () => {
    expect(nearestRoad(A, B, [road([[-10, 31], [50, 31]])])).toBeNull();
    expect(nearestRoad(A, B, [])).toBeNull();
  });

  it('skips a driveway that runs inside the plot', () => {
    const plot = lls([[0, 0], [40, 0], [40, -30], [0, -30]]);
    const driveway = road([[5, -3], [35, -3]], { name: 'Driveway', class: 'service', width_m: 4 });
    const street = road([[-10, 6], [50, 6]], { name: 'Street' });
    expect(nearestRoad(A, B, [driveway, street], { plot })!.name).toBe('Street');
    expect(nearestRoad(A, B, [driveway, street])!.name).toBe('Driveway');
  });

  it('finds Sukhumvit Road, measured, for the e2e plot front edge (real data)', () => {
    const [a, b] = SUKHUMVIT_PLOT;
    const hit = nearestRoad(a, b, realRoads, { plot: SUKHUMVIT_PLOT })!;
    expect(hit.name).toBe('Sukhumvit Road');
    expect(hit.source).toBe('measured');
    expect(hit.widthM).toBe(21);
    expect(hit.parallel).toBe(true);
    expect(hit.distanceM).toBeLessThan(10);
  });

  it('ignores a road on the plot side of the edge: the rear edge of a shallow plot', () => {
    // 40 x 18 m plot, counter-clockwise; the road runs 7 m outside the front edge (y = 0).
    const plot = lls([[0, -18], [40, -18], [40, 0], [0, 0]]);
    const front = road([[-50, 7], [90, 7]], { name: 'Front Road', width_m: 21, width_source: 'measured' });
    // Rear edge: corner 0 to corner 1, along y = -18; the road is 25 m from it, across the plot.
    expect(nearestRoad(plot[0], plot[1], [front], { plot })).toBeNull();
    // Without the plot there is no inner side, and the road across it is taken.
    expect(nearestRoad(plot[0], plot[1], [front])!.name).toBe('Front Road');
    // The front edge (corner 2 to corner 3) still finds it.
    expect(nearestRoad(plot[2], plot[3], [front], { plot })!.distanceM).toBeCloseTo(7, 1);
  });

  it('ignores a road that runs through the plot just inside the edge', () => {
    const plot = lls([[0, -18], [40, -18], [40, 0], [0, 0]]);
    // 3 m inside the rear edge, both ends outside the plot (so it is not skipped as a driveway).
    const through = road([[-20, -15], [60, -15]], { name: 'Through' });
    expect(nearestRoad(plot[0], plot[1], [through])!.distanceM).toBeCloseTo(3, 1);
    expect(nearestRoad(plot[0], plot[1], [through], { plot })).toBeNull();
    // A street that crosses the edge counts by its outer part: here it crosses, so 0 m.
    const cross = road([[20, -40], [20, 40]], { name: 'Cross' });
    expect(nearestRoad(plot[0], plot[1], [cross], { plot })!.distanceM).toBeCloseTo(0, 3);
  });

  it('works for a clockwise plot too', () => {
    const plot = lls([[0, 0], [40, 0], [40, -18], [0, -18]]);
    const front = road([[-50, 7], [90, 7]], { name: 'Front Road' });
    expect(nearestRoad(plot[0], plot[1], [front], { plot })!.name).toBe('Front Road');
    expect(nearestRoad(plot[2], plot[3], [front], { plot })).toBeNull();
  });

  it('the rear edge of an 18 m deep plot on Sukhumvit does not take Sukhumvit (real data)', () => {
    const shallow: [number, number][] = [
      [100.564268, 13.7341387],
      [100.5645685, 13.7339285],
      [100.5644711, 13.7337971],
      [100.5641706, 13.7340073],
    ];
    expect(nearestRoad(shallow[0], shallow[1], realRoads, { plot: shallow })!.name).toBe('Sukhumvit Road');
    expect(nearestRoad(shallow[2], shallow[3], realRoads)!.name).toBe('Sukhumvit Road');
    const rear = nearestRoad(shallow[2], shallow[3], realRoads, { plot: shallow });
    expect(rear?.name).not.toBe('Sukhumvit Road');
  });

  it('is fast enough to re-run for every road edge in every frame (real data)', () => {
    const [a, b] = SUKHUMVIT_PLOT;
    nearestRoad(a, b, realRoads, { plot: SUKHUMVIT_PLOT });
    const t0 = performance.now();
    for (let i = 0; i < 100; i++) nearestRoad(a, b, realRoads, { plot: SUKHUMVIT_PLOT });
    expect((performance.now() - t0) / 100).toBeLessThan(2);
  });

  it('finds nothing for an edge 50 m from every road (real data)', () => {
    // The middle of a block west of Soi 22: about 64 m from the nearest road line.
    const centre = [100.56452, 13.73221] as const;
    const a: [number, number] = [centre[0] - 0.00009, centre[1] + 0.00009];
    const b: [number, number] = [centre[0] + 0.00009, centre[1] + 0.00009];
    expect(nearestRoad(a, b, realRoads)).toBeNull();
  });
});

