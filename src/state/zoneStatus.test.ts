import { describe, expect, it } from 'vitest';
import type { LonLat, XY } from '../core/geo/projection';
import { lls, realZone, SUKHUMVIT_PLOT } from './testkit';
import { zoneStatus } from './zoneStatus';

const square = (x0: number, y0: number, size: number): XY[] => [
  [x0, y0],
  [x0 + size, y0],
  [x0 + size, y0 + size],
  [x0, y0 + size],
];

const ZONE = [lls([...square(0, 0, 100), [0, 0]])];

describe('zoneStatus (synthetic zone)', () => {
  it('inside', () => expect(zoneStatus(lls(square(10, 10, 20)), ZONE)).toBe('inside'));
  it('partial: a corner outside', () => expect(zoneStatus(lls(square(90, 10, 20)), ZONE)).toBe('partial'));
  it('outside', () => expect(zoneStatus(lls(square(150, 10, 20)), ZONE)).toBe('outside'));
  it('partial: the plot holds the whole zone', () =>
    expect(zoneStatus(lls(square(-10, -10, 120)), ZONE)).toBe('partial'));
  it('partial: corners inside but an edge crosses a notch', () => {
    // A U-shaped zone; the plot spans the notch with all four corners in the arms.
    const u = [lls([[0, 0], [100, 0], [100, 100], [60, 100], [60, 40], [40, 40], [40, 100], [0, 100], [0, 0]])];
    expect(zoneStatus(lls([[20, 60], [80, 60], [80, 80], [20, 80]]), u)).toBe('partial');
  });
});

describe('zoneStatus (zone ย.10-7)', () => {
  const zone = realZone.geometry.coordinates;
  const box = ([lon, lat]: LonLat, d = 0.0001): LonLat[] => [
    [lon - d, lat - d],
    [lon + d, lat - d],
    [lon + d, lat + d],
    [lon - d, lat + d],
  ];

  it('the e2e plot on Sukhumvit is inside', () => expect(zoneStatus(SUKHUMVIT_PLOT, zone)).toBe('inside'));
  it('a plot beside the middle of Soi 22 is inside', () =>
    expect(zoneStatus(box([100.5655, 13.7275]), zone)).toBe('inside'));
  it('a plot north of Sukhumvit Road is outside', () =>
    expect(zoneStatus(box([100.5655, 13.7350]), zone)).toBe('outside'));
  it('a plot across the north edge is partial', () =>
    expect(zoneStatus(box([100.5651, 13.7337], 0.0003), zone)).toBe('partial'));
});
