import { describe, expect, it } from 'vitest';
import type { XY } from '../core/geo/projection';
import { SELF_INTERSECTS } from '../core/geo/validity';
import { cornerError, MAX_CORNERS, plotError } from './plotCheck';
import { lls } from './testkit';

const square = (side: number): XY[] => [
  [0, 0],
  [side, 0],
  [side, side],
  [0, side],
];

describe('plotError', () => {
  it('takes plots from 100 m² to 5 ha', () => {
    expect(plotError(lls(square(10.1)))).toBeNull();
    expect(plotError(lls(square(223)))).toBeNull();
  });

  it('refuses a plot under 100 m², saying how big it is', () => {
    expect(plotError(lls(square(9)))).toBe('This plot would be 81 m², under the 100 m² the tool takes. Draw a larger plot.');
  });

  it('refuses a plot over 5 ha, saying how big it is', () => {
    expect(plotError(lls(square(300)))).toBe(
      'This plot would be 9 ha, over the 5 ha (50,000 m²) the tool takes. Draw a smaller plot.',
    );
  });

  it('refuses a plot with more than 40 corners, saying how many (S8 C1); 40 is taken', () => {
    const star = (n: number): XY[] =>
      Array.from({ length: n }, (_, i) => {
        const t = (i / n) * 2 * Math.PI;
        const r = i % 2 ? 125 : 110;
        return [r * Math.cos(t), r * Math.sin(t)];
      });
    expect(plotError(lls(star(40)))).toBeNull();
    expect(plotError(lls(star(42)))).toBe('A plot can have at most 40 corners; this plot has 42. Draw a simpler plot.');
    expect(plotError(lls(star(200)))).toBe('A plot can have at most 40 corners; this plot has 200. Draw a simpler plot.');
    // A closing point repeating the first corner is not counted.
    const closed = lls(star(40));
    expect(plotError([...closed, closed[0]])).toBeNull();
  });

  it('refuses a ring that crosses itself, has under 3 corners or a bad coordinate', () => {
    expect(plotError(lls([[0, 0], [40, 40], [40, 0], [0, 40]]))).toBe(SELF_INTERSECTS);
    expect(plotError(lls([[0, 0], [40, 0]]))).toBe('A plot needs at least 3 corners.');
    expect(plotError(lls([[0, 0], [40, 0], [40, 0], [0, 0]]))).toBe('A plot needs at least 3 corners.');
    expect(plotError([[100.56, 13.73], [Number.NaN, 13.73], [100.56, 13.731]])).toBe('The plot has a bad coordinate.');
    expect(plotError([[100.56, 13.73], [100.561] as unknown as [number, number], [100.56, 13.731]])).toBe(
      'The plot has a bad coordinate.',
    );
    expect(plotError(null as unknown as [number, number][])).toBe('The plot has a bad coordinate.');
  });
});

describe('cornerError (S11: a corner clicked while drawing)', () => {
  it('takes a corner that keeps the path simple, whatever the area so far', () => {
    expect(cornerError(lls([[0, 0], [1, 0]]))).toBeNull();
    expect(cornerError(lls([[0, 0], [400, 0], [400, 400]]))).toBeNull();
  });

  it('refuses a crossing corner with the plot message', () => {
    expect(cornerError(lls([[0, 0], [40, 0], [40, 40], [20, -10]]))).toBe(SELF_INTERSECTS);
  });

  it('refuses the corner past the cap with the plot message', () => {
    const comb = (n: number): XY[] => Array.from({ length: n }, (_, i): XY => [i * 5, i % 2 ? 10 : 0]);
    expect(cornerError(lls(comb(MAX_CORNERS)))).toBeNull();
    expect(cornerError(lls(comb(MAX_CORNERS + 1)))).toBe(
      'A plot can have at most 40 corners; this plot has 41. Draw a simpler plot.',
    );
  });
});
