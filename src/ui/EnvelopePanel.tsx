import type { Envelope, EnvelopeKind, SiteResult } from '../core/types';
import { COLOURS } from '../map/colours';
import { m2, oneDecimal } from './format';

export type EnvelopeVisibility = Record<EnvelopeKind, boolean>;

interface Props {
  result: SiteResult | null;
  computeError: string | null;
  /** Problems found before compute: missing road widths, site data that did not load. */
  inputWarnings: string[];
  show: EnvelopeVisibility;
  onShow(kind: EnvelopeKind, visible: boolean): void;
}

const LABEL: Record<EnvelopeKind, string> = {
  ordinary: 'Ordinary building (under 23 m)',
  highRise: 'High-rise building (23 m and up)',
};

const TESTID: Record<EnvelopeKind, string> = { ordinary: 'ordinary', highRise: 'highrise' };

function heightText(env: Envelope): string {
  if (!env.bands.length) return 'Nothing buildable';
  const steps = env.bands.length === 1 ? '1 step' : `${env.bands.length} steps`;
  return `Up to ${oneDecimal(env.maxHeightM)} m · ${steps} · ${m2(env.bands[0].areaM2)} at ground`;
}

function EnvelopeRow({ env, show, onShow }: { env: Envelope; show: boolean; onShow(v: boolean): void }) {
  const id = TESTID[env.kind];
  return (
    <div className={`envelope-row${env.bands.length ? '' : ' empty'}`}>
      <label className="legend-toggle">
        <input
          type="checkbox"
          checked={show}
          onChange={(e) => onShow(e.target.checked)}
          aria-label={`Show the ${env.kind === 'ordinary' ? 'ordinary' : 'high-rise'} envelope`}
        />
        <span className="swatch" style={{ background: COLOURS[env.kind] }} />
        {LABEL[env.kind]}
      </label>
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

export default function EnvelopePanel({ result, computeError, inputWarnings, show, onShow }: Props) {
  const warnings = [...inputWarnings, ...(result?.warnings.map((w) => w.message) ?? [])];
  return (
    <section>
      <h2>Envelope</h2>
      {computeError && <p className="error">The envelope could not be computed: {computeError}</p>}
      {result && (
        <>
          <dl>
            <dt>Max floor area</dt>
            <dd data-testid="max-gfa">{m2(result.maxGfaM2)} (FAR 8)</dd>
          </dl>
          <EnvelopeRow env={result.envelope.ordinary} show={show.ordinary} onShow={(v) => onShow('ordinary', v)} />
          <EnvelopeRow env={result.envelope.highRise} show={show.highRise} onShow={(v) => onShow('highRise', v)} />
        </>
      )}
      {warnings.length > 0 && (
        <ul className="warnings" data-testid="warnings">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <div className="legend">
        <span>
          <span className="swatch" style={{ background: COLOURS.building }} /> Building, height from data
        </span>
        <span>
          <span className="swatch light" /> Building, height estimated
        </span>
        <span>
          <span className="swatch line" style={{ borderColor: COLOURS.zone }} /> Zone ย.10-7
        </span>
        <span>
          <span className="swatch" style={{ background: COLOURS.roadEdge }} /> Road edge
        </span>
      </div>
    </section>
  );
}
