import { describe, expect, it } from 'vitest';
import type { XY } from '../core/geo/projection';
import type { StationFeature } from './siteData';
import { nearestStation } from './stationDistance';
import { ll, lls, realStations, SUKHUMVIT_PLOT } from './testkit';

const PLOT = lls([[0, 0], [40, 0], [40, 30], [0, 30]]);

function platform(name: string, ring: XY[]): StationFeature {
  return {
    type: 'Feature',
    properties: { name, name_th: name, network: 'BTS', geometry_source: 'platform', node: ll(ring[0]) },
    geometry: { type: 'MultiPolygon', coordinates: [[lls([...ring, ring[0]])]] },
  };
}

function node(name: string, at: XY): StationFeature {
  return {
    type: 'Feature',
    properties: { name, name_th: name, network: 'MRT', geometry_source: 'node', node: ll(at) },
    geometry: { type: 'Point', coordinates: ll(at) },
  };
}

describe('nearestStation', () => {
  it('measures to the platform boundary, not its centre', () => {
    // Platform 100 m east of the plot's east edge, 80 m long.
    const s = nearestStation(PLOT, [platform('East', [[140, -20], [220, -20], [220, -12], [140, -12]])])!;
    expect(s.source).toBe('platform');
    expect(s.distanceM).toBeCloseTo(Math.hypot(100, 12), 1);
  });

  it('is 0 when the platform overlaps the plot', () => {
    const s = nearestStation(PLOT, [platform('Over', [[30, 10], [120, 10], [120, 18], [30, 18]])])!;
    expect(s.distanceM).toBe(0);
  });

  it('uses the node, flagged, when there is no platform', () => {
    const s = nearestStation(PLOT, [node('Node', [20, 230])])!;
    expect(s.source).toBe('node');
    expect(s.distanceM).toBeCloseTo(200, 1);
  });

  it('picks the nearest of several', () => {
    const s = nearestStation(PLOT, [
      node('Far', [20, 600]),
      platform('Near', [[-300, 0], [-250, 0], [-250, 8], [-300, 8]]),
    ])!;
    expect(s.name).toBe('Near');
    expect(s.distanceM).toBeCloseTo(250, 1);
  });

  it('returns null with no stations', () => expect(nearestStation(PLOT, [])).toBeNull());

  it('the e2e plot: nearest is a BTS platform under 500 m away (real data)', () => {
    const s = nearestStation(SUKHUMVIT_PLOT, realStations)!;
    expect(s.network).toBe('BTS');
    expect(s.source).toBe('platform');
    expect(s.distanceM).toBeGreaterThan(50);
    expect(s.distanceM).toBeLessThan(500);
  });
});
