import { describe, expect, it } from 'vitest';
import { pickEdge } from './pickEdge';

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
