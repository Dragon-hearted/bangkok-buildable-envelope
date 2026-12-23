// The key numbers on a phone (S12): a strip over the map, folded to the max floor area until Show is pressed. On a
// desktop the same pieces make step 3 of the panel (ResultPanel.tsx).
import { useState } from 'react';
import type { BuildingType, DesignId, SiteResult, ZoneStatus } from '../core/types';
import DesignRow from './DesignRow';
import { GeometryAlert, highRiseText, ordinaryText } from './EnvelopePanel';
import { area } from './format';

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
  /** Turn every rule switched off in preview back on. */
  onRulesOn?(): void;
}

export function Scope({ zone, zoneUnchecked }: { zone: ZoneStatus | null; zoneUnchecked: boolean }) {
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

/** Rules switched off in preview change every number below, so the result says so (S8 W1). */
export function Preview({ result, onRulesOn }: { result: SiteResult; onRulesOn?(): void }) {
  const off = result.rules.filter((r) => r.disabled);
  if (!off.length) return null;
  return (
    <div className="scope preview" data-testid="results-preview" data-count={off.length}>
      <strong>
        Preview: {off.length} rule{off.length === 1 ? '' : 's'} off.
      </strong>{' '}
      These numbers leave out {off.map((r) => r.nameEn).join(', ')}, so they are not a legal option.{' '}
      <button type="button" className="alert-button" data-testid="rules-back-on" onClick={onRulesOn}>
        Turn the rules back on
      </button>
    </div>
  );
}

export function MaxGfa({ m2 }: { m2: number }) {
  return (
    <span data-testid="max-gfa">
      {area(m2)} <span className="muted">(FAR 8)</span>
    </span>
  );
}

export function NoRoad({ result, missingWidths }: { result: SiteResult; missingWidths: number }) {
  if (result.site.roadGroups.length) return null;
  return (
    <p className="hint" data-testid="results-no-road">
      {missingWidths
        ? 'A road edge has no usable width yet: enter it under Edit road. Until then the road rules are off.'
        : 'No road edge yet: mark the edges that face a road for the road setbacks, the 2x plane and high-rise access.'}
    </p>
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
  onRulesOn,
}: Props) {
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
        <Preview result={result} onRulesOn={onRulesOn} />
        <GeometryAlert result={result} />
        <dl>
          <dt>Max floor area</dt>
          <dd data-testid="results-max-gfa">
            <MaxGfa m2={result.maxGfaM2} />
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
            <DesignRow key={d.id} design={d} on={d.id === selected} onSelect={() => onSelect(d.id)} />
          ))}
        </div>
        <NoRoad result={result} missingWidths={missingWidths} />
      </div>
    </aside>
  );
}
