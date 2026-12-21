import { describe, expect, it } from 'vitest';
import { formatThaiArea, toThaiArea } from './units';

describe('toThaiArea', () => {
  it('reads 2400 m2 as 1 rai 2 ngan 0 wah2', () => {
    expect(toThaiArea(2400)).toEqual({ rai: 1, ngan: 2, wah: 0 });
    expect(formatThaiArea(2400)).toBe('1 rai 2 ngan 0 wah²');
  });

  it('carries projection noise into the next unit', () => {
    expect(toThaiArea(2399.9999)).toEqual({ rai: 1, ngan: 2, wah: 0 });
  });

  it('keeps fractions of a square wah', () => {
    expect(toThaiArea(2002)).toEqual({ rai: 1, ngan: 1, wah: 0.5 });
  });
});
