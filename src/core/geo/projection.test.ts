import { describe, expect, it } from 'vitest';
import { type LonLat, localProjection, ringAreaM2, type XY } from './projection';

const ASOK: LonLat = [100.5603, 13.737];

describe('localProjection', () => {
  const { toXY, toLonLat } = localProjection(ASOK);

  it('round-trips within 1 cm at 1 km', () => {
    for (let deg = 0; deg < 360; deg += 45) {
      const a = (deg * Math.PI) / 180;
      const p: XY = [1000 * Math.cos(a), 1000 * Math.sin(a)];
      const back = toXY(toLonLat(p));
      expect(Math.hypot(back[0] - p[0], back[1] - p[1])).toBeLessThan(0.01);
    }
  });

  it('matches the mean-radius length of a degree of latitude', () => {
    const [x, y] = toXY([ASOK[0], ASOK[1] + 1]);
    expect(x).toBeCloseTo(0, 6);
    expect(y).toBeCloseTo(111_195.08, 1);
  });
});

describe('ringAreaM2', () => {
  const { toLonLat } = localProjection(ASOK);
  const rect = (
    [
      [0, 0],
      [40, 0],
      [40, 60],
      [0, 60],
    ] as XY[]
  ).map(toLonLat);

  it('reads a 40 x 60 m rectangle as 2400 m2', () => {
    expect(Math.abs(ringAreaM2(rect) - 2400)).toBeLessThan(1);
  });

  it('ignores a closing vertex and the winding', () => {
    const closedReversed = [...rect, rect[0]].reverse();
    expect(ringAreaM2(closedReversed)).toBeCloseTo(ringAreaM2(rect), 6);
  });
});
