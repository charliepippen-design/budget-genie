import { describe, expect, it } from 'vitest';
import { computePlanResult } from '@/engine';
import type { EngineSource } from '@/engine/input';
import { DEFAULT_MULTIPLIERS } from './defaults';
import { MEDIA_PLAN_STORE_VERSION, mergeMediaPlan, migrateMediaPlan } from './persistence';
import type { ChannelData, GlobalMultipliers } from './types';

// Player value changed meaning for the monthly figures only (lifetime NGR per FTD, 2026-11-26).
// A plan saved before the change stores the same number, which was already its lifetime value
// for ROAS and projected value, so it is loaded as it is: no conversion, no new schema version.
// Margin and turnover stay in the saved data (nothing is dropped) and no longer move any figure.

const channel: ChannelData = {
  id: 'cpa',
  name: 'Affiliates CPA',
  category: 'Affiliate',
  allocationPct: 100,
  family: 'affiliate',
  buyingModel: 'CPA',
  typeConfig: { family: 'affiliate', buyingModel: 'CPA', price: 150, baselineMetrics: {} },
  tier: 'scalable',
  maxSpendLimit: 0,
  locked: false,
  isActive: true,
};

const savedMultipliers: GlobalMultipliers = {
  ...DEFAULT_MULTIPLIERS,
  playerValue: 200,
  retentionRate: 0.45,
  turnoverRate: 8,
  margin: 0.035,
  bonusRate: 0.35,
};

const plan = (globalMultipliers: GlobalMultipliers): EngineSource => ({
  totalBudget: 30000,
  channels: [channel],
  globalMultipliers,
  activeTiers: { tier1: 100, tier2: 0, tier3: 0 },
  activeGeos: [],
  geoOverrides: {},
  onboardingVertical: 'igaming',
  observedLtv: { m1: null, m3: null, m6: null },
});

describe('plans saved before the lifetime-NGR change', () => {
  it('load with every revenue-model field as it was saved', () => {
    const persisted = { totalBudget: 30000, channels: [channel], globalMultipliers: savedMultipliers };
    const migrated = migrateMediaPlan(persisted, MEDIA_PLAN_STORE_VERSION);
    const merged = mergeMediaPlan(migrated, { globalMultipliers: DEFAULT_MULTIPLIERS } as never) as {
      globalMultipliers: GlobalMultipliers;
    };
    expect(merged.globalMultipliers.playerValue).toBe(200);
    expect(merged.globalMultipliers.turnoverRate).toBe(8);
    expect(merged.globalMultipliers.margin).toBe(0.035);
    expect(merged.globalMultipliers.retentionRate).toBe(0.45);
  });

  it('keep their lifetime figures and get coherent monthly ones, whatever margin and turnover were', () => {
    const result = computePlanResult(plan(savedMultipliers));
    const other = computePlanResult(plan({ ...savedMultipliers, turnoverRate: 1, margin: 0.9 }));
    // 30,000 / 150 = 200 FTDs, each worth 200 over its life.
    expect(result.totals.totalConversions).toBeCloseTo(200);
    expect(result.totals.projectedRevenue).toBeCloseTo(40000);
    // Month 1 is the first slice of that value (55% at 45% retention), never more than the whole.
    expect(result.economics.monthlyValue).toBeCloseTo(40000 * 0.55);
    expect(result.economics.monthlyValue).toBeLessThanOrEqual(result.economics.cohortValue);
    expect(result.customerValue.valuePerCustomer12m).toBeLessThanOrEqual(200);
    expect(result.revenueModelMonth?.ngr).toBeCloseTo(40000 * 0.55);
    expect(result.revenueModelMonth?.ggr).toBeCloseTo((40000 * 0.55) / 0.65);
    // Cost per FTD 150: 110 after month 1, 159.50 after month 2.
    expect(result.customerValue.paybackMonth).toBe(2);
    expect(result.channelInsights.cpa.paybackMonths).toBe(2);
    expect(other.economics).toEqual(result.economics);
    expect(other.revenueModelMonth).toEqual(result.revenueModelMonth);
    expect(other.customerValue).toEqual(result.customerValue);
  });
});
