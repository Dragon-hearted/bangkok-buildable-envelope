import { describe, expect, it } from 'vitest';
import type { XY } from '../core/geo/projection';
import { multiPolygonAreaM2, ringSignedArea } from '../core/geo/setback';
import type { MultiPolygonXY } from '../core/types';
import { insetForDisplay, MASSING_INSET_M } from './massingInset';

const square = (x0: number, y0: number, side: number): XY[] => [
  [x0, y0],
  [x0 + side, y0],
  [x0 + side, y0 + side],
  [x0, y0 + side],
];

describe('insetForDisplay (S8 W4)', () => {
  it('shrinks a plate by 0.1 m on every side, keeping open counter-clockwise outer rings', () => {
    const out = insetForDisplay([[square(0, 0, 10)]]);
    expect(MASSING_INSET_M).toBe(0.1);
    expect(out).toHaveLength(1);
    expect(multiPolygonAreaM2(out)).toBeCloseTo(9.8 * 9.8, 3);
    const ring = out[0][0];
    expect(ring).toHaveLength(4); // open: the first corner is not repeated
    expect(ringSignedArea(ring)).toBeGreaterThan(0);
    for (const [x, y] of ring) {
      expect(Math.min(x, 10 - x)).toBeCloseTo(0.1, 3);
      expect(Math.min(y, 10 - y)).toBeCloseTo(0.1, 3);
    }
  });

  it('keeps holes with their outer ring (grown by 0.1 m, clockwise) and several pieces apart', () => {
    const hole = square(4, 4, 2).reverse();
    const mp: MultiPolygonXY = [[square(0, 0, 10), hole], [square(20, 0, 5)]];
    const out = insetForDisplay(mp);
    expect(out).toHaveLength(2);
    const withHole = out.find((p) => p.length === 2)!;
    expect(ringSignedArea(withHole[1])).toBeLessThan(0);
    expect(Math.abs(ringSignedArea(withHole[1]))).toBeCloseTo(2.2 * 2.2, 3);
    expect(multiPolygonAreaM2(out)).toBeCloseTo(9.8 * 9.8 - 2.2 * 2.2 + 4.8 * 4.8, 2);
  });

  it('drops a sliver thinner than 0.2 m and leaves an empty plate empty', () => {
    expect(insetForDisplay([[[[0, 0], [10, 0], [10, 0.15], [0, 0.15]]]])).toEqual([]);
    expect(insetForDisplay([])).toEqual([]);
  });
});
