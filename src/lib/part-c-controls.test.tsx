import { beforeEach, describe, expect, it } from 'vitest';
import { computeTimelineResult, computeWhatIfResult } from '@/engine';
import { computePlanResult } from '@/engine/use-plan-result';
import { useChannelsWithMetrics, useMediaPlanStore } from '@/hooks/use-media-plan-store';
import { useMultiMonthStore } from '@/hooks/use-multi-month-store';
import {
  calculateConservativeAllocation,
  calculateExperimentalAllocation,
  calculateRoasBasedAllocation,
  calculateVisibilityAllocation,
} from '@/lib/distribution-logic';
import { setChannelAllocations } from '@/lib/media-plan/actions';
import { applyObservedCalibration, baselineLtvCurve } from '@/lib/ltv-model';
import { calculateDistribution } from '@/lib/multi-month/calc';
import { SELECTABLE_PATTERNS } from '@/lib/multi-month/defaults';
import { applyOnboardingPlan } from '@/lib/onboarding-apply';
import { optimizeBudget } from '@/lib/optimization-logic';
import { generatePlan } from '@/lib/plan-generator';
import { REGULATED_STRATEGIES, UNREGULATED_STRATEGIES, applyCategoryStrategy, applyChannelShares } from '@/lib/wizard-strategies';

// Part C: every control named in the brief is exercised here. Each test changes the control and
// checks that the figures move; a control that moved nothing was repaired or taken off the screen.
const plan = () => useMediaPlanStore.getState();
const totals = () => computePlanResult(plan()).totals;
const fingerprint = () => {
  const t = totals();
  return `${t.totalSpend.toFixed(2)}|${t.totalConversions.toFixed(4)}|${t.projectedRevenue.toFixed(2)}`;
};
const SANDBOX = { sandboxEnabled: false, selectedChannelIds: [], channelAdjustments: {}, groupAdjustments: { organic: 0, paid: 0, affiliate: 0, influencer: 0 } };
const lab = (over: Partial<{ churnRatePct: number; cpaShockPct: number; roasLiftPct: number; decayCurve: 'standard-linear' | 'front-loaded-dropoff' | 'stable-long-term-retention' }> = {}) =>
  computeWhatIfResult(plan(), { churnRatePct: 4.2, cpaShockPct: 0, roasLiftPct: 0, decayCurve: 'standard-linear', ...over }, SANDBOX);

const loadIgaming = () => {
  localStorage.clear();
  const generated = generatePlan({ industry: 'igaming', monthlyBudget: 50000 });
  applyOnboardingPlan({ vertical: 'igaming', subvertical: 'casino', budget: 50000, geos: [], generatedPlan: generated });
  useMediaPlanStore.getState().setGlobalMultipliers({ observedLtv: undefined } as never);
  useMediaPlanStore.getState().clearObservedLtv();
  useMultiMonthStore.setState({ planningMonths: 6, includeSoftLaunch: true, progressionPattern: 'flat', monthsCustomized: false });
  useMultiMonthStore.getState().generateMonths();
};

describe('C1 Budget Wizard strategies', () => {
  beforeEach(loadIgaming);
  const apply = (distribution: Record<string, number>) =>
    plan().setChannels(applyCategoryStrategy(plan().channels, distribution, plan().totalBudget));

  it('every general strategy gives a different plan (Conservative used to equal Balanced)', () => {
    const seen = new Map<string, string>();
    const start = plan().channels;
    for (const strategy of REGULATED_STRATEGIES) {
      plan().setChannels(start);
      apply(strategy.distribution);
      const print = fingerprint();
      expect(seen.has(print), `${strategy.name} equals ${seen.get(print)}`).toBe(false);
      seen.set(print, strategy.name);
    }
  });

  it('Conservative puts 60% of the budget on SEO / content, as a fee, and its traffic follows the fee', () => {
    const seoBefore = plan().channels.find((c) => c.category === 'SEO/Content')!;
    const perVisit = seoBefore.typeConfig.price / seoBefore.typeConfig.baselineMetrics.trafficPerUnit!;
    apply(REGULATED_STRATEGIES.find((s) => s.id === 'conservative')!.distribution);
    const result = computePlanResult(plan());
    const seo = result.channels.find((c) => c.category === 'SEO/Content')!;
    expect(seo.typeConfig.price).toBe(30000);
    expect(seo.metrics.spend).toBe(30000);
    expect(seo.typeConfig.price / seo.typeConfig.baselineMetrics.trafficPerUnit!).toBeCloseTo(perVisit, 9);
    expect(result.totals.totalSpend).toBeCloseTo(50000, 6);
    const share = (category: string) =>
      result.channels.filter((c) => c.category === category).reduce((s, c) => s + c.metrics.spend, 0) / 50000;
    expect(share('SEO/Content')).toBeCloseTo(0.6, 6);
    // To the euro: fees are whole amounts.
    expect(share('Paid Search')).toBeCloseTo(0.1, 4);
    expect(share('Affiliate')).toBeCloseTo(0.1, 4);
  });

  it('every vertical strategy changes the plan and differs from the others of its group', () => {
    const start = plan().channels;
    const base = fingerprint();
    for (const [group, strategies] of Object.entries(UNREGULATED_STRATEGIES)) {
      const prints = strategies.map((strategy) => {
        plan().setChannels(start);
        apply(strategy.distribution);
        return fingerprint();
      });
      prints.forEach((print, i) => expect(print, `${group}/${strategies[i].name} changes nothing`).not.toBe(base));
      expect(new Set(prints).size, `${group} has two strategies with the same result`).toBe(prints.length);
    }
  });
});

