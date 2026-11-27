import { computePlanResult } from '@/engine/use-plan-result';
import { stateFromPreset } from '@/lib/media-plan/actions';
import type { Preset } from '@/lib/media-plan/types';
import type { Vertical } from '@/lib/vertical-presets';

/** The headline figures of one saved scenario, computed by the active engine. */
export interface ScenarioFigures {
  name: string;
  budget: number;
  conversions: number;
  costPerConversion: number | null;
  lifetimeRoas: number;
  /** Month-1 value minus spend; null when the plan has nothing to compute it from. */
  netPerMonth: number | null;
  /** First month in which one customer's cumulative value covers their cost; null when never. */
  paybackMonth: number | null;
}

/** Figures of each saved scenario, in the order they were saved, for the plan's industry. */
export function compareSavedScenarios(presets: Preset[], vertical: Vertical | null): ScenarioFigures[] {
  return presets.map((preset) => {
    const result = computePlanResult({ ...stateFromPreset(preset), onboardingVertical: vertical });
    return {
      name: preset.name,
      budget: preset.totalBudget,
      conversions: result.totals.totalConversions,
      costPerConversion: result.totals.blendedCpa,
      lifetimeRoas: result.roas.lifetime,
      netPerMonth: result.economics.computable ? result.economics.netValuePerMonth : null,
      paybackMonth: result.customerValue.paybackMonth,
    };
  });
}

/** How many saved scenarios the comparison needs before it shows anything. */
export const MIN_SCENARIOS_TO_COMPARE = 2;
