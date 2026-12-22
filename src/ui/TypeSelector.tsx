import type { BuildingType } from '../core/types';

const TYPES: { id: BuildingType; label: string }[] = [
  { id: 'condo', label: 'Condo' },
  { id: 'hotel', label: 'Hotel' },
  { id: 'office', label: 'Office' },
];

interface Props {
  type: BuildingType;
  onChange(type: BuildingType): void;
}

export default function TypeSelector({ type, onChange }: Props) {
  return (
    <section>
      <h2 id="type-heading">Building type</h2>
      <div className="segmented" role="radiogroup" aria-labelledby="type-heading">
        {TYPES.map((t) => (
          <label key={t.id} className={type === t.id ? 'on' : undefined}>
            <input type="radio" name="building-type" checked={type === t.id} onChange={() => onChange(t.id)} />
            {t.label}
          </label>
        ))}
      </div>
    </section>
  );
}
