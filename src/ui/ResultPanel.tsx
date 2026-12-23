// Step 3 of the panel, the result: the max floor area, designs A and B, and the rules behind them. On a phone the
// strip over the map (ResultsCard.tsx) has the numbers, so the sheet keeps the details only.
import { RULES, type RuleDef } from '../core/rules/data';
import type { SiteState, SiteStore } from '../state/store';
import DesignPanel from './DesignPanel';
import { DisclosureButton, DisclosureRegion, useSection } from './Disclosure';
import EnvelopePanel, { GeometryAlert, ResultWarnings } from './EnvelopePanel';
import { MaxGfa, Preview } from './ResultsCard';
import RulesPanel from './RulesPanel';
import SitePanel from './SitePanel';
import { StepHeading } from './StepHeading';

interface Props {
  state: SiteState;
  store: SiteStore;
  /** Road edges with no usable width, in words. */
  inputWarnings: string[];
  compact: boolean;
}

export default function ResultPanel({ state, store, inputWarnings, compact }: Props) {
  const rules = useSection('rules');
  const { result, computeError } = state;
  if (!result && !computeError) return null;
  const card = result !== null && !compact;
  return (
    <section className="step result-step" aria-label={card ? 'Key results' : 'Result'} data-testid={card ? 'results-card' : undefined}>
      <StepHeading n={3}>Result</StepHeading>
      {state.drawing && (
        <p className="stale-note" data-testid="results-old-plot">
          Result of the old plot. It changes when you finish the new one.
        </p>
      )}
      {computeError && (
        <p className="error" role="alert">
          The envelope could not be computed: {computeError}. Move a corner, or press Undo.
        </p>
      )}
      {result && (
        <>
          {!compact && (
            <>
              <Preview result={result} onRulesOn={() => store.setDisabledRules([])} />
              <GeometryAlert result={result} />
            </>
          )}
          <ResultWarnings result={result} />
          {!compact && (
            <p className="max-gfa">
              <span className="max-gfa-label">Max floor area</span>{' '}
              <span className="max-gfa-value" data-testid="results-max-gfa">
                <MaxGfa m2={result.maxGfaM2} />
              </span>
            </p>
          )}
          <DesignPanel
            designs={result.designs}
            type={state.type}
            selected={state.selectedDesign}
            floorsOverride={state.floorsOverride}
            onSelect={store.selectDesign}
            onFloors={store.setFloors}
            stale={state.designsStale}
            compact={compact}
          />
          <DisclosureButton section={rules} className="wide" title={`Zone, station, heights and ${ruleCount} rules with their clauses`}>
            Rules and allowed space
          </DisclosureButton>
          <DisclosureRegion section={rules}>
            <SitePanel zone={state.zone} station={state.station} dataLoaded={state.data !== null || state.dataError !== null} />
            <EnvelopePanel result={result} inputWarnings={inputWarnings} missingWidths={inputWarnings.length} compact={compact} />
            <RulesPanel rules={result.rules} disabledRules={state.disabledRules} onToggle={store.toggleRule} />
          </DisclosureRegion>
        </>
      )}
    </section>
  );
}

const ruleCount = Object.values<RuleDef>(RULES).length;
