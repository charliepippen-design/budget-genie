import { beforeEach, describe, expect, it } from 'vitest';
import { useMediaPlanStore, computePlanSnapshot } from '@/hooks/use-media-plan-store';
import { calculateMonthMetrics, calculatePlanMetrics, toMonthValue, useMultiMonthStore } from '@/hooks/use-multi-month-store';
import { DEFAULT_IGAMING_REVENUE_INPUTS } from '@/lib/igaming-revenue-model';
import { generatePlan } from '@/lib/plan-generator';
import { computeTimelineResult, getEngine, selectEngineInput } from '@/engine';
import { applyOnboardingPlan } from '@/lib/onboarding-apply';

describe('multi-month follows the main plan', () => {
  beforeEach(() => {
    useMediaPlanStore.getState().applyGeneratedPlan(generatePlan({ industry: 'ecommerce', monthlyBudget: 40000 }));
    useMultiMonthStore.setState({ planningMonths: 3, includeSoftLaunch: false, progressionPattern: 'flat' as never });
  });

  it('total budget is monthly budget × months, with the plan channels', () => {
    useMultiMonthStore.getState().generateMonths();
    const { months } = useMultiMonthStore.getState();
    expect(months).toHaveLength(3);
    const total = months.reduce((s, m) => s + m.budget, 0);
    expect(total).toBeCloseTo(useMediaPlanStore.getState().totalBudget * 3, -1);
    const planIds = useMediaPlanStore.getState().channels.map((c) => c.id).sort();
    expect(months[0].channels.map((c) => c.channelId).sort()).toEqual(planIds);
  });

  it('a month at the plan budget reproduces the dashboard conversions and revenue', () => {
    const plan = useMediaPlanStore.getState();
    useMultiMonthStore.getState().generateMonths(plan.totalBudget * 3);
    const month = { ...useMultiMonthStore.getState().months[0], budget: plan.totalBudget };
    const m = calculateMonthMetrics(month, useMultiMonthStore.getState().globalSettings);
    const snap = computePlanSnapshot(plan).blended;
    expect(m.totalConversions).toBeCloseTo(snap.totalConversions, -1);
    expect(m.revenue).toBeCloseTo(snap.projectedRevenue, -2);
  });

  it('iGaming Net P/L is earned on NGR; other industries on revenue', () => {
    useMultiMonthStore.getState().generateMonths();
    const { months, globalSettings } = useMultiMonthStore.getState();
    const plain = calculatePlanMetrics(months, globalSettings);
    plain.months.forEach((m) => {
      expect(m.netProfit).toBeCloseTo(m.revenue! * 0.85 - m.totalSpend!, 2);
    });

    const withNgr = calculatePlanMetrics(months, globalSettings, {
      ...DEFAULT_IGAMING_REVENUE_INPUTS,
      playerValue: 200,
    });
    withNgr.months.forEach((m) => {
      expect(m.netProfit).toBeCloseTo(m.ngr! * 0.85 - m.totalSpend!, 2);
      expect(m.netProfit).not.toBeCloseTo(m.revenue! * 0.85 - m.totalSpend!, 0);
    });
    const sum = withNgr.months.reduce((s, m) => s + m.netProfit!, 0);
    expect(withNgr.totals.netProfit).toBeCloseTo(sum, 2);
    expect(withNgr.totals.endingCumulativeProfit).toBeCloseTo(sum, 2);
  });

  it('month values use local time', () => {
    expect(toMonthValue(new Date(2027, 0, 1))).toBe('2027-01');
  });
});

// The Timeline used to count zero conversions for RevShare and Hybrid deals (they have no clicks)
// and to compute months from a copy of the plan's channels frozen when the months were built.
// Month 1 at the plan budget must be the Overview's month: same FTDs, same lifetime value, same NGR.
describe('Timeline month 1 is the Overview month (iGaming)', () => {
  const overview = () => getEngine().compute(selectEngineInput(useMediaPlanStore.getState()));
  const timeline = () => computeTimelineResult(useMediaPlanStore.getState(), useMultiMonthStore.getState()).plan;
  const expectMonthOneIsOverview = () => {
    const o = overview();
    const m = timeline().months[0];
    expect(Math.round(m.conversions)).toBe(Math.round(o.totals.totalConversions));
    expect(Math.round(m.revenue)).toBe(Math.round(o.totals.projectedRevenue));
    expect(Math.round(m.revenueModel!.ngr)).toBe(Math.round(o.revenueModelMonth!.ngr));
    expect(m.conversions).toBeCloseTo(o.totals.totalConversions, 6);
    expect(m.revenue).toBeCloseTo(o.totals.projectedRevenue, 6);
    expect(m.revenueModel!.ngr).toBeCloseTo(o.revenueModelMonth!.ngr, 6);
    return o;
  };

  beforeEach(() => {
    localStorage.clear();
    const plan = generatePlan({ industry: 'igaming', monthlyBudget: 50000 });
    applyOnboardingPlan({ vertical: 'igaming', subvertical: 'casino', budget: 50000, geos: [], generatedPlan: plan });
    useMediaPlanStore.getState().setGlobalMultipliers({ retentionRate: 0.55 });
    useMultiMonthStore.setState({ planningMonths: 6, includeSoftLaunch: true, progressionPattern: 'linear', monthsCustomized: false });
    useMultiMonthStore.getState().generateMonths();
  });

  it('50,000 a month, Tier 1 at 100%, retention 0.55: conversions, value and NGR match to the unit', () => {
    const o = expectMonthOneIsOverview();
    // The plan has a Hybrid deal: its FTDs are part of both figures.
    const hybrid = o.channels.find((c) => c.buyingModel === 'HYBRID')!;
    expect(hybrid.metrics.conversions).toBeGreaterThan(1);
    expect(Math.round(o.totals.totalConversions)).toBe(299);
  });

  it('still matches after Markets and Assumptions change, without rebuilding the months', () => {
    const stored = JSON.stringify(useMultiMonthStore.getState().months);
    useMediaPlanStore.setState({
      activeTiers: { tier1: 40, tier2: 35, tier3: 25 },
      geoOverrides: { Germany: { cpa: 90, ltv: 240 } },
    });
    useMediaPlanStore.getState().setGlobalMultipliers({ ctrBump: 0.3, retentionRate: 0.7 });
    expect(JSON.stringify(useMultiMonthStore.getState().months)).toBe(stored);
    expectMonthOneIsOverview();
  });

  it('a plan with a RevShare deal counts its conversions too', () => {
    const channels = useMediaPlanStore.getState().channels.map((c) =>
      c.buyingModel === 'CPA'
        ? { ...c, buyingModel: 'REV_SHARE' as const, typeConfig: { ...c.typeConfig, buyingModel: 'REV_SHARE' as const, secondaryPrice: 35 } }
        : c
    );
    useMediaPlanStore.setState({ channels });
    expect(overview().channels.find((c) => c.buyingModel === 'REV_SHARE')!.metrics.conversions).toBeGreaterThan(1);
    expectMonthOneIsOverview();
  });

  it('a month whose channels the user edited keeps its own figures', () => {
    const { months, updateMonthChannel } = useMultiMonthStore.getState();
    updateMonthChannel(months[1].id, months[1].channels[0].channelId, { allocationPct: months[1].channels[0].allocationPct / 2 });
    const before = timeline().months[1];
    useMediaPlanStore.setState({ activeTiers: { tier1: 0, tier2: 0, tier3: 100 } });
    const after = timeline().months[1];
    expect(after.conversions).toBe(before.conversions);
    expect(after.revenue).toBe(before.revenue);
    expectMonthOneIsOverview();
  });
});
