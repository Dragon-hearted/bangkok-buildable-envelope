import { describe, expect, it } from 'vitest';
import { LEAVE_PX, NEAR_PX, nearPlot, pickEdge } from './pickEdge';

const SQUARE: [number, number][] = [
  [100, 100],
  [300, 100],
  [300, 300],
  [100, 300],
];

describe('pickEdge', () => {
  it('picks the edge under the click', () => {
    expect(pickEdge(SQUARE, [150, 104])).toBe(0);
    expect(pickEdge(SQUARE, [296, 250])).toBe(1);
    expect(pickEdge(SQUARE, [200, 305])).toBe(2);
    expect(pickEdge(SQUARE, [95, 150])).toBe(3);
  });

  it('ignores clicks away from every edge, or on a corner', () => {
    expect(pickEdge(SQUARE, [200, 200])).toBeNull();
    expect(pickEdge(SQUARE, [302, 98])).toBeNull();
  });

  it('needs a polygon', () => expect(pickEdge(SQUARE.slice(0, 2), [150, 100])).toBeNull());
});

describe('nearPlot (when the corner and midpoint handles show)', () => {
  it('on the plot, or within 24 px of an edge or a corner', () => {
    expect([NEAR_PX, LEAVE_PX]).toEqual([24, 32]);
    expect(nearPlot(SQUARE, [200, 200], false)).toBe(true); // in the middle, 100 px from every edge
    expect(nearPlot(SQUARE, [200, 76], false)).toBe(true);
    expect(nearPlot(SQUARE, [200, 75], false)).toBe(false);
    expect(nearPlot(SQUARE, [324, 200], false)).toBe(true);
    expect(nearPlot(SQUARE, [325, 200], false)).toBe(false);
    // Off a corner the distance is to the corner itself: 17 px each way is 24.04 px.
    expect(nearPlot(SQUARE, [316, 316], false)).toBe(true);
    expect(nearPlot(SQUARE, [317, 317], false)).toBe(false);
  });

  it('once near, stays near to 32 px, so the 24 px line does not flicker', () => {
    expect(nearPlot(SQUARE, [200, 75], true)).toBe(true);
    expect(nearPlot(SQUARE, [200, 68], true)).toBe(true);
    expect(nearPlot(SQUARE, [200, 67], true)).toBe(false);
  });

  it('the notch of an L is not on the plot', () => {
    const L: [number, number][] = [[0, 0], [300, 0], [300, 100], [100, 100], [100, 300], [0, 300]];
    expect(nearPlot(L, [50, 250], false)).toBe(true);
    expect(nearPlot(L, [250, 250], false)).toBe(false);
    expect(nearPlot([...L].reverse(), [50, 250], false)).toBe(true);
    expect(nearPlot([...L].reverse(), [250, 250], false)).toBe(false);
  });
});
