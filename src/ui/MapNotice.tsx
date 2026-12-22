// Loading and error states of the base map, over the map.
import type { MapProblem } from '../map/MapView';
import { failureNotice } from '../map/photoreal';

interface Props {
  ready: boolean;
  problem: MapProblem | null;
  onDismiss(): void;
}

/** The photoreal view failed and was switched off; the reason is plain words ("Google returned 403", or TIMED_OUT). */
export function PhotorealNotice({ reason, onDismiss }: { reason: string; onDismiss(): void }) {
  return (
    <div className="map-notice warn bottom raised" role="alert" data-testid="photoreal-failed">
      <p>{failureNotice(reason)}</p>
      <button type="button" className="quiet" onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  );
}

export default function MapNotice({ ready, problem, onDismiss }: Props) {
  if (problem?.kind === 'failed') {
    // Plain words on screen; the raw error stays in the tooltip for whoever debugs it (S8 W6).
    const webgl = /webgl/i.test(problem.message);
    return (
      <div className="map-notice error" role="alert" data-testid="map-failed" title={problem.message}>
        <p>
          <strong>The map did not load.</strong>{' '}
          {webgl
            ? 'This browser could not start WebGL, which the 3D map needs. Turn on hardware acceleration or try another browser, then reload.'
            : 'The map tiles could not load. Check the connection and reload.'}
        </p>
        <button type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
  if (!ready) {
    return (
      <div className="map-notice" role="status" data-testid="map-loading">
        <span className="spinner" aria-hidden="true" /> Loading the map…
      </div>
    );
  }
  if (problem?.kind === 'tiles') {
    return (
      <div className="map-notice warn bottom" role="status" data-testid="map-tiles" title={problem.message}>
        <p>Some base map tiles did not load, so parts of the base map may be blank. The site data and the results are not affected.</p>
        <button type="button" className="quiet" onClick={onDismiss}>
          Dismiss
        </button>
      </div>
    );
  }
  return null;
}
