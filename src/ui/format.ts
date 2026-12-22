// Number formats, one rule everywhere: areas in m² with one decimal, FAR with two decimals as "x.xx : 1".
export const oneDecimal = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 1 });
export const whole = (x: number) => Math.round(x).toLocaleString('en-US');

/** "12,240.3 m²": one decimal, so a floor table can add up to the GFA as printed. */
export const area = (x: number) =>
  `${x.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m²`;

/** "6.80 : 1" */
export const far = (x: number) => `${x.toFixed(2)} : 1`;
/** "1 check fails", "2 checks fail". */
export const checksFail = (n: number) => `${n} check${n === 1 ? ' fails' : 's fail'}`;

/** A rule value with its unit: "8 : 1", "30% of the plot", "6 m", or a dash when there is no value. */
export function valueWithUnit(value: number | string | null, unit: string): string {
  if (value === null || value === '') return '—';
  const v = typeof value === 'number' ? value.toLocaleString('en-US') : value;
  if (!unit) return v;
  return unit.startsWith('%') ? `${v}${unit}` : `${v} ${unit}`;
}
