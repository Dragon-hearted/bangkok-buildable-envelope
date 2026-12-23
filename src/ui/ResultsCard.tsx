// The key numbers on a phone (S12): a strip over the map, folded to its alerts, the max floor area and the selected
// design until Show is pressed. On a desktop the same pieces make step 3 of the panel (ResultPanel.tsx).
import { useRef, useState } from 'react';
import type { BuildingType, DesignId, SiteResult, ZoneStatus } from '../core/types';
import DesignRow, { size, verdict } from './DesignRow';
import { GeometryAlert, highRiseText, ordinaryText } from './EnvelopePanel';
import { area } from './format';
import { foldSheet, usePublishHeight } from './layout';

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
  /** A new plot is being drawn: the numbers are still those of the plot from before. */
  oldPlot?: boolean;
  selected: DesignId;
  onSelect(id: DesignId): void;
  /** Turn every rule switched off in preview back on. */
  onRulesOn?(): void;
  /** Start marking roads. Left out while the mode is on, or a plot is being drawn. */
  onMarkRoads?(): void;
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

/** While a new plot is drawn, the numbers are still those of the plot from before. */
export function OldPlot({ testId }: { testId: string }) {
  return (
    <p className="stale-note" data-testid={testId}>
      Result of the old plot. It changes when you finish the new one.
    </p>
  );
}

/**
 * The alerts in a few words each, for the folded strip: opened, it has them in full. A plot outside or partly outside
 * the zone is not here, as the zone line above the strip says it.
 */
function shortAlerts(result: SiteResult, zoneUnchecked: boolean, missingWidths: number, oldPlot: boolean): { text: string; kind: 'fail' | 'warn' }[] {
  const off = result.rules.filter((r) => r.disabled).length;
  return [
    oldPlot && { text: 'Result of the old plot', kind: 'warn' as const },
    result.warnings.some((w) => w.code === 'geometry-check-failed') && { text: 'Geometry check failed', kind: 'fail' as const },
    off > 0 && { text: `Preview: ${off} rule${off === 1 ? '' : 's'} off`, kind: 'warn' as const },
    zoneUnchecked && { text: 'Zone not checked', kind: 'warn' as const },
    missingWidths > 0
      ? { text: 'Road width missing', kind: 'warn' as const }
      : !result.site.roadGroups.length && { text: 'No road marked', kind: 'warn' as const },
  ].filter((a) => a !== false);
}

export default function ResultsCard({
  result,
  type,
  zone,
  zoneUnchecked,
  missingWidths,
  designsStale = false,
  oldPlot = false,
  selected,
  onSelect,
  onRulesOn,
  onMarkRoads,
}: Props) {
  const [open, setOpen] = useState(false);
  // The View menu opens below the zone line and the strip, however tall they are.
  const stack = useRef<HTMLElement | null>(null);
  usePublishHeight(stack, '--top-h');
  const alerts = shortAlerts(result, zoneUnchecked, missingWidths, oldPlot);
  const design = result.designs.find((d) => d.id === selected);
  const { text, kind } = design ? verdict(design) : { text: '', kind: 'none' };
  return (
    <aside
      className={`results${open ? ' open' : ''}`}
      aria-label="Key results"
      data-testid="results-card"
      ref={(el) => {
        stack.current = el?.parentElement ?? null;
      }}
    >
      {!open && alerts.length > 0 && (
        <div className="results-alert-line">
          <ul className="results-alerts" role="status" data-testid="results-alerts">
            {alerts.map((a) => (
              <li key={a.text} className={a.kind}>
                {a.text}
              </li>
            ))}
          </ul>
          {/* The next step after a plot is drawn; its button in step 2 is in the folded sheet. */}
          {onMarkRoads && !result.site.roadGroups.length && !missingWidths && (
            <button
              type="button"
              className="strip-action"
              title="Then tap each plot edge on the map that faces a public road"
              data-testid="strip-mark-roads"
              onClick={() => {
                onMarkRoads();
                foldSheet();
                // This button goes away, so the focus moves to the one that ends the mode, in the folded sheet.
                requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="road-done"]')?.focus());
              }}
            >
              Mark roads
            </button>
          )}
        </div>
      )}
      <header>
        <h2>Result</h2>
        <span className="muted results-meta">
          {TYPE_LABEL[type]} · {area(result.plotAreaM2)} plot
        </span>
        <div className="results-summary" data-testid="results-summary">
          <span className="results-gfa">{area(result.maxGfaM2)} max floor area</span>{' '}
          {design && (
            <span className={`results-selected${designsStale ? ' stale' : ''}`} data-testid="results-selected">
              {design.id} · {design.floorCount ? `${size(design)} · ` : 'Nothing buildable'}
              {design.floorCount > 0 && <span className={`rd-verdict ${kind}`}>{text}</span>}
            </span>
          )}
        </div>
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
        {oldPlot && <OldPlot testId="strip-old-plot" />}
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
        {missingWidths > 0 && result.site.roadGroups.length > 0 && (
          <p className="hint" data-testid="results-missing-width">
            A road edge has no usable width yet, so it does not count as a road: enter it under Edit road.
          </p>
        )}
      </div>
    </aside>
  );
}
