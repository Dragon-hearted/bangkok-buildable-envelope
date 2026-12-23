import { memo } from 'react';
import type { DesignFloor, DesignId } from '../core/types';
import { area, oneDecimal } from './format';

const tenths = (x: number) => Math.round(x * 10) / 10;

export default memo(DesignFloorTable);

function DesignFloorTable({ id, floors, gfaM2 }: { id: DesignId; floors: DesignFloor[]; gfaM2: number }) {
  // Each row is the step of the rounded running total, so the printed rows add up to the printed total.
  let sum = 0;
  const rows = floors.map((f) => {
    const before = tenths(sum);
    sum += f.areaM2;
    return { ...f, shownM2: tenths(sum) - before };
  });
  return (
    <details className="floor-table">
      <summary>Floor table ({floors.length})</summary>
      <table data-testid={`design-${id}-floor-table`}>
        <thead>
          <tr>
            <th>Floor</th>
            <th>Base</th>
            <th>Top</th>
            <th>Area</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((f) => (
            <tr key={f.index} className={f.beyondEnvelope ? 'beyond' : undefined}>
              <td>
                {f.index + 1}
                {f.beyondEnvelope && <span className="beyond-mark"> beyond envelope</span>}
              </td>
              <td>{oneDecimal(f.baseM)} m</td>
              <td>{oneDecimal(f.topM)} m</td>
              <td data-testid="floor-area">{area(f.shownM2)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={3}>Total</th>
            <td data-testid={`design-${id}-floor-total`}>{area(gfaM2)}</td>
          </tr>
        </tfoot>
      </table>
    </details>
  );
}