describe('C2 Timeline distribution curves', () => {
  it('every curve offered spreads the budget differently from every other', () => {
    const spreads = SELECTABLE_PATTERNS.map((pattern) => calculateDistribution(pattern, 350000, 7, { growthRate: 10 }).join(','));
    expect(new Set(spreads).size).toBe(SELECTABLE_PATTERNS.length);
    SELECTABLE_PATTERNS.forEach((pattern) =>
      expect(calculateDistribution(pattern, 350000, 7, { growthRate: 10 }).reduce((a, b) => a + b, 0)).toBe(350000)
    );
  });

  it('Linear and Custom spread exactly like Flat, which is why they are no longer offered', () => {
    const flat = calculateDistribution('flat', 350000, 7);
    expect(calculateDistribution('linear', 350000, 7)).toEqual(flat);
    expect(calculateDistribution('custom', 350000, 7)).toEqual(flat);
    expect(SELECTABLE_PATTERNS).not.toContain('linear');
    expect(SELECTABLE_PATTERNS).not.toContain('custom');
    expect(SELECTABLE_PATTERNS).toContain('flat');
  });

  it('choosing a curve changes the months of the Timeline', () => {
    loadIgaming();
    const budgets = () => computeTimelineResult(plan(), useMultiMonthStore.getState()).plan.months.map((m) => m.budget).join(',');
    const flat = budgets();
    for (const pattern of SELECTABLE_PATTERNS.filter((p) => p !== 'flat')) {
      useMultiMonthStore.getState().setProgressionPattern(pattern);
      useMultiMonthStore.getState().applyPattern();
      expect(budgets(), pattern).not.toBe(flat);
    }
  });
});

describe('C3 decay curve of the What-if lab', () => {
  it('iGaming: Front-Loaded Dropoff is only a faster churn (the churn stress at 1.35x), so the option is not shown', () => {
    loadIgaming();
    const frontLoaded = lab({ decayCurve: 'front-loaded-dropoff' });
    const stressed = lab({ churnRatePct: 4.2 * 1.35 });
    frontLoaded.customerValue.curve.forEach((point, i) =>
      expect(point.cumulativeLtvPerUser).toBeCloseTo(stressed.customerValue.curve[i].cumulativeLtvPerUser, 6)
    );
  });

  it('other industries: the three curves have different shapes, not just different speeds', () => {
    const curve = (decayCurve: 'standard-linear' | 'front-loaded-dropoff' | 'stable-long-term-retention') =>
      baselineLtvCurve({ playerValue: 200, blendedRoas: 2, churnRate: 0.042, decayCurve }).cumulative;
    const [standard, front, stable] = [curve('standard-linear'), curve('front-loaded-dropoff'), curve('stable-long-term-retention')];
    // Different month-12 values...
    expect(new Set([standard[11], front[11], stable[11]].map((v) => v.toFixed(4))).size).toBe(3);
    // ...and a different shape: front-loaded loses more early, so its ratio to standard changes over the year.
    const ratio = (m: number) => front[m] / standard[m];
    expect(Math.abs(ratio(2) - ratio(11))).toBeGreaterThan(0.001);
  });
});

