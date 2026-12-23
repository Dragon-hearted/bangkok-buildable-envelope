// The view buttons (S12), under MapLibre's zoom and compass buttons: tilt, rotate, top and 3D view, back to the
// plot, and the How to move the map card. The candidate asked how to move up and down and change the view angle.
import { useEffect, useState, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import type { LonLat } from '../core/geo/projection';
import { ROTATE_STEP, TILT_STEP, type ViewControl } from '../map/camera';

interface Props {
  /** MapLibre's control container for them (MapController.viewSlot). */
  slot: HTMLElement;
  view: ViewControl;
  plot: LonLat[] | null;
  helpOpen: boolean;
  onHelp(): void;
  helpRef: Ref<HTMLButtonElement>;
}

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true" focusable="false">
    <path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** The icons, also shown in the help card next to each button's name. */
export const VIEW_ICONS = {
  tiltUp: <Icon d="M3 15.5h12M9 12.5V3.5M5.5 7 9 3.5 12.5 7" />,
  tiltDown: <Icon d="M3 15.5h12M9 2.5v9M5.5 8 9 11.5 12.5 8" />,
  rotateLeft: <Icon d="M4.2 10.5A5 5 0 1 0 5.6 5.4M5.2 2.4v3.3h3.3" />,
  rotateRight: <Icon d="M13.8 10.5a5 5 0 1 1-1.4-5.1M12.8 2.4v3.3H9.5" />,
  toPlot: <Icon d="M2.5 6.5v-4h4M11.5 2.5h4v4M15.5 11.5v4h-4M6.5 15.5h-4v-4M6.5 6.5h5v5h-5z" />,
} satisfies Record<string, ReactNode>;

interface ButtonProps {
  label: string;
  tip: string;
  onClick(): void;
  children: ReactNode;
  /** At the end of its range: shown dimmed, still focusable so its tooltip says why. */
  atLimit?: boolean;
  className?: string;
  testId: string;
}

function ViewButton({ label, tip, onClick, children, atLimit = false, className, testId }: ButtonProps) {
  return (
    <button
      type="button"
      className={`view-button${className ? ` ${className}` : ''}`}
      aria-label={label}
      title={tip}
      aria-disabled={atLimit || undefined}
      data-testid={testId}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export default function ViewControls({ slot, view, plot, helpOpen, onHelp, helpRef }: Props) {
  // The pitch after each move, so the tilt buttons show when they are at the end of the range.
  const [pitch, setPitch] = useState(() => view.camera().pitch);
  useEffect(() => view.onMoveEnd(() => setPitch(view.camera().pitch)), [view]);
  const { minPitch, maxPitch } = view.camera();
  const steepest = pitch >= maxPitch - 0.01;
  const flattest = pitch <= minPitch + 0.01;

  return createPortal(
    <div className="maplibregl-ctrl-group view-controls" role="group" aria-label="View">
      <ViewButton
        label="Tilt up"
        tip={steepest ? `Tilt up: already at the most tilt (${maxPitch}°)` : `Tilt up ${TILT_STEP}°, towards the horizon (Shift+↑)`}
        atLimit={steepest}
        onClick={() => view.tilt(TILT_STEP)}
        testId="view-tilt-up"
      >
        {VIEW_ICONS.tiltUp}
      </ViewButton>
      <ViewButton
        label="Tilt down"
        tip={flattest ? 'Tilt down: already looking straight down' : `Tilt down ${TILT_STEP}°, towards looking straight down (Shift+↓)`}
        atLimit={flattest}
        onClick={() => view.tilt(-TILT_STEP)}
        testId="view-tilt-down"
      >
        {VIEW_ICONS.tiltDown}
      </ViewButton>
      <ViewButton label="Rotate left" tip={`Rotate left ${ROTATE_STEP}° (Shift+←)`} onClick={() => view.rotate(-ROTATE_STEP)} testId="view-rotate-left">
        {VIEW_ICONS.rotateLeft}
      </ViewButton>
      <ViewButton label="Rotate right" tip={`Rotate right ${ROTATE_STEP}° (Shift+→)`} onClick={() => view.rotate(ROTATE_STEP)} testId="view-rotate-right">
        {VIEW_ICONS.rotateRight}
      </ViewButton>
      <ViewButton label="Top view (2D)" tip="Top view: straight down, north up (2D)" onClick={view.topView} className="text" testId="view-top">
        2D
      </ViewButton>
      <ViewButton label="3D view" tip="3D view: the tilted view the map opens with" onClick={view.view3d} className="text" testId="view-3d">
        3D
      </ViewButton>
      <ViewButton
        label="Back to plot"
        tip={plot ? 'Back to plot: fit the plot in view' : 'Back to the site: no plot yet'}
        onClick={() => view.toPlot(plot)}
        testId="view-to-plot"
      >
        {VIEW_ICONS.toPlot}
      </ViewButton>
      <button
        type="button"
        ref={helpRef}
        className="view-button text help-button"
        aria-label="Help: how to move the map"
        title="How to move the map: mouse, trackpad, keyboard and touch"
        aria-expanded={helpOpen}
        aria-controls={helpOpen ? 'help-card' : undefined}
        data-help-toggle=""
        data-testid="help-button"
        onClick={onHelp}
      >
        Help
      </button>
    </div>,
    slot,
  );
}
