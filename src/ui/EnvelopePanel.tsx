// What the rules allow on this plot, in Rules and allowed space: both envelopes' heights and why, and every warning.
import type { Envelope, EnvelopeKind, SiteResult } from '../core/types';
import { COLOURS } from '../map/colours';
import { area, oneDecimal } from './format';

export type EnvelopeVisibility = Record<EnvelopeKind, boolean>;

const LABEL: Record<EnvelopeKind, string> = {
  ordinary: 'Ordinary building (under 23 m)',
  highRise: 'High-rise building (23 m and up)',
};

const TESTID: Record<EnvelopeKind, string> = { ordinary: 'ordinary', highRise: 'highrise' };

function heightText(env: Envelope): string {
  if (!env.bands.length) return 'Nothing buildable';
  const steps = env.bands.length === 1 ? '1 step' : `${env.bands.length} steps`;
  return `Up to ${oneDecimal(env.maxHeightM)} m · ${steps} · ${area(env.bands[0].areaM2)} at ground`;
}

export function ordinaryText(env: Envelope): string {
  return env.bands.length ? `up to ${oneDecimal(env.maxHeightM)} m` : 'nothing buildable';
}

export function highRiseText(result: SiteResult, missingWidths: number): string {
  const env = result.envelope.highRise;
  if (env.bands.length) return `up to ${oneDecimal(env.maxHeightM)} m${env.capped ? ' (the tool’s cap)' : ''}`;
  const a = result.access;
  if (!result.site.roadGroups.length) return missingWidths ? 'none: the road width is missing' : 'none: no road edge marked';
  if (!a.ok && a.roadWidthM < 10) return `none: ${a.roadName || 'the road'} is ${oneDecimal(a.roadWidthM)} m, under 10 m`;
  if (!a.ok) return `none: ${oneDecimal(a.frontageM)} m frontage, under 12 m`;
  return 'nothing buildable';
}

/** A polygon boolean failed its check: one ARIA alert in the result, never one more line in the warnings. */
export function GeometryAlert({ result }: { result: SiteResult | null }) {
  const w = result?.warnings.find((x) => x.code === 'geometry-check-failed');
  if (!w) return null;
  return (
    <p className="error" role="alert" data-testid="geometry-alert">
      <strong>Geometry check failed.</strong> {w.message}
    </p>
  );
}

/** The warnings with no alert of their own: the zone and road ones show in steps 1 and 2, the geometry one in step 3. */
const SHOWN_ELSEWHERE = new Set(['geometry-check-failed', 'no-road-edge', 'zone-partial', 'zone-outside']);

export function ResultWarnings({ result }: { result: SiteResult }) {
  const warnings = result.warnings.filter((w) => !SHOWN_ELSEWHERE.has(w.code));
  if (!warnings.length) return null;
  return (
    <ul className="warnings" data-testid="result-warnings">
      {warnings.map((w) => (
        <li key={w.message}>{w.message}</li>
      ))}
    </ul>
  );
}

/** `short` is the one-line answer; on a phone the strip over the map has it, so it is left out here. */
function EnvelopeRow({ env, short }: { env: Envelope; short: string | null }) {
  const id = TESTID[env.kind];
  return (
    <div className={`envelope-row${env.bands.length ? '' : ' empty'}`}>
      <div className="envelope-head">
        <span className="swatch" style={{ background: COLOURS[env.kind] }} />
        <span>{LABEL[env.kind]}</span>
      </div>
      {short !== null && (
        <div className="envelope-short" data-testid={`results-${id}`}>
          {short}
        </div>
      )}
      <div className="envelope-height" data-testid={`${id}-height`}>
        {heightText(env)}
      </div>
      {env.reason && (
        <p className="reason" data-testid={`${id}-reason`}>
          {env.reason}
        </p>
      )}
    </div>
  );
}

interface Props {
  result: SiteResult;
  /** Problems found before compute: missing road widths. */
  inputWarnings: string[];
  missingWidths?: number;
  compact?: boolean;
}

export default function EnvelopePanel({ result, inputWarnings, missingWidths = 0, compact = false }: Props) {
  const warnings = [
    ...inputWarnings,
    ...result.warnings.filter((w) => w.code !== 'geometry-check-failed').map((w) => w.message),
  ];
  const { ordinary, highRise } = result.envelope;
  return (
    <section>
      <h3>Allowed space</h3>
      <EnvelopeRow env={ordinary} short={compact ? null : ordinaryText(ordinary)} />
      <EnvelopeRow env={highRise} short={compact ? null : highRiseText(result, missingWidths)} />
      {warnings.length > 0 && (
        <ul className="warnings" data-testid="warnings">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