describe('C6 Scenarios strategies and What-if stress buttons', () => {
  beforeEach(loadIgaming);

  it('each Smart Strategy re-allocates the plan, each in its own way', () => {
    const start = plan().channels;
    const base = fingerprint();
    const withMetrics = () => computePlanResult(plan()).channels as ReturnType<typeof useChannelsWithMetrics>;
    const strategies = {
      'Maximize ROAS': calculateRoasBasedAllocation,
      'Max Visibility': calculateVisibilityAllocation,
      'Secure / Safe': calculateConservativeAllocation,
    };
    const prints = Object.entries(strategies).map(([name, fn]) => {
      plan().setChannels(start);
      plan().setChannels(applyChannelShares(plan().channels, fn(withMetrics()), plan().totalBudget));
      const print = fingerprint();
      expect(print, `${name} changes nothing`).not.toBe(base);
      return print;
    });
    expect(new Set(prints).size).toBe(prints.length);
  });

  it('Secure / Safe really moves 70% of the budget to the fixed-fee channels', () => {
    plan().setChannels(applyChannelShares(plan().channels, calculateConservativeAllocation(computePlanResult(plan()).channels), plan().totalBudget));
    const result = computePlanResult(plan());
    const fixed = result.channels.filter((c) => c.buyingModel === 'RETAINER' || c.buyingModel === 'FLAT_FEE');
    expect(fixed.reduce((sum, c) => sum + c.metrics.spend, 0) / result.totals.totalSpend).toBeCloseTo(0.7, 3);
  });

  // Before: shares given to fixed-fee channels were ignored, so "Secure / Safe" (70% to fixed fees,
  // the rest evenly) and "Sandbox Mode" with nothing untested (everything evenly) both ended as an
  // even split of the variable budget. Sandbox Mode is no longer offered.
  it('why Sandbox Mode was removed: on a plan with no untested channel it was the same as Secure / Safe', () => {
    const channels = computePlanResult(plan()).channels;
    const viaAllocationsOnly = (fn: typeof calculateConservativeAllocation) => {
      plan().setChannels(setChannelAllocations(plan().channels, fn(channels)));
      return fingerprint();
    };
    const start = plan().channels;
    const safe = viaAllocationsOnly(calculateConservativeAllocation);
    plan().setChannels(start);
    const sandbox = viaAllocationsOnly(calculateExperimentalAllocation);
    expect(sandbox).toBe(safe);
  });

  it('Optimize Scenario moves budget once a target is set', () => {
    plan().setGlobalMultipliers({ cpaTarget: 120 });
    const result = optimizeBudget(computePlanResult(plan()).channels, plan().totalBudget, plan().globalMultipliers);
    expect(result.changes.boosted.length + result.changes.slashed.length).toBeGreaterThan(0);
    const before = fingerprint();
    plan().setChannels(result.channels);
    expect(fingerprint()).not.toBe(before);
  });

  it('What-if stress buttons: "churn" and "CPA +20%" change the lab, Reset brings it back', () => {
    const neutral = lab();
    const churn = lab({ churnRatePct: 6 });
    const cpa = lab({ cpaShockPct: 20 });
    const month12 = (r: ReturnType<typeof lab>) => r.customerValue.curve[11];
    expect(month12(churn).cumulativeLtvPerUser).toBeLessThan(month12(neutral).cumulativeLtvPerUser);
    expect(churn.customerValue.monthlyChurn).toBeGreaterThan(neutral.customerValue.monthlyChurn);
    expect(month12(cpa).ltvToCac!).toBeCloseTo(month12(neutral).ltvToCac! / 1.2, 6);
    expect(cpa.scenarios.active[1].ltvToCac!).toBeCloseTo(neutral.scenarios.active[1].ltvToCac! / 1.2, 6);
    expect(lab({ churnRatePct: 4.2, cpaShockPct: 0, roasLiftPct: 0 })).toEqual(neutral);
  });
});

describe('C7 calibration on observed M1 / M3 / M6 values', () => {
  beforeEach(loadIgaming);

  it('values within the lifetime total fit the curve and raise no warning', () => {
    const neutral = lab();
    const lifetime = neutral.customerValue.lifetimeValuePerCustomer!;
    plan().setObservedLtv('m1', lifetime * 0.3);
    const fitted = lab();
    expect(fitted.customerValue.isCalibrated).toBe(true);
    expect(fitted.customerValue.observedAboveLifetime).toBe(false);
    expect(fitted.customerValue.curve[0].cumulativeLtvPerUser).toBeCloseTo(lifetime * 0.3, 6);
  });

  it('values above the lifetime total: a warning, and no month of the cohort earns more than the total', () => {
    const neutral = lab();
    const lifetime = neutral.customerValue.lifetimeValuePerCustomer!;
    const cohortTotal = computePlanResult(plan()).totals.projectedRevenue;
    plan().setObservedLtv('m1', lifetime * 0.8);
    plan().setObservedLtv('m3', lifetime * 1.5);
    plan().setObservedLtv('m6', lifetime * 3);
    const result = lab();
    expect(result.customerValue.observedAboveLifetime).toBe(true);
    result.customerValue.curve.forEach((point) => {
      expect(point.cumulativeLtvPerUser).toBeLessThanOrEqual(lifetime + 1e-9);
      expect(point.cohortValue).toBeLessThanOrEqual(cohortTotal + 1e-6);
    });
    // Scenarios (Base) and the Overview curve are held at the cohort's lifetime total too.
    expect(result.scenarios.active[1].projectedCohortValue).toBeLessThanOrEqual(cohortTotal + 1e-6);
    const overview = computePlanResult(plan());
    overview.customerValue.curve.forEach((point) => expect(point.cohortValue).toBeLessThanOrEqual(cohortTotal + 1e-6));
    expect(overview.scenarios[1].projectedCohortValue).toBeLessThanOrEqual(cohortTotal + 1e-6);
  });

  it('the cap is the lifetime value; without one (other industries) the fit is left alone', () => {
    const baseline = Array.from({ length: 12 }, (_, i) => 10 * (i + 1));
    const observed = { m1: 50, m3: 200, m6: 400 };
    const free = applyObservedCalibration(baseline, observed);
    const capped = applyObservedCalibration(baseline, observed, 150);
    expect(free.exceedsLifetime).toBe(false);
    expect(Math.max(...free.cumulative)).toBeGreaterThan(150);
    expect(capped.exceedsLifetime).toBe(true);
    expect(Math.max(...capped.cumulative)).toBe(150);
    expect(capped.multiplier).toBeLessThanOrEqual(1);
  });
});
