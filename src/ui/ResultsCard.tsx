// The key numbers, top right over the map, so they stay in view while the sidebar scrolls (S5 W4): the scope, max
// floor area, both envelope heights, and designs A and B (a click shows that design on the map).
import { useState } from 'react';
import type { BuildingType, Design, DesignId, Envelope, SiteResult, ZoneStatus } from '../core/types';
import { title } from './DesignPanel';
import { GeometryAlert } from './EnvelopePanel';
import { area, checksFail, far, oneDecimal } from './format';

const TYPE_LABEL: Record<BuildingType, string> = { condo: 'Condo', hotel: 'Hotel', office: 'Office' };

interface Props {
  result: SiteResult;
  type: BuildingType;
  zone: ZoneStatus | null;
  /** The site data failed, so the zone was never checked. */
  zoneUnchecked: boolean;
  /** Road edges marked with no usable width (left out of compute). */
  missingWidths: number;
  /** The designs are from before a drag on a slow plot; they update when it ends (S8 C1). */
  designsStale?: boolean;
  selected: DesignId;
  onSelect(id: DesignId): void;
}

function Scope({ zone, zoneUnchecked }: { zone: ZoneStatus | null; zoneUnchecked: boolean }) {
  if (zone === 'outside')
    return (
      <p className="scope outside" data-testid="results-scope" data-status="outside">
        <strong>Out of scope:</strong> the plot is outside zone ย.10-7. These numbers use the ย.10-7 rules, which do not
        apply there.
      </p>
    );
  if (zone === 'partial')
    return (
      <p className="scope partial" data-testid="results-scope" data-status="partial">
        <strong>Partly out of scope:</strong> part of the plot is outside zone ย.10-7. These numbers apply the ย.10-7
        rules to the whole plot.
      </p>
    );
  if (zoneUnchecked)
    return (
      <p className="scope partial" data-testid="results-scope" data-status="unchecked">
        <strong>Zone not checked:</strong> the site data did not load. These numbers assume the plot is in ย.10-7.
      </p>
    );
  return null;
}

/** Rules switched off in preview change every number below, so the card says so (S8 W1). */
function Preview({ result }: { result: SiteResult }) {
  const off = result.rules.filter((r) => r.disabled);
  if (!off.length) return null;
  return (
    <p className="scope preview" data-testid="results-preview" data-count={off.length}>
      <strong>
        Preview: {off.length} rule{off.length === 1 ? '' : 's'} off.
      </strong>{' '}
      These numbers leave out {off.map((r) => r.nameEn).join(', ')}, so they are not a legal option. Switch the rules
      back on under Rules.
    </p>
  );
}

function ordinaryText(env: Envelope): string {
  return env.bands.length ? `up to ${oneDecimal(env.maxHeightM)} m` : 'nothing buildable';
}

function highRiseText(result: SiteResult, missingWidths: number): string {
  const env = result.envelope.highRise;
  if (env.bands.length) return `up to ${oneDecimal(env.maxHeightM)} m${env.capped ? ' (the tool’s cap)' : ''}`;
  const a = result.access;
  if (!result.site.roadGroups.length) return missingWidths ? 'none: the road width is missing' : 'none: no road edge marked';
  if (!a.ok && a.roadWidthM < 10) return `none: ${a.roadName || 'the road'} is ${oneDecimal(a.roadWidthM)} m, under 10 m`;
  if (!a.ok) return `none: ${oneDecimal(a.frontageM)} m frontage, under 12 m`;
  return 'nothing buildable';
}

function DesignRow({ d, on, onSelect }: { d: Design; on: boolean; onSelect(): void }) {
  const failing = d.checklist.filter((c) => c.status === 'fail').length;
  const verdict = !d.floorCount ? 'nothing to check' : failing ? checksFail(failing) : 'all checks pass';
  return (
    <button type="button" className={`result-design${on ? ' on' : ''}`} aria-pressed={on} onClick={onSelect} data-testid={`results-design-${d.id}`}>
      <span className="rd-head">
        <span className="rd-title">{title(d)}</span>
        <span className={`rd-verdict ${failing ? 'fail' : 'pass'}`}>{verdict}</span>
      </span>
      <span className="rd-numbers">
        {d.floorCount} floor{d.floorCount === 1 ? '' : 's'} · {oneDecimal(d.heightM)} m · {area(d.gfaM2)} · FAR {far(d.far)}
      </span>
    </button>
  );
}

export default function ResultsCard({
  result,
  type,
  zone,
  zoneUnchecked,
  missingWidths,
  designsStale = false,
  selected,
  onSelect,
}: Props) {
  // On a phone the card folds to one line (S12): the max floor area and a Show button. A desktop shows it all.
  const [open, setOpen] = useState(false);
  return (
    <aside className={`results${open ? ' open' : ''}`} aria-label="Key results" data-testid="results-card">
      <header>
        <h2>Result</h2>
        <span className="muted results-meta">
          {TYPE_LABEL[type]} · {area(result.plotAreaM2)} plot
        </span>
        <span className="results-summary" data-testid="results-summary">
          {area(result.maxGfaM2)} max floor area
        </span>
        <button
          type="button"
          className="results-toggle"
          aria-expanded={open}
          aria-controls="results-body"
          data-testid="results-toggle"
          onClick={() => setOpen((o) => !o)}
        >
          {open ? 'Hide' : 'Show'}
        </button>
      </header>
      <div className="results-body" id="results-body">
        <Scope zone={zone} zoneUnchecked={zoneUnchecked} />
        <Preview result={result} />
        <GeometryAlert result={result} announce />
        <dl>
          <dt>Max floor area</dt>
          <dd data-testid="results-max-gfa">
            {area(result.maxGfaM2)} <span className="muted">(FAR 8)</span>
          </dd>
          <dt>Ordinary envelope</dt>
          <dd data-testid="results-ordinary">{ordinaryText(result.envelope.ordinary)}</dd>
          <dt>High-rise envelope</dt>
          <dd data-testid="results-highrise">{highRiseText(result, missingWidths)}</dd>
        </dl>
        <div className={`result-designs${designsStale ? ' stale' : ''}`} aria-busy={designsStale}>
          {designsStale && (
            <p className="hint" data-testid="results-designs-stale">
              Designs update when you let go: this plot is slow to fit floors to.
            </p>
          )}
          {result.designs.map((d) => (
            <DesignRow key={d.id} d={d} on={d.id === selected} onSelect={() => onSelect(d.id)} />
          ))}
        </div>
        {!result.site.roadGroups.length && (
          <p className="hint" data-testid="results-no-road">
            {missingWidths
              ? 'A road edge has no usable width yet: enter it under Road edges. Until then the road rules are off.'
              : 'No road edge yet: mark the edges that face a road for the road setbacks, the 2x plane and high-rise access.'}
          </p>
        )}
      </div>
    </aside>
  );
}
