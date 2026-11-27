import { TIER1_REFERENCE } from '@/lib/geo-market-data';
import type { ChannelWithMetrics, GeoMarketProfile } from '@/lib/media-plan/types';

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
