// The photoreal view switch (sidebar), and, while the view is on, "Google Maps" and Google's data attributions along
// the foot of the map, as Google's Map Tiles API terms require.
import { useLayoutEffect, useRef } from 'react';
import type { PhotorealState } from '../map/photoreal';

interface Props {
  state: PhotorealState;
  ready: boolean;
  onChange(on: boolean): void;
}

export const photorealShown = (s: PhotorealState) => s.status === 'loading' || s.status === 'on';

export default function PhotorealToggle({ state, ready, onChange }: Props) {
  const unconfigured = state.status === 'unconfigured';
  return (
    <div className="photoreal-toggle">
      <label>
        <input
          type="checkbox"
          role="switch"
          data-testid="photoreal-toggle"
          checked={photorealShown(state)}
          disabled={!ready || unconfigured}
          onChange={(e) => onChange(e.target.checked)}
        />
        Photoreal 3D
      </label>
      {unconfigured && (
        <span className="hint" data-testid="photoreal-note">
          Photoreal view not configured
        </span>
      )}
      {state.status === 'loading' && (
        <span className="status" role="status" data-testid="photoreal-loading">
          <span className="spinner" aria-hidden="true" /> Loading Google's 3D tiles…
        </span>
      )}
    </div>
  );
}

/**
 * "Google Maps" in plain text (Google's attribution policy allows it where the logo is not used) and the tiles' data
 * attributions, in full: the line wraps rather than clipping. Its height is published as --google-line, so MapLibre's
 * attribution and the legend sit above it however many lines it takes.
 */
export function GoogleAttribution({ state }: { state: PhotorealState }) {
  const shown = photorealShown(state);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const line = ref.current;
    if (!line) return;
    const root = document.documentElement.style;
    const observer = new ResizeObserver(() => root.setProperty('--google-line', `${line.offsetHeight}px`));
    observer.observe(line);
    return () => {
      observer.disconnect();
      root.removeProperty('--google-line');
    };
  }, [shown]);
  if (!shown) return null;
  return (
    <div className="google-attribution" data-testid="photoreal-attribution" ref={ref}>
      <span className="google-maps" data-testid="google-maps">
        Google Maps
      </span>
      <span className="google-credits" data-testid="photoreal-credits">
        {state.attribution}
      </span>
    </div>
  );
}
