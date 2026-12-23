// The phone layout (S12): below 761 px wide, or under 501 px tall (a phone on its side), the sidebar is a bottom
// sheet and the result is a strip over the map. src/styles/phone.css uses the same query.
import { useEffect, useSyncExternalStore, type RefObject } from 'react';

/**
 * 760 px: the panel takes 372 px, so 768 px tablets in portrait keep the desktop layout with half the map in view.
 * 500 px tall: phones in landscape are 360 to 430 px tall, where a 360 px sidebar leaves no room for the map.
 */
export const COMPACT_QUERY = '(max-width: 760px), (max-height: 500px)';
/** A phone on its side: the sheet is a panel down the left, so the map keeps its full height. */
export const SIDE_QUERY = '(max-height: 500px) and (orientation: landscape)';

const query = () => (typeof window === 'undefined' ? null : window.matchMedia(COMPACT_QUERY));

function subscribe(onChange: () => void) {
  const q = query();
  q?.addEventListener('change', onChange);
  return () => q?.removeEventListener('change', onChange);
}

/** True in the phone layout. */
export function isCompact(): boolean {
  return query()?.matches ?? false;
}

export function useCompact(): boolean {
  return useSyncExternalStore(subscribe, isCompact, () => false);
}

/**
 * Fold the sheet, if it is open, so the map can be tapped.
 * ponytail: the sheet keeps its own open state, so this presses its button; lift the state to the app if more needs it.
 */
export function foldSheet() {
  document.querySelector<HTMLElement>('.sheet-toggle[aria-expanded="true"]')?.click();
}

/**
 * Publish an element's height (CSS px) as a custom property on the root, so other overlays can sit clear of it
 * (as --google-line does for Google's attribution line). Removed when the element goes or `on` turns false.
 */
export function usePublishHeight(ref: RefObject<HTMLElement | null>, name: string, on = true) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !on) return;
    const root = document.documentElement.style;
    const observer = new ResizeObserver(() => root.setProperty(name, `${el.offsetHeight}px`));
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.removeProperty(name);
    };
  }, [ref, name, on]);
}
