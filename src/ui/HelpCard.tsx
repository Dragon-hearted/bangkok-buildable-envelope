// How to move the map (S12): only gestures MapLibre really handles here, grouped by device. Opened by the Help
// button under the map controls; closed by its close button, a click or tap outside it, or Escape.
import { useEffect, useRef } from 'react';
import { ROTATE_STEP, TILT_STEP } from '../map/camera';
import { useCompact } from './layout';
import { VIEW_ICONS } from './ViewControls';

interface Props {
  /** Close the card; refocus is true when the focus should go back to the Help button (Escape, Close). */
  onClose(refocus: boolean): void;
}

export default function HelpCard({ onClose }: Props) {
  const card = useRef<HTMLDivElement>(null);
  const compact = useCompact();

  useEffect(() => {
    card.current?.focus({ preventScroll: true });
    // Capture, before the app's own key handler (S11): Escape closes the card only, and a drawing stays open.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      onClose(true);
    };
    // A press anywhere else closes it (the press still does what it does there). The Help button toggles it itself.
    const onPress = (e: PointerEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target && (card.current?.contains(target) || target.closest('[data-help-toggle]'))) return;
      onClose(false);
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPress, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPress, true);
    };
  }, [onClose]);

  // On a phone, the gestures a phone has come first, in sight when the card opens.
  const touch = (
    <>
      <h3>Touch</h3>
      <ul>
        <li>Drag with one finger to pan. Pinch to zoom.</li>
        <li>Twist two fingers to rotate. Drag two fingers up or down to tilt.</li>
        <li>Double-tap zooms in, except while drawing a plot.</li>
      </ul>
    </>
  );

  return (
    <div className="help-card" id="help-card" role="dialog" aria-labelledby="help-title" tabIndex={-1} ref={card} data-testid="help-card">
      <header>
        <h2 id="help-title">How to move the map</h2>
        <button type="button" className="help-close" aria-label="Close" title="Close (Escape)" onClick={() => onClose(true)}>
          ×
        </button>
      </header>

      {compact && touch}
      <h3>The buttons on the right</h3>
      <ul className="help-buttons">
        <li>
          <span className="help-icon">{VIEW_ICONS.tiltUp}</span>
          <span className="help-icon">{VIEW_ICONS.tiltDown}</span>
          <span>
            <strong>Tilt up / Tilt down</strong>: {TILT_STEP}° a press, from straight down (0°) to the most tilt (60°).
          </span>
        </li>
        <li>
          <span className="help-icon">{VIEW_ICONS.rotateLeft}</span>
          <span className="help-icon">{VIEW_ICONS.rotateRight}</span>
          <span>
            <strong>Rotate left / Rotate right</strong>: {ROTATE_STEP}° a press.
          </span>
        </li>
        <li>
          <span className="help-icon text">2D</span>
          <span className="help-icon text">3D</span>
          <span>
            <strong>Top view</strong> (straight down, north up) and <strong>3D view</strong> (the tilted view the map
            opens with).
          </span>
        </li>
        <li>
          <span className="help-icon">{VIEW_ICONS.toPlot}</span>
          <span>
            <strong>Back to plot</strong>: fits the plot in view (the site, before there is a plot).
          </span>
        </li>
        <li>
          <span className="help-icon" aria-hidden="true">
            <svg viewBox="0 0 18 18" width="18" height="18" focusable="false">
              <path d="M9 2 12.5 9h-7z" fill="#e03131" />
              <path d="M9 16 5.5 9h7z" fill="#868e96" />
            </svg>
          </span>
          <span>
            <strong>Compass</strong> (under + and −, where the screen has room for them): click it to face north and
            look straight down; drag it to rotate and tilt.
          </span>
        </li>
      </ul>

      <h3>Mouse</h3>
      <ul>
        <li>Drag to pan. Scroll to zoom.</li>
        <li>Right-drag, or Ctrl+drag: left and right rotates, up and down tilts.</li>
        <li>Double-click zooms in (Shift+double-click zooms out), except while drawing a plot, where a click on the last corner finishes it.</li>
      </ul>

      <h3>Trackpad</h3>
      <ul>
        <li>Pinch, or scroll with two fingers, to zoom. Drag (click and hold) to pan.</li>
        <li>Two-finger rotate does nothing here: hold Ctrl and drag to rotate and tilt.</li>
      </ul>

      <h3>Keyboard (click the map first)</h3>
      <ul>
        <li>Arrow keys pan. + and − zoom.</li>
        <li>Shift+← and Shift+→ rotate 15°. Shift+↑ and Shift+↓ tilt 10°.</li>
      </ul>

      {!compact && touch}
    </div>
  );
}
