import { describe, expect, it } from 'vitest';
import { createHistory, HISTORY_CAP } from './history';

describe('input history (S11)', () => {
  it('undoes and redoes one step at a time', () => {
    const h = createHistory<number>();
    expect(h.canUndo()).toBe(false);
    expect(h.undo(0)).toBeNull();
    h.push(0); // 0 -> 1
    h.push(1); // 1 -> 2
    expect(h.canUndo()).toBe(true);
    expect(h.canRedo()).toBe(false);
    expect(h.undo(2)).toBe(1);
    expect(h.undo(1)).toBe(0);
    expect(h.undo(0)).toBeNull();
    expect(h.canRedo()).toBe(true);
    expect(h.redo(0)).toBe(1);
    expect(h.redo(1)).toBe(2);
    expect(h.redo(2)).toBeNull();
  });

  it('a new change after an undo drops the redo steps', () => {
    const h = createHistory<string>();
    h.push('a'); // a -> b
    h.push('b'); // b -> c
    expect(h.undo('c')).toBe('b');
    expect(h.canRedo()).toBe(true);
    h.push('b'); // b -> d
    expect(h.canRedo()).toBe(false);
    expect(h.redo('d')).toBeNull();
    expect(h.undo('d')).toBe('b');
    expect(h.undo('b')).toBe('a');
  });

  it('keeps the last HISTORY_CAP steps', () => {
    expect(HISTORY_CAP).toBe(100);
    const h = createHistory<number>();
    for (let i = 0; i < 150; i++) h.push(i);
    const undone: number[] = [];
    let now = 150;
    for (let r = h.undo(now); r !== null; r = h.undo(now)) {
      undone.push(r);
      now = r;
    }
    expect(undone).toHaveLength(100);
    expect(undone[0]).toBe(149);
    expect(undone.at(-1)).toBe(50);
  });

  it('a small cap is kept too', () => {
    const h = createHistory<number>(2);
    h.push(0);
    h.push(1);
    h.push(2);
    expect(h.undo(3)).toBe(2);
    expect(h.undo(2)).toBe(1);
    expect(h.undo(1)).toBeNull();
  });

  it('coalesces consecutive changes with the same key into one step', () => {
    const h = createHistory<string>();
    h.push('', 'name-0'); // typing "S"
    h.push('S', 'name-0'); // "So"
    h.push('So', 'name-0'); // "Soi"
    expect(h.undo('Soi')).toBe('');
    expect(h.canUndo()).toBe(false);
  });

  it('another key, a change with no key, or an undo ends the coalescing', () => {
    const h = createHistory<string>();
    h.push('a', 'name-0');
    h.push('b', 'width-0');
    h.push('c', 'name-0');
    h.push('d');
    h.push('e');
    expect([h.undo('f'), h.undo('e'), h.undo('d'), h.undo('c'), h.undo('b')]).toEqual(['e', 'd', 'c', 'b', 'a']);

    const g = createHistory<string>();
    g.push('a', 'name-0');
    expect(g.undo('b')).toBe('a');
    g.push('a', 'name-0'); // typing again after the undo is a new step
    expect(g.undo('c')).toBe('a');
  });

  it('seal ends the coalescing: the same field edited again after leaving it is a new step (S11 W3)', () => {
    const h = createHistory<string>();
    h.push('', 'name-0');
    h.push('F', 'name-0');
    h.seal(); // the field lost the focus
    h.push('First', 'name-0');
    h.push('S', 'name-0');
    expect(h.undo('Second')).toBe('First');
    expect(h.undo('First')).toBe('');
    expect(h.canUndo()).toBe(false);
  });
});
