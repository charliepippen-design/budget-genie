// Placeholder engine: today's heuristics behind the engine port. The numbers are illustrative
// planning estimates, not a statistical model; the real engine replaces this through setEngine().

import { computePlanSnapshot, getSpendSharePct, isFixedCostChannel } from '@/lib/media-plan/plan-snapshot';
import type { BlendedMetrics, ChannelWithMetrics, GlobalMultipliers } from '@/lib/media-plan/types';
import { calculateIgamingRevenueMonth, cohortRevenueInputs } from '@/lib/igaming-revenue-model';
import { cohortPaybackMonth } from '@/lib/cohort-value';
import { computePlanEconomics } from '@/lib/plan-economics';
import { roasPairFromEconomics } from '@/lib/roas-pair';
import { buildLtvCurve, buildPlanScenarios, DEFAULT_CHURN_RATE } from '@/lib/ltv-model';
import {
  buildBudgetUtilization,
  buildGroupSpendTotals,
  buildRoasTrendData,
  getEfficiencyAlerts,
  getMetricIntegrityIssues,
} from '@/lib/planning-insights';
import type { EngineChannelInsight, EngineInput, EngineResult, PlanEngine } from './contract';
import { computePlaceholderTimeline } from './placeholder-timeline';
import { computePlaceholderWhatIf } from './placeholder-what-if';

/** Churn used by the dashboard's return-by-group trend (the value model uses DEFAULT_CHURN_RATE). */
const RETURN_TREND_CHURN = 0.04;
/** Churn used by the report page's return-by-group trend. */
const REPORT_RETURN_TREND_CHURN = 0.042;

/** Rounds to `digits` decimals the way shares are shown in the AI planner (0 when not finite). */
const roundTo = (n: number, digits: number) => (isFinite(n) ? Number(n.toFixed(digits)) : 0);

function paybackMonths(
  channel: ChannelWithMetrics,
  a: GlobalMultipliers,
  industry: EngineInput['industry']
): number | null {
  if (industry === 'igaming') {
    // Cohort payback, the same definition as the plan's: first month in which the cumulative NGR
    // of one of this channel's FTDs covers what that FTD cost.
    const { conversions, revenue, cpa } = channel.metrics;
    return cohortPaybackMonth(conversions > 0 ? revenue / conversions : 0, a.retentionRate, cpa);
  }
  // Other industries: unchanged heuristic (not part of the lifetime-NGR decision).
  const netValuePerCustomer = a.playerValue * a.turnoverRate * a.margin * (1 - a.bonusRate);
  if (!channel.metrics.cpa || channel.metrics.cpa <= 0 || netValuePerCustomer <= 0 || a.retentionRate <= 0) {
    return null;
  }
  return channel.metrics.cpa / (netValuePerCustomer * a.retentionRate);
}

function channelInsight(
  channel: ChannelWithMetrics,
  blended: BlendedMetrics,
  assumptions: GlobalMultipliers,
  budget: number,
  industry: EngineInput['industry']
): EngineChannelInsight {
  const ceiling = channel.typeConfig.baselineMetrics.saturationCeiling ?? 0;
  return {
    spendSharePct: getSpendSharePct(channel, blended),
    paybackMonths: paybackMonths(channel, assumptions, industry),
    // Never for a CPA deal: its price per FTD is fixed by contract, so there are no diminishing returns to warn about.
    nearSaturation:
      channel.isActive && channel.buyingModel !== 'CPA' && ceiling > 0 && channel.metrics.spend > ceiling * 0.9,
    saturationPct: ceiling > 0 ? Math.min(100, Math.round((channel.metrics.spend / ceiling) * 100)) : null,
    budgetSharePct: (channel.metrics.spend / (budget || 1)) * 100,
  };
}

