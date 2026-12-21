import { describe, expect, it } from 'vitest';
import type { LonLat } from './projection';
import { openRing, ringError, SELF_INTERSECTS } from './validity';

const square: LonLat[] = [[0, 0], [2, 0], [2, 2], [0, 2]];

describe('ringError', () => {
  it('accepts convex and concave rings, open or closed', () => {
    expect(ringError(square)).toBeNull();
    expect(ringError([...square, square[0]])).toBeNull();
    expect(ringError([[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]])).toBeNull();
  });

  it('accepts a corner in the middle of a straight side', () => {
    expect(ringError([[0, 0], [1, 0], [2, 0], [2, 2], [0, 2]])).toBeNull();
  });

  it('refuses a bow-tie, a touching corner and a doubled-back edge', () => {
    expect(ringError([[0, 0], [2, 2], [2, 0], [0, 2]])).toBe(SELF_INTERSECTS);
    expect(ringError([[0, 0], [2, 0], [2, 2], [1, 0], [0, 2]])).toBe(SELF_INTERSECTS);
    expect(ringError([[0, 0], [2, 0], [1, 0]])).toBe(SELF_INTERSECTS);
  });

  it('refuses fewer than 3 distinct corners', () => {
    expect(ringError([[0, 0], [1, 1], [1, 1], [0, 0]])).toMatch('at least 3');
  });

  it('drops repeated and closing points', () => {
    expect(openRing([[0, 0], [2, 0], [2, 0], [2, 2], [0, 0]])).toEqual([[0, 0], [2, 0], [2, 2]]);
  });
});
