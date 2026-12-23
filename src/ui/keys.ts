// The keyboard shortcuts (S11). One window handler owns them all: terra-draw's own keys are off, so none fires twice.

export type KeyAction = 'undo' | 'redo' | 'undo-corner' | 'redo-corner' | 'finish' | 'cancel' | 'end-marking';

type Keys = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>;

/**
 * What a key press does. Ctrl and Cmd (Meta) both work. While a plot is drawn, undo and Backspace remove the last
 * corner, Enter closes the plot and Escape cancels; otherwise undo and redo act on the inputs, Escape ends Mark
 * roads (marking), and Enter and Backspace do nothing.
 */
export function keyAction(e: Keys, drawing: boolean, marking = false): KeyAction | null {
  if (e.altKey) return null;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  const undo = mod && key === 'z' && !e.shiftKey;
  const redo = mod && ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey));
  if (drawing) {
    if (undo) return 'undo-corner';
    if (redo) return 'redo-corner';
    if (mod || e.shiftKey) return null;
    if (e.key === 'Backspace') return 'undo-corner';
    if (e.key === 'Enter') return 'finish';
    if (e.key === 'Escape') return 'cancel';
    return null;
  }
  if (marking && e.key === 'Escape' && !mod && !e.shiftKey) return 'end-marking';
  return undo ? 'undo' : redo ? 'redo' : null;
}

/** Input types that take no typing, so the shortcuts still work when one has the focus (a rule switch, say). */
const NOT_TYPED = new Set(['button', 'checkbox', 'radio', 'range', 'color', 'file', 'image', 'reset', 'submit']);

/** Focus is where keys type: a text or number field, a textarea, a select or contenteditable. Its own undo works there. */
export function typingIn(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  return target instanceof HTMLInputElement && !NOT_TYPED.has(target.type);
}

/** Enter on a focused button or link presses it, as always, instead of closing the plot. */
export function pressable(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('button, a[href], summary') !== null;
}
