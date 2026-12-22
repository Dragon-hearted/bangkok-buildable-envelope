// Cards for designs A and B. The selected one is drawn on the map and shows its checklist and floor table.
import type { BuildingType, Design, DesignId } from '../core/types';
import { COLOURS } from '../map/colours';
import DesignChecklist from './DesignChecklist';
import DesignFloorTable from './DesignFloorTable';
import { area } from './DesignFormat';
import { m2, oneDecimal, whole } from './format';

interface Props {
  designs: [Design, Design];
  type: BuildingType;
  selected: DesignId;
  /** The counts asked for, which run a frame ahead of the designs. */
  floorsOverride: { A?: number; B?: number };
  onSelect(id: DesignId): void;
  onFloors(id: DesignId, floors: number | null): void;
}

/** What the design is now, not what it was meant to be: a cap can keep B low, and floors can push A up. */
function title(d: Design): string {
  if (!d.floorCount) return `${d.id} · Nothing buildable`;
  if (d.highRise) return `${d.id} · High-rise`;
  return d.id === 'A' ? 'A · Low-rise' : 'B · Not a high-rise (under 23 m)';
}

type CardProps = Omit<Props, 'designs'> & { design: Design };

function Card({ design: d, type, selected, floorsOverride, onSelect, onFloors }: CardProps) {
  const id = d.id;
  const on = selected === id;
  const asked = floorsOverride[id] ?? d.floorCount;
  const step = (by: number) => {
    const n = asked + by;
    onFloors(id, n === d.defaultFloorCount ? null : n);
  };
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
          // A design with no floors has no plate to stack; asked above the count means the core's height cap.
          disabled={!d.floorCount || asked > d.floorCount}
          onClick={() => step(1)}
        >
          +
        </button>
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
        <dd data-testid={`design-${id}-far`}>{d.far.toFixed(2)} : 1</dd>
        <dt>Height</dt>
        <dd data-testid={`design-${id}-height`}>{oneDecimal(d.heightM)} m</dd>
        <dt>Footprint</dt>
        <dd>{m2(d.footprintM2)}</dd>
        <dt>Open space</dt>
        <dd>{m2(d.openSpaceM2)}</dd>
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
          ? `${failing.length} check${failing.length === 1 ? ' fails' : 's fail'}: ${failing.map((c) => c.label).join(', ')}`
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

export default function DesignPanel({ designs, ...rest }: Props) {
  return (
    <section>
      <h2>Designs</h2>
      <p className="hint">
        Concept massing only. Floor heights and unit sizes are assumptions. On the map,{' '}
        <span className="swatch" style={{ background: COLOURS.massing }} /> is the design and{' '}
        <span className="swatch" style={{ background: COLOURS.beyondEnvelope }} /> a floor beyond the envelope. A floor
        edge can sit just outside the envelope: the envelope is stepped every 1 m, a floor is measured at its own top.
      </p>
      {designs.map((d) => (
        <Card key={d.id} design={d} {...rest} />
      ))}
    </section>
  );
}
