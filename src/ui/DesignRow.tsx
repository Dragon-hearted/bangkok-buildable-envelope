// One design in the result: its name and key numbers (a click shows it on the map) and, in words, whether it passes.
import type { ReactNode } from 'react';
import type { Design } from '../core/types';
import { area, checksFail, far, oneDecimal } from './format';

/** What the design is now, not what it was meant to be: a cap can keep B low, and floors can push A up. */
export function title(d: Design): string {
  if (!d.floorCount) return `${d.id} · Nothing buildable`;
  if (d.highRise) return `${d.id} · High-rise`;
  return d.id === 'A' ? 'A · Low-rise' : 'B · Not a high-rise (under 23 m)';
}

export function verdict(d: Design): { text: string; kind: 'pass' | 'fail' | 'none' } {
  const failing = d.checklist.filter((c) => c.status === 'fail').length;
  if (!d.floorCount) return { text: 'nothing to check', kind: 'none' };
  return failing ? { text: checksFail(failing), kind: 'fail' } : { text: 'all checks pass', kind: 'pass' };
}

/** "8 floors · 22.8 m" */
export function size(d: Design): string {
  return `${d.floorCount} floor${d.floorCount === 1 ? '' : 's'} · ${oneDecimal(d.heightM)} m`;
}

interface Props {
  design: Design;
  on: boolean;
  onSelect(): void;
  /** The button that opens the design's details (desktop). Without it the row says the verdict itself (the phone strip). */
  children?: ReactNode;
}

export default function DesignRow({ design: d, on, onSelect, children }: Props) {
  const v = verdict(d);
  const floors = size(d);
  return (
    <div className={`result-design${on ? ' on' : ''}`} data-testid={`results-design-${d.id}`}>
      <button
        type="button"
        className="rd-select"
        aria-pressed={on}
        title={on ? 'This design is on the map' : 'Show this design on the map'}
        onClick={onSelect}
      >
        <span className="rd-title">{title(d)}</span>{' '}
        {children ? (
          <>
            <span className="rd-numbers">{floors}</span> <span className="rd-numbers">{area(d.gfaM2)}</span>
          </>
        ) : (
          <>
            <span className={`rd-verdict ${v.kind}`}>{v.text}</span>{' '}
            <span className="rd-numbers">
              {floors} · {area(d.gfaM2)} · FAR {far(d.far)}
            </span>
          </>
        )}
      </button>
      {children}
    </div>
  );
}
