// View, under MapLibre's zoom and compass buttons: the view buttons, what the map shows, the legend and the help card's
// button, closed until asked for. Rendered into the map's own control corner (MapController.viewSlot).
import { useRef } from 'react';
import { createPortal } from 'react-dom';
import type { PhotorealState } from '../map/photoreal';
import { DisclosureButton, DisclosureRegion, useSection } from './Disclosure';
import Legend from './Legend';
import PhotorealToggle, { photorealShown } from './PhotorealToggle';
import ViewControls, { type ViewControlsProps } from './ViewControls';

/** A layer switch: its accessible name is `label`. */
export interface MapSwitch {
  label: string;
  on: boolean;
  set(on: boolean): void;
  /** Why it is on for now and cannot be switched off. */
  locked?: string;
}

interface Props extends ViewControlsProps {
  /** MapLibre's control container (MapController.viewSlot). */
  slot: HTMLElement;
  switches: MapSwitch[];
  photoreal: PhotorealState;
  onPhotoreal(on: boolean): void;
}

export default function ViewMenu({ slot, switches, photoreal, onPhotoreal, ...controls }: Props) {
  const section = useSection('view');
  const root = useRef<HTMLDivElement>(null);
  return createPortal(
    <div
      className="view-controls"
      ref={root}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !section.open || e.defaultPrevented) return;
        // Closes the menu only: a drawing stays open.
        e.preventDefault();
        section.setOpen(false);
        root.current?.querySelector('button')?.focus();
      }}
    >
      <DisclosureButton section={section} className="view-open" title="Turn the map, switch layers on, legend and help">
        View
      </DisclosureButton>
      <DisclosureRegion section={section} className="view-menu">
        <ViewControls {...controls} />
        <PhotorealToggle state={photoreal} ready onChange={onPhotoreal} />
        <div className="map-switches" role="group" aria-label="Show on the map">
          {switches.map((s) => (
            <label key={s.label} className="switch" title={s.locked}>
              <input type="checkbox" checked={s.on} disabled={s.locked !== undefined} onChange={(e) => s.set(e.target.checked)} />
              {s.label}
            </label>
          ))}
        </div>
        <Legend photoreal={photorealShown(photoreal)} />
      </DisclosureRegion>
    </div>,
    slot,
  );
}
