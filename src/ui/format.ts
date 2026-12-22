export const oneDecimal = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 1 });
export const whole = (x: number) => Math.round(x).toLocaleString('en-US');
export const m2 = (x: number) => `${whole(x)} m²`;

/** A rule value with its unit: "8: 1", "30% of the plot", "6 m", or a dash when there is no value. */
export function valueWithUnit(value: number | string | null, unit: string): string {
  if (value === null || value === '') return '—';
  const v = typeof value === 'number' ? value.toLocaleString('en-US') : value;
  if (!unit) return v;
  return /^[:%]/.test(unit) ? `${v}${unit}` : `${v} ${unit}`;
}
