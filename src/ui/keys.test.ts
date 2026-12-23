import { describe, expect, it } from 'vitest';
import { keyAction } from './keys';

const press = (key: string, mods: { ctrl?: boolean; meta?: boolean; shift?: boolean; alt?: boolean } = {}) => ({
  key,
  ctrlKey: Boolean(mods.ctrl),
  metaKey: Boolean(mods.meta),
  shiftKey: Boolean(mods.shift),
  altKey: Boolean(mods.alt),
});

describe('keyAction (S11)', () => {
  it('undo and redo with Ctrl or Cmd, Shift+Z or Y for redo', () => {
    for (const mod of [{ ctrl: true }, { meta: true }]) {
      expect(keyAction(press('z', mod), false)).toBe('undo');
      expect(keyAction(press('Z', { ...mod, shift: true }), false)).toBe('redo');
      expect(keyAction(press('y', mod), false)).toBe('redo');
    }
    expect(keyAction(press('z'), false)).toBeNull();
    expect(keyAction(press('z', { ctrl: true, alt: true }), false)).toBeNull();
  });

  it('while drawing, undo, redo and Backspace act on corners, Enter closes and Escape cancels', () => {
    expect(keyAction(press('z', { ctrl: true }), true)).toBe('undo-corner');
    expect(keyAction(press('z', { meta: true }), true)).toBe('undo-corner');
    expect(keyAction(press('Backspace'), true)).toBe('undo-corner');
    expect(keyAction(press('Z', { meta: true, shift: true }), true)).toBe('redo-corner');
    expect(keyAction(press('y', { ctrl: true }), true)).toBe('redo-corner');
    expect(keyAction(press('Enter'), true)).toBe('finish');
    expect(keyAction(press('Escape'), true)).toBe('cancel');
    expect(keyAction(press('a'), true)).toBeNull();
  });

  it('with no drawing, Escape, Enter and Backspace do nothing', () => {
    for (const key of ['Escape', 'Enter', 'Backspace']) expect(keyAction(press(key), false)).toBeNull();
  });

  it('Escape ends Mark roads; while drawing it cancels the drawing', () => {
    expect(keyAction(press('Escape'), false, true)).toBe('end-marking');
    expect(keyAction(press('Escape'), true, true)).toBe('cancel');
    expect(keyAction(press('Escape', { shift: true }), false, true)).toBeNull();
    for (const key of ['Enter', 'Backspace']) expect(keyAction(press(key), false, true)).toBeNull();
    expect(keyAction(press('z', { ctrl: true }), false, true)).toBe('undo');
  });
});
