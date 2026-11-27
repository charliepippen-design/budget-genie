import { beforeEach, describe, expect, it } from 'vitest';
import { computeTimelineResult, computeWhatIfResult, getEngine, selectEngineInput } from '@/engine';
import { useMediaPlanStore } from '@/hooks/use-media-plan-store';
import { useMultiMonthStore } from '@/hooks/use-multi-month-store';
import { applyOnboardingPlan } from '@/lib/onboarding-apply';
import { generatePlan } from '@/lib/plan-generator';
import { channelMixValue } from '@/lib/value-derivation';

// Every input the user can now edit must move the Overview, month 1 of the Timeline and the
// What-if lab together: the three screens read the same plan.
const CONTROLS = { churnRatePct: 4.2, cpaShockPct: 0, roasLiftPct: 0, decayCurve: 'standard-linear' as const };
const SANDBOX = { sandboxEnabled: false, selectedChannelIds: [], channelAdjustments: {}, groupAdjustments: { organic: 0, paid: 0, affiliate: 0, influencer: 0 } };

const plan = () => useMediaPlanStore.getState();
const read = () => {
  const overview = getEngine().compute(selectEngineInput(plan()));
  const month1 = computeTimelineResult(plan(), useMultiMonthStore.getState()).plan.months[0];
  const whatIf = computeWhatIfResult(plan(), CONTROLS, SANDBOX);
  return { overview, month1, whatIf };
};
/** The three screens agree; returns the Overview figures to compare before and after a change. */
const expectCoherent = () => {
  const { overview, month1, whatIf } = read();
  const { totalConversions, projectedRevenue, blendedRoas } = overview.totals;
  expect(month1.conversions).toBeCloseTo(totalConversions, 6);
  expect(month1.revenue).toBeCloseTo(projectedRevenue, 4);
  expect(month1.revenueModel!.ngr).toBeCloseTo(overview.revenueModelMonth!.ngr, 4);
  expect(whatIf.baseline.totalConversions).toBeCloseTo(totalConversions, 6);
  expect(whatIf.baseline.projectedRevenue).toBeCloseTo(projectedRevenue, 4);
  // Base scenario at the default stress: the plan's own cohort value, on the Overview and in the lab.
  expect(overview.scenarios[1].projectedCohortValue).toBeCloseTo(projectedRevenue, 4);
  expect(whatIf.scenarios.baseline[1].projectedCohortValue).toBeCloseTo(projectedRevenue, 4);
  return { totalConversions, projectedRevenue, blendedRoas, ngr: overview.revenueModelMonth!.ngr, netProfit: month1.netProfit };
};

describe('editable inputs move Overview, Timeline month 1 and What-if together', () => {
  beforeEach(() => {
    localStorage.clear();
    const generated = generatePlan({ industry: 'igaming', monthlyBudget: 50000 });
    applyOnboardingPlan({ vertical: 'igaming', subvertical: 'casino', budget: 50000, geos: [], generatedPlan: generated });
    useMultiMonthStore.setState({ planningMonths: 6, includeSoftLaunch: true, progressionPattern: 'linear', monthsCustomized: false });
    useMultiMonthStore.getState().generateMonths();
  });

  it.each(['CPM', 'CPC', 'CPA', 'FLAT_FEE', 'RETAINER', 'HYBRID'] as const)(
    'value per FTD of a %s channel',
    (model) => {
      const before = expectCoherent();
      const channel = plan().channels.find((c) => c.buyingModel === model)!;
      const value = channel.typeConfig.baselineMetrics.aov!;
      plan().updateChannelConfigField(channel.id, 'baselineMetrics', { aov: value * 2 });
      const after = expectCoherent();
      expect(after.projectedRevenue).toBeGreaterThan(before.projectedRevenue);
      expect(after.ngr).toBeGreaterThan(before.ngr);
      // Only a deal that pays a share of the value changes its number of FTDs.
      if (model === 'HYBRID') expect(after.totalConversions).toBeLessThan(before.totalConversions);
      else expect(after.totalConversions).toBeCloseTo(before.totalConversions, 6);
    }
  );

  it('Lifetime NGR per FTD in Assumptions: the FTD-weighted channel average becomes the value typed', () => {
    const before = expectCoherent();
    const ratios = () => {
      const values = plan().channels.map((c) => c.typeConfig.baselineMetrics.aov!);
      return values.map((v) => v / values[0]);
    };
    const shape = ratios();
    const mixBefore = channelMixValue(plan())!;

    expect(plan().setValuePerConversion(300)).toBe(true);
    expect(channelMixValue(plan())!).toBeCloseTo(300, 6);
    // Relative differences between channels are kept.
    ratios().forEach((r, i) => expect(r).toBeCloseTo(shape[i], 9));
    const after = expectCoherent();
    expect(after.projectedRevenue / after.totalConversions).toBeCloseTo(300, 6);
    expect(Math.sign(after.projectedRevenue - before.projectedRevenue)).toBe(Math.sign(300 - mixBefore));

    // Typing the value back restores the plan.
    plan().setValuePerConversion(mixBefore);
    const restored = expectCoherent();
    expect(restored.projectedRevenue).toBeCloseTo(before.projectedRevenue, 3);
    expect(restored.totalConversions).toBeCloseTo(before.totalConversions, 6);
  });

  it('Lifetime NGR per FTD: with the market factor the plan value is the typed value x the factor', () => {
    useMediaPlanStore.setState({ activeTiers: { tier1: 40, tier2: 35, tier3: 25 } });
    plan().setValuePerConversion(200);
    const { overview } = read();
    const factor = overview.totals.projectedRevenue / overview.totals.totalConversions / 200;
    expect(channelMixValue(plan())!).toBeCloseTo(200, 6);
    expect(factor).toBeGreaterThan(0.5);
    expect(factor).toBeLessThan(1);
    expectCoherent();
  });

  it('Lifetime NGR per FTD rejects zero, negative and non-numbers and leaves the plan alone', () => {
    const channels = plan().channels;
    [0, -5, Number.NaN, Number.POSITIVE_INFINITY].forEach((bad) => expect(plan().setValuePerConversion(bad)).toBe(false));
    expect(plan().channels).toBe(channels);
  });

  it('Timeline operating costs: default 15%, editable, and they only move the Timeline profit', () => {
    const before = expectCoherent();
    const month = () => computeTimelineResult(plan(), useMultiMonthStore.getState()).plan.months[0];
    expect(month().operatingCosts).toBeCloseTo(before.ngr * 0.15, 6);

    useMultiMonthStore.getState().setGlobalSettings({ operatingCostRate: 0.3 });
    const after = expectCoherent();
    expect(month().operatingCosts).toBeCloseTo(after.ngr * 0.3, 6);
    expect(after.netProfit).toBeCloseTo(before.netProfit - before.ngr * 0.15, 4);
    expect(after.projectedRevenue).toBe(before.projectedRevenue);

    useMultiMonthStore.getState().setGlobalSettings({ operatingCostRate: 0 });
    expect(month().operatingCosts).toBe(0);
  });

  it('a timeline saved before the operating-cost field existed keeps 15%', () => {
    const { operatingCostRate: _dropped, ...legacy } = useMultiMonthStore.getState().globalSettings;
    useMultiMonthStore.setState({ globalSettings: legacy });
    const { overview, month1 } = read();
    expect(month1.operatingCosts).toBeCloseTo(overview.revenueModelMonth!.ngr * 0.15, 6);
  });
});
