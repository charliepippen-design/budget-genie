import { beforeEach, describe, expect, it } from 'vitest';
import { computeWhatIfResult } from '@/engine';
import { useMediaPlanStore } from '@/hooks/use-media-plan-store';
import { applyOnboardingPlan } from '@/lib/onboarding-apply';
import { generatePlan } from '@/lib/plan-generator';
import { CHURN_STRESS_NEUTRAL_PCT, churnStressMultiplier } from './churn-stress';

// The lab's badge used to read "Churn 4.2%/mo" whatever the plan's retention. It now shows the
// churn the value curve runs on, and the slider says what it is: a stress relative to the plan.
const SANDBOX = { sandboxEnabled: false, selectedChannelIds: [], channelAdjustments: {}, groupAdjustments: { organic: 0, paid: 0, affiliate: 0, influencer: 0 } };
const lab = (churnRatePct: number) =>
  computeWhatIfResult(useMediaPlanStore.getState(), { churnRatePct, cpaShockPct: 0, roasLiftPct: 0, decayCurve: 'standard-linear' }, SANDBOX);

describe('What-if churn', () => {
  beforeEach(() => {
    localStorage.clear();
    const plan = generatePlan({ industry: 'igaming', monthlyBudget: 50000 });
    applyOnboardingPlan({ vertical: 'igaming', subvertical: 'casino', budget: 50000, geos: [], generatedPlan: plan });
  });

  it('the neutral slider position is 1.00x and the churn used is 1 - retention', () => {
    expect(churnStressMultiplier(CHURN_STRESS_NEUTRAL_PCT)).toBe(1);
    useMediaPlanStore.getState().setGlobalMultipliers({ retentionRate: 0.55 });
    expect(lab(CHURN_STRESS_NEUTRAL_PCT).customerValue.monthlyChurn).toBeCloseTo(0.45, 9);
  });

  it('the churn used follows the retention rate in Assumptions', () => {
    useMediaPlanStore.getState().setGlobalMultipliers({ retentionRate: 0.7 });
    expect(lab(CHURN_STRESS_NEUTRAL_PCT).customerValue.monthlyChurn).toBeCloseTo(0.3, 9);
    useMediaPlanStore.getState().setGlobalMultipliers({ retentionRate: 0.4 });
    expect(lab(CHURN_STRESS_NEUTRAL_PCT).customerValue.monthlyChurn).toBeCloseTo(0.6, 9);
  });

  it('2.00x on the slider: players leave twice as fast (retention r becomes r squared)', () => {
    useMediaPlanStore.getState().setGlobalMultipliers({ retentionRate: 0.55 });
    const stressed = lab(CHURN_STRESS_NEUTRAL_PCT * 2);
    expect(churnStressMultiplier(CHURN_STRESS_NEUTRAL_PCT * 2)).toBe(2);
    expect(stressed.customerValue.monthlyChurn).toBeCloseTo(1 - 0.55 ** 2, 9);
    expect(stressed.customerValue.monthlyChurn).toBeGreaterThan(lab(CHURN_STRESS_NEUTRAL_PCT).customerValue.monthlyChurn);
  });

  it('other industries: the slider is the monthly churn rate itself', () => {
    useMediaPlanStore.getState().applyGeneratedPlan(generatePlan({ industry: 'ecommerce', monthlyBudget: 40000 }));
    useMediaPlanStore.setState({ onboardingVertical: 'ecommerce' });
    expect(lab(6).customerValue.monthlyChurn).toBeCloseTo(0.06, 9);
  });
});
