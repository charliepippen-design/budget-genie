import { describe, expect, it } from 'vitest';
import { computePlanSnapshot, getGeoMarketProfile } from '@/hooks/use-media-plan-store';
import { DEFAULT_MULTIPLIERS } from '@/lib/media-plan/defaults';
import { generatePlan } from '@/lib/plan-generator';
import { deriveValuePerConversion } from './value-derivation';

// The Assumptions panel shows these steps under "Lifetime NGR per FTD". They are read from the
// engine's own figures, so the last step must be exactly the plan's value per FTD.
describe('deriveValuePerConversion', () => {
  const snapshotOf = (markets: string[], playerValue: number) => {
    const plan = generatePlan({ industry: 'igaming', monthlyBudget: 50000, markets });
    const input = {
      totalBudget: plan.totalBudget,
      channels: plan.channels,
      globalMultipliers: { ...DEFAULT_MULTIPLIERS, playerValue },
      activeTiers: plan.geo.activeTiers,
      activeGeos: plan.geo.activeGeos,
      geoOverrides: {},
    };
    return { snap: computePlanSnapshot(input), geo: getGeoMarketProfile(input.activeTiers, input.activeGeos, {}) };
  };

  it.each([[[] as string[]], [['IN', 'NG', 'VN']], [['DE', 'BR']]])(
    'channel mix x market factor is the plan value per FTD (markets %j)',
    (markets) => {
      const { snap, geo } = snapshotOf(markets, 250);
      const d = deriveValuePerConversion(250, snap.channels, geo)!;
      expect(d.channelMixValue * d.marketFactor).toBeCloseTo(d.planValue, 6);
      expect(d.planValue).toBeCloseTo(snap.blended.projectedRevenue / snap.blended.totalConversions, 6);
      expect(d.marketFactor).toBeCloseTo(d.marketLtv / d.referenceLtv, 9);
    }
  );

  it('with Tier 1 only the market factor is 1', () => {
    const { snap, geo } = snapshotOf([], 250);
    expect(deriveValuePerConversion(250, snap.channels, geo)!.marketFactor).toBe(1);
  });

  it('a generated plan gives every channel its own value, so the base value does not move the plan', () => {
    const a = snapshotOf([], 250);
    const b = snapshotOf([], 400);
    const d = deriveValuePerConversion(250, a.snap.channels, a.geo)!;
    expect(d.channelsWithOwnValue).toBe(d.channelCount);
    expect(b.snap.blended.projectedRevenue).toBe(a.snap.blended.projectedRevenue);
  });

  it('a channel without its own value uses the base value', () => {
    const { snap, geo } = snapshotOf([], 250);
    const channels = snap.channels.map((c, i) =>
      i === 0 ? { ...c, typeConfig: { ...c.typeConfig, baselineMetrics: { ...c.typeConfig.baselineMetrics, aov: undefined } } } : c
    );
    const d = deriveValuePerConversion(250, channels, geo)!;
    expect(d.channelsWithOwnValue).toBe(d.channelCount - 1);
  });

  it('is null without conversions', () => {
    expect(deriveValuePerConversion(250, [], { blendedLtv: 271 })).toBeNull();
  });
});