function compute(input: EngineInput): EngineResult {
  const snapshot = computePlanSnapshot({
    totalBudget: input.budget,
    channels: input.channels,
    globalMultipliers: input.assumptions,
    activeTiers: input.markets.tiers,
    activeGeos: input.markets.geos,
    geoOverrides: input.markets.overrides,
  });
  const { blended } = snapshot;

  const economics = computePlanEconomics(blended, input.industry, input.assumptions);

  const aggregate = {
    totalSpend: blended.totalSpend,
    totalConversions: blended.totalConversions,
    blendedCpa: blended.blendedCpa,
    blendedRoas: blended.blendedRoas,
  };
  const valueModel = {
    playerValue: input.assumptions.playerValue,
    blendedRoas: blended.blendedRoas,
    churnRate: DEFAULT_CHURN_RATE,
    observedLtv: input.observedValue,
    // iGaming: player value is lifetime NGR per FTD, earned along the retention curve.
    ...(input.industry === 'igaming'
      ? {
          cohort: {
            valuePerFtd: blended.totalConversions > 0 ? blended.projectedRevenue / blended.totalConversions : 0,
            retentionRate: input.assumptions.retentionRate,
          },
        }
      : {}),
  };
  const curve = buildLtvCurve(aggregate, valueModel);
  const month12 = curve.points[11];

  const channels = snapshot.channels;
  const channelInsights: Record<string, EngineChannelInsight> = {};
  channels.forEach((c) => {
    channelInsights[c.id] = channelInsight(c, blended, input.assumptions, input.budget, input.industry);
  });
  const belowBreakEven = channels.filter((c) => c.isActive && c.metrics.roas < 1 && c.metrics.spend > 0);
  const fixedTierSpend = input.channels
    .filter((c) => c.isActive !== false && c.tier === 'fixed')
    .reduce((sum, c) => sum + (c.typeConfig.price || 0), 0);
  // Channels the report pages list: active and actually spending.
  const spending = channels.filter((c) => c.isActive && c.metrics.spend > 0);

  return {
    engine: { id: placeholderEngine.id, version: placeholderEngine.version },
    channels,
    totals: {
      ...blended,
      fixedSpend: snapshot.fixedSpend,
      overBudget: snapshot.overBudget,
      overBudgetBy: snapshot.overBudgetBy,
      unallocated: Math.max(0, input.budget - blended.totalSpend),
      fixedTierSpend,
      spendShareTotalPct: channels.reduce((sum, c) => sum + channelInsights[c.id].spendSharePct, 0),
      fixedBudgetSharePct: input.channels
        .filter((c) => c.isActive !== false && isFixedCostChannel(c))
        .reduce((sum, c) => sum + ((c.typeConfig?.price || 0) / (input.budget || 1)) * 100, 0),
      budgetShareTotalPct:
        Math.round(
          channels
            .filter((c) => c.isActive !== false && roundTo(c.metrics.spend, 0) > 0)
            .reduce((sum, c) => sum + roundTo(channelInsights[c.id].budgetSharePct, 1), 0) * 10
        ) / 10,
    },
    economics,
    roas: roasPairFromEconomics(economics, blended.blendedRoas),
    customerValue: {
      curve: curve.points,
      paybackMonth: curve.paybackMonth,
      valuePerCustomer12m: month12?.cumulativeLtvPerUser ?? 0,
      ltvToCac12m: month12?.ltvToCac ?? null,
    },
    scenarios: buildPlanScenarios(aggregate, valueModel),
    alerts: {
      efficiency: getEfficiencyAlerts(channels),
      integrity: getMetricIntegrityIssues(channels),
      belowBreakEven: belowBreakEven.map((c) => c.id),
      wastedSpend: belowBreakEven.reduce((sum, c) => sum + c.metrics.spend, 0),
      weakestChannelId: belowBreakEven[0]?.id ?? null,
      nearSaturation: channels.filter((c) => channelInsights[c.id].nearSaturation).map((c) => c.id),
      efficiencyActive: getEfficiencyAlerts(spending),
    },
    channelInsights,
    groups: {
      spend: buildGroupSpendTotals(channels),
      utilization: buildBudgetUtilization(channels, input.budget),
      returnTrend: buildRoasTrendData(channels, {
        churnRate: RETURN_TREND_CHURN,
        cpaMultiplier: 1,
        roasMultiplier: 1,
      }),
      reportReturnTrend: buildRoasTrendData(
        spending,
        { churnRate: REPORT_RETURN_TREND_CHURN, cpaMultiplier: 1, roasMultiplier: 1 },
        6
      ),
    },
    revenueModelMonth:
      input.industry === 'igaming'
        ? calculateIgamingRevenueMonth(
            { ftds: blended.totalConversions, marketingCost: blended.totalSpend },
            0,
            cohortRevenueInputs(
              input.assumptions,
              blended.totalConversions > 0 ? blended.projectedRevenue / blended.totalConversions : 0
            )
          )
        : null,
    strongestChannelId: [...spending].sort((a, b) => b.metrics.roas - a.metrics.roas)[0]?.id ?? null,
  };
}

export const placeholderEngine: PlanEngine = {
  id: 'placeholder',
  version: '0.1.0',
  compute,
  computeTimeline: (input, timeline) =>
    computePlaceholderTimeline(input, timeline, { id: placeholderEngine.id, version: placeholderEngine.version }),
  computeWhatIf: (input, whatIf) =>
    computePlaceholderWhatIf(input, whatIf, { id: placeholderEngine.id, version: placeholderEngine.version }),
};
