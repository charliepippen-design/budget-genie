import { TIER1_REFERENCE } from '@/lib/geo-market-data';
import { computePlanSnapshot, type PlanInputs } from '@/lib/media-plan/plan-snapshot';
import type { ChannelData, ChannelWithMetrics, GeoMarketProfile } from '@/lib/media-plan/types';

/** How the base value per conversion becomes the value the plan's figures use. Display only. */
export interface ValueDerivation {
  /** The value set in Assumptions; a channel without its own value uses it. */
  baseValue: number;
  /** Channels with conversions, and how many of them carry their own value instead of the base. */
  channelCount: number;
  channelsWithOwnValue: number;
  /** Average value across the channels, weighted by their conversions, before the market factor. */
  channelMixValue: number;
  /** Market reference LTV of the plan's markets and of Tier 1; their ratio is the market factor. */
  marketLtv: number;
  referenceLtv: number;
  marketFactor: number;
  /** Channel mix x market factor: the plan's lifetime value divided by its conversions. */
  planValue: number;
}

/**
 * Reads the steps from what the engine already computed; it computes no plan figure itself.
 * null when the plan has no conversions.
 */
export function deriveValuePerConversion(
  baseValue: number,
  channels: ChannelWithMetrics[],
  geoProfile: Pick<GeoMarketProfile, 'blendedLtv'>
): ValueDerivation | null {
  const live = channels.filter((c) => c.metrics.conversions > 0);
  const conversions = live.reduce((sum, c) => sum + c.metrics.conversions, 0);
  if (conversions <= 0) return null;
  const marketFactor = geoProfile.blendedLtv > 0 ? geoProfile.blendedLtv / TIER1_REFERENCE.ltv : 1;
  const own = (c: ChannelWithMetrics) => c.typeConfig.baselineMetrics.aov;
  const channelMixValue =
    live.reduce((sum, c) => sum + c.metrics.conversions * (own(c) ?? baseValue), 0) / conversions;
  return {
    baseValue,
    channelCount: live.length,
    channelsWithOwnValue: live.filter((c) => own(c) !== undefined && own(c) !== null).length,
    channelMixValue,
    marketLtv: geoProfile.blendedLtv,
    referenceLtv: TIER1_REFERENCE.ltv,
    marketFactor,
    planValue: live.reduce((sum, c) => sum + c.metrics.revenue, 0) / conversions,
  };
}

/** Average value per conversion across the channels, weighted by conversions, before the market factor. */
export function channelMixValue(plan: PlanInputs): number | null {
  const base = plan.globalMultipliers.playerValue;
  const live = computePlanSnapshot(plan).channels.filter((c) => c.metrics.conversions > 0);
  const conversions = live.reduce((sum, c) => sum + c.metrics.conversions, 0);
  if (conversions <= 0) return null;
  return live.reduce((sum, c) => sum + c.metrics.conversions * (c.typeConfig.baselineMetrics.aov ?? base), 0) / conversions;
}

/**
 * Rescales every channel's value per conversion (and the base value channels without their own
 * fall back to) by one factor, so their relative differences stay the same and the
 * conversion-weighted average, before the market factor, becomes `target`.
 * The factor is searched, not just target / current: RevShare and Hybrid deals pay a share of the
 * value, so their conversions (the weights) move when the value does.
 * Returns null when the plan has no conversions or the target is not a positive number.
 */
export function rescaleChannelValues(
  plan: PlanInputs,
  target: number
): { channels: ChannelData[]; playerValue: number } | null {
  if (!Number.isFinite(target) || target <= 0) return null;
  const scaled = (factor: number): PlanInputs => ({
    ...plan,
    globalMultipliers: { ...plan.globalMultipliers, playerValue: plan.globalMultipliers.playerValue * factor },
    channels: plan.channels.map((c) => {
      const own = c.typeConfig.baselineMetrics.aov;
      return own === undefined || own === null
        ? c
        : { ...c, typeConfig: { ...c.typeConfig, baselineMetrics: { ...c.typeConfig.baselineMetrics, aov: own * factor } } };
    }),
  });
  const current = channelMixValue(plan);
  if (current === null || current <= 0) return null;
  let factor = target / current;
  for (let i = 0; i < 60; i += 1) {
    const mix = channelMixValue(scaled(factor));
    if (mix === null || mix <= 0) return null;
    if (Math.abs(mix - target) <= 1e-9 * target) break;
    factor *= target / mix;
  }
  const result = scaled(factor);
  return { channels: result.channels, playerValue: result.globalMultipliers.playerValue };
}
