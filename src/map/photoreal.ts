// The photoreal view: Google Photorealistic 3D Tiles under the plot, envelope and massing (S9). This module is in the
// main bundle and stays small: deck.gl and loaders.gl are in photorealLayer.ts, loaded only when the view is turned on.
import type { Map as MapLibreMap, VisibilitySpecification } from 'maplibre-gl';
import { CONTEXT_BUILDING_LAYERS } from './siteLayers';

export type PhotorealStatus = 'off' | 'loading' | 'on' | 'failed' | 'unconfigured';

export interface PhotorealState {
  status: PhotorealStatus;
  /** Google's data attributions for the tiles in view, most frequent first, joined with "; ". */
  attribution: string;
  /** Why the last attempt failed, in plain words ("Google returned 403"), while status is 'failed'. */
  failure: string | null;
}

export interface Photoreal {
  getState(): PhotorealState;
  /** Must be stable for React's useSyncExternalStore. */
  subscribe(listener: () => void): () => void;
  /**
   * Turn the view on or off. Off after a failure also clears the failure. Ignored when unconfigured. loadTimeoutMs
   * (default LOAD_TIMEOUT_MS) is for tests only, through window.__site.setPhotoreal.
   */
  set(on: boolean, options?: { loadTimeoutMs?: number }): void;
  /** Test hook: where deck.gl draws a lon/lat point at ground level, in page pixels, or null while it draws nothing. */
  project(p: [number, number]): [number, number] | null;
  /** Test hook: how far each tile drawn now is lifted, in metres (empty while nothing is drawn). */
  lift(): number[];
  destroy(): void;
}

/** What photorealLayer.ts gives back: stop() removes the deck.gl overlay and frees it. */
export interface PhotorealSession {
  stop(): void;
  project(p: [number, number]): [number, number] | null;
  lift(): number[];
}

export interface PhotorealCallbacks {
  /** A tile with a glTF model has loaded. */
  onTile(): void;
  /** asset.copyright of every visible tile's glTF, after each traversal. */
  onCopyrights(copyrights: (string | undefined)[]): void;
  /** Something failed for good; reason is plain words. */
  onFail(reason: string): void;
}

/** How long the view may stay 'loading' without drawing a tile before it gives up and brings the standard map back. */
export const LOAD_TIMEOUT_MS = 20_000;

/** The failure reason when no tile was drawn in time; the notice words it on its own. */
export const TIMED_OUT = 'timed out';

/** The failure notice, in plain words. */
export function failureNotice(reason: string): string {
  return reason === TIMED_OUT
    ? 'The photoreal view took too long to load. The standard map is back.'
    : `The photoreal view could not load (${reason}). The standard map is back.`;
}

/** The candidate's browser key, from a gitignored .env.local; without it the view cannot be turned on. */
export function photorealKey(): string | undefined {
  const key = import.meta.env.VITE_GOOGLE_MAP_TILES_KEY as string | undefined;
  return key ? key : undefined;
}

/**
 * Google's attribution rule: split every visible tile's copyright on ";", count each source, most frequent first,
 * joined with "; ". Equal counts go alphabetically, so the line does not reorder with the tiles' loading order.
 */
export function attributionLine(copyrights: readonly (string | undefined)[]): string {
  const counts = new Map<string, number>();
  for (const copyright of copyrights) {
    for (const part of (copyright ?? '').split(';')) {
      const source = part.trim();
      if (source) counts.set(source, (counts.get(source) ?? 0) + 1);
    }
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([source]) => source)
    .join('; ');
}

/** Our own layers stay; terra-draw's (td-) too. Everything else is the OpenFreeMap base map. */
const OURS = /^(site-|td-)/;

/** Layers hidden while photoreal is on: the whole base map and our Overture context buildings. */
export function layersToHide(ids: readonly string[]): string[] {
  const buildings = new Set<string>(CONTEXT_BUILDING_LAYERS);
  return ids.filter((id) => buildings.has(id) || !OURS.test(id));
}

/**
 * Hides the base map, switches our own layers to their photoreal paint (restyle), and returns a function that puts
 * every layer's visibility and paint back exactly as they were.
 */
function hideBaseMap(map: MapLibreMap, restyle: (on: boolean) => void): () => void {
  const saved = new Map<string, VisibilitySpecification | undefined>();
  for (const id of layersToHide(map.getLayersOrder())) {
    saved.set(id, map.getLayoutProperty(id, 'visibility'));
    map.setLayoutProperty(id, 'visibility', 'none');
  }
  map.getContainer().classList.add('photoreal-on');
  restyle(true);
  return () => {
    map.getContainer().classList.remove('photoreal-on');
    // undefined puts a layer back to the style's own default, as before.
    for (const [id, visibility] of saved) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visibility);
    // After the layers are back: the places may have been switched on or off meanwhile (siteLayers).
    restyle(false);
  };
}

/** restyle switches our own layers' paint for the photoreal view (true) and back (false). */
export function createPhotoreal(map: MapLibreMap, key = photorealKey(), restyle: (on: boolean) => void = () => {}): Photoreal {
  const listeners = new Set<() => void>();
  let state: PhotorealState = { status: key ? 'off' : 'unconfigured', attribution: '', failure: null };
  let session: PhotorealSession | null = null;
  let restore: (() => void) | null = null;
  /** Bumped on every start and stop, so a late import or callback from an older start does nothing. */
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const setState = (next: Partial<PhotorealState>) => {
    const merged = { ...state, ...next };
    if (merged.status === state.status && merged.attribution === state.attribution && merged.failure === state.failure) return;
    state = merged;
    for (const listener of listeners) listener();
  };

  const teardown = () => {
    generation++;
    clearTimeout(timer);
    timer = undefined;
    const s = session;
    session = null;
    try {
      s?.stop();
    } finally {
      restore?.();
      restore = null;
    }
  };

  const fail = (reason: string) => {
    teardown();
    setState({ status: 'failed', attribution: '', failure: reason });
  };

  const start = (apiKey: string, loadTimeoutMs: number) => {
    const mine = ++generation;
    restore = hideBaseMap(map, restyle);
    setState({ status: 'loading', attribution: '', failure: null });
    const live = () => mine === generation;
    // A hung request, or tiles with nothing to draw here, would otherwise leave a blank map for good.
    timer = setTimeout(() => live() && state.status === 'loading' && fail(TIMED_OUT), loadTimeoutMs);
    const callbacks: PhotorealCallbacks = {
      onTile: () => live() && state.status === 'loading' && setState({ status: 'on' }),
      onCopyrights: (copyrights) => live() && setState({ attribution: attributionLine(copyrights) }),
      onFail: (reason) => live() && fail(reason),
    };
    import('./photorealLayer').then(
      ({ startPhotorealLayer }) => {
        if (!live()) return;
        try {
          session = startPhotorealLayer(map, { key: apiKey, ...callbacks });
        } catch {
          fail('the 3D view could not start');
        }
      },
      () => live() && fail('network error'),
    );
  };

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(on, { loadTimeoutMs = LOAD_TIMEOUT_MS } = {}) {
      if (!key) return;
      if (on) {
        if (state.status === 'loading' || state.status === 'on') return;
        start(key, loadTimeoutMs);
      } else {
        teardown();
        setState({ status: 'off', attribution: '', failure: null });
      }
    },
    project: (p) => session?.project(p) ?? null,
    lift: () => session?.lift() ?? [],
    destroy() {
      listeners.clear();
      teardown();
    },
  };
}
