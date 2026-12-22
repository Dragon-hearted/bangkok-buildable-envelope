import { RULES, type RuleDef, type RuleId } from '../core/rules/data';
import type { Applies, RuleResult } from '../core/types';
import { valueWithUnit } from './format';

const APPLIES: Record<Applies, string> = { yes: 'Applies', no: 'Does not apply', info: 'Info' };

interface Props {
  rules: RuleResult[];
  /** The switches follow the input, not the result, so they move at once. */
  disabledRules: RuleId[];
  onToggle(id: RuleId): void;
}

const switchable = (id: RuleId) => Boolean((RULES[id] as RuleDef).switchable);

export default function RulesPanel({ rules, disabledRules, onToggle }: Props) {
  return (
    <section>
      <h2>Rules</h2>
      <p className="hint">Switch a rule off to preview the envelope without it. The preview is not a legal option.</p>
      <ul className="rules">
        {rules.map((r) => (
          <li key={r.id} className={`rule applies-${r.applies}${r.disabled ? ' off' : ''}`} data-testid={`rule-${r.id}`}>
            <div className="rule-head">
              <span className="rule-name">{r.nameEn}</span>
              <span className={`badge ${r.disabled ? 'off' : r.applies}`}>{r.disabled ? 'Off in preview' : APPLIES[r.applies]}</span>
            </div>
            <div className="rule-th" lang="th">
              {r.nameTh}
            </div>
            <div className="rule-value" data-testid={`rule-value-${r.id}`}>
              {valueWithUnit(r.value, r.unit)}
            </div>
            <div className="rule-source">
              {r.doc}, {r.clause}
              {r.confidence === 'secondary' && <span className="muted"> (secondary source)</span>}
            </div>
            <p className="rule-reason">{r.reason}</p>
            {switchable(r.id) && (
              <label className="switch">
                <input
                  type="checkbox"
                  checked={disabledRules.includes(r.id)}
                  onChange={() => onToggle(r.id)}
                  aria-label={`Preview without: ${r.nameEn}`}
                />
                Preview without this rule
              </label>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
