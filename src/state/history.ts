// Undo and redo of the user's inputs (S11): a stack of the states before each change. Pure, so it is unit tested
// on its own; the store decides what a change is and what goes in a state.

/** About a session of edits; older steps drop off the bottom. */
export const HISTORY_CAP = 100;

export interface History<T> {
  /**
   * A change was made, and `before` is the state it replaced. A new change drops the redo steps. Consecutive
   * changes with the same key (typing in one field) make one step: the state before the first of them.
   */
  push(before: T, key?: string): void;
  /** The state to go back to, given the state now (kept for redo), or null when there is nothing to undo. */
  undo(current: T): T | null;
  /** The state to go forward to, given the state now (kept for undo), or null when there is nothing to redo. */
  redo(current: T): T | null;
  canUndo(): boolean;
  canRedo(): boolean;
  /** The next change starts a new step, even with the same key: the user left the field (S11 W3). */
  seal(): void;
}

export function createHistory<T>(cap = HISTORY_CAP): History<T> {
  let past: T[] = [];
  let future: T[] = [];
  let lastKey: string | null = null;

  return {
    push(before, key) {
      future = [];
      if (key !== undefined && key === lastKey) return;
      past.push(before);
      if (past.length > cap) past = past.slice(past.length - cap);
      lastKey = key ?? null;
    },
    undo(current) {
      const prev = past.pop();
      if (prev === undefined) return null;
      future.push(current);
      lastKey = null;
      return prev;
    },
    redo(current) {
      const next = future.pop();
      if (next === undefined) return null;
      past.push(current);
      lastKey = null;
      return next;
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    seal() {
      lastKey = null;
    },
  };
}
