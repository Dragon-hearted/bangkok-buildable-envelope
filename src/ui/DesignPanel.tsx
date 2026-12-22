// Cards for designs A and B. The selected one is drawn on the map and shows its checklist and floor table.
import { HIGH_RISE_CAP_M } from '../core/envelope';
import type { BuildingType, Design, DesignId } from '../core/types';
import { COLOURS } from '../map/colours';
import DesignChecklist from './DesignChecklist';
import DesignFloorTable from './DesignFloorTable';
import { area, checksFail, far, oneDecimal, whole } from './format';

interface Props {
  designs: [Design, Design];
  type: BuildingType;
  selected: DesignId;
  /** The counts asked for, which run a frame ahead of the designs. */
  floorsOverride: { A?: number; B?: number };
  onSelect(id: DesignId): void;
  onFloors(id: DesignId, floors: number | null): void;
  /** The designs are from before a drag on a slow plot: shown dimmed, marked as waiting (S8 cycle 2 W1). */
  stale?: boolean;
}

/** What the design is now, not what it was meant to be: a cap can keep B low, and floors can push A up. */
export function title(d: Design): string {
  if (!d.floorCount) return `${d.id} · Nothing buildable`;
  if (d.highRise) return `${d.id} · High-rise`;
  return d.id === 'A' ? 'A · Low-rise' : 'B · Not a high-rise (under 23 m)';
}

type CardProps = Omit<Props, 'designs'> & { design: Design };

/** The most floors the core builds: its height cap over the floor-to-floor height (designs.ts forcedCount). */
export const maxFloors = (d: Design) => Math.floor(HIGH_RISE_CAP_M / d.floorToFloorM + 1e-9);

function Card({ design: d, type, selected, floorsOverride, onSelect, onFloors }: CardProps) {
  const id = d.id;
  const on = selected === id;
  const cap = maxFloors(d);
  // The count asked for runs a frame ahead of the design, so quick clicks add up. It never passes the cap, so a
  // click there is refused, not accepted and lost (S6 V1).
  const asked = Math.min(floorsOverride[id] ?? d.floorCount, cap);
  const step = (by: number) => {
    const n = Math.max(1, Math.min(cap, asked + by));
    onFloors(id, n === d.defaultFloorCount ? null : n);
  };
  const atCap = asked >= cap;
  const failing = d.checklist.filter((c) => c.status === 'fail');
  return (
    <article className={`design${on ? ' on' : ''}`} data-testid={`design-${id}`} onClick={() => onSelect(id)}>
      <button type="button" className="design-title" aria-pressed={on}>
        {title(d)}
        <span className="design-on-map">{on ? 'On the map' : 'Show on map'}</span>
      </button>
      <div className="stepper">
        <span>Floors</span>
        <button type="button" aria-label={`Design ${id}: one floor less`} disabled={asked <= 1} onClick={() => step(-1)}>
          −
        </button>
        <output data-testid={`design-${id}-floors`}>{d.floorCount}</output>
        <button
          type="button"
          aria-label={`Design ${id}: one floor more`}
          title={atCap ? `The tool stops at ${HIGH_RISE_CAP_M} m: ${cap} floors of ${d.floorToFloorM} m` : undefined}
          // A design with no floors has no plate to stack.
          disabled={!d.floorCount || atCap}
          onClick={() => step(1)}
        >
          +
        </button>
        {atCap && d.floorCount > 0 && (
          <span className="cap-note" data-testid={`design-${id}-cap`}>
            {HIGH_RISE_CAP_M} m cap
          </span>
        )}
        {floorsOverride[id] !== undefined && (
          <button type="button" className="reset" aria-label={`Design ${id}: reset floors`} onClick={() => onFloors(id, null)}>
            Reset to {d.defaultFloorCount}
          </button>
        )}
      </div>
      <dl>
        <dt>Floor area (GFA)</dt>
        <dd data-testid={`design-${id}-gfa`}>{area(d.gfaM2)}</dd>
        <dt>FAR</dt>
        <dd data-testid={`design-${id}-far`}>{far(d.far)}</dd>
        <dt>Height</dt>
        <dd data-testid={`design-${id}-height`}>{oneDecimal(d.heightM)} m</dd>
        <dt>Footprint</dt>
        <dd>{area(d.footprintM2)}</dd>
        <dt>Open space</dt>
        <dd>{area(d.openSpaceM2)}</dd>
        {type !== 'office' && (
          <>
            <dt>{type === 'condo' ? 'Units' : 'Rooms'}</dt>
            <dd data-testid={`design-${id}-units`}>{whole((type === 'condo' ? d.units : d.rooms) ?? 0)} (estimate)</dd>
          </>
        )}
      </dl>
      <p className="design-reason">{d.reason}</p>
      <p className={`design-verdict ${failing.length ? 'fail' : 'pass'}`} data-testid={`design-${id}-verdict`}>
        {failing.length
          ? `${checksFail(failing.length)}: ${failing.map((c) => c.label).join(', ')}`
          : d.floorCount
            ? 'No check fails'
            : 'Nothing to check'}
      </p>
      {on && (
        <>
          <DesignChecklist id={id} items={d.checklist} />
          <DesignFloorTable id={id} floors={d.floors} gfaM2={d.gfaM2} />
        </>
      )}
    </article>
  );
}

export default function DesignPanel({ designs, stale = false, ...rest }: Props) {
  return (
    <section className={stale ? 'designs stale' : 'designs'} aria-busy={stale} data-testid="designs-panel">
      <h2>Designs</h2>
      {stale && (
        <p className="stale-note" data-testid="designs-stale">
          Updating after the drag: these numbers are from before you moved the corner. This plot is slow to fit floors
          to, so the designs update when you let go.
        </p>
      )}
      <p className="hint">
        Concept massing only (<span className="swatch" style={{ background: COLOURS.massing }} /> on the map); floor
        heights and unit sizes are assumptions. A floor edge can sit just outside the envelope: the envelope is stepped
        every 1 m, a floor is measured at its own top.
      </p>
      {designs.map((d) => (
        <Card key={d.id} design={d} {...rest} />
      ))}
    </section>
  );
}
