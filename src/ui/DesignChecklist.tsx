import { memo } from 'react';
import type { CheckItem, CheckStatus, DesignId } from '../core/types';
import { area, far, valueWithUnit } from './format';

const STATUS: Record<CheckStatus, string> = { pass: 'Pass', fail: 'Fail', info: 'Info' };

/** Areas and FAR as on the card (format.ts); lengths and shares to two decimals. */
function show(x: number, unit: string): string {
  if (unit === ': 1') return far(x);
  if (unit === 'm²') return area(x);
  return valueWithUnit(Math.round(x * 100) / 100, unit);
}

/**
 * "3.84 : 1 ≤ 8 : 1" where the relation holds; a failed item names what is required, which the measured value
 * breaks; one that passes by an exception is over the limit, and says that; an unmeasured one says so.
 */
function values({ measured, limit, unit, op, status, byException }: CheckItem): string {
  if (measured === null) return limit === null ? 'Not measured' : `Not measured · required ${show(limit, unit)}`;
  if (limit === null || op === null) return show(measured, unit);
  if (byException) return `${show(measured, unit)} · over ${show(limit, unit)}, allowed by an exception`;
  if (status === 'fail') return `${show(measured, unit)} · required ${op} ${show(limit, unit)}`;
  return `${show(measured, unit)} ${op} ${show(limit, unit)}`;
}

/** Both designs' lists stay mounted: one is drawn again only when its design changed, so a corner drag stays quick. */
export default memo(DesignChecklist);

function DesignChecklist({ id, items }: { id: DesignId; items: CheckItem[] }) {
  return (
    <ul className="checks" aria-label={`Design ${id} checklist`}>
      {items.map((c) => (
        <li key={c.id} className={`check ${c.status}`} data-testid={`check-${id}-${c.id}`} data-status={c.status}>
          <div className="check-head">
            <span>{c.label}</span>
            <span className="badge">{STATUS[c.status]}</span>
          </div>
          <div className="check-value">{values(c)}</div>
          <div className="rule-source">
            {c.doc}, {c.clause}
          </div>
          <p className="check-note">{c.note}</p>
        </li>
      ))}
    </ul>
  );
}
