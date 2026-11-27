import { aiErrorKind, generateJSON, isFreeTierLimit } from '@/lib/ai-client';
import { z } from 'zod';
import { CURRENCIES, formatMoney, type CurrencyCode } from '@/contexts/CurrencyContext';
import { formatLtvToCac } from '@/lib/planning-insights';
import type { EngineResult } from '@/engine/contract';

export interface ReportNarratorInput {
  totalBudget: number;
  totalSpend: number;
  projectedRevenue: number;
  projectedFtds: number;
  blendedCpa: number | null;
  /** Lifetime (cohort) return on spend. */
  blendedRoas: number;
  /** Month-1 return on spend; null when not computable. */
  month1Roas?: number | null;
  paybackMonths: number | null;
  topChannel: string;
  weakestChannel: string | null;
  scenarioBase: { ltvToCac: number | null; projectedCohortValue: number };
  alertCount: number;
  vertical: string | null;
  geos: string[];
  currency?: string; // ISO code the user plans in
  /** Units of `currency` per unit of the stored (EUR) amounts; 1 when omitted. */
  currencyRate?: number;
  /** Engine verdict on whether the plan makes or loses money (from `EngineResult.economics`). */
  profitability?: {
    losesMoney: boolean;
    monthlyContribution: number;
    breakEvenCpa: number | null;
    blendedCpa: number | null;
  };
  /** Vertical-specific name for projectedRevenue, e.g. 'Projected Player Value (lifetime)'. */
  revenueLabel?: string;
}

/** The plan figures of the prompt, read from the engine result. The caller adds budget, markets and currency. */
export function narratorPlanFigures(
  result: EngineResult
): Pick<
  ReportNarratorInput,
  | 'totalSpend'
  | 'projectedRevenue'
  | 'projectedFtds'
  | 'blendedCpa'
  | 'blendedRoas'
  | 'month1Roas'
  | 'paybackMonths'
  | 'topChannel'
  | 'weakestChannel'
  | 'scenarioBase'
  | 'alertCount'
> {
  const { totals, alerts } = result;
  const nameOf = (id: string | null) => result.channels.find((c) => c.id === id)?.name;
  return {
    totalSpend: totals.totalSpend,
    projectedRevenue: totals.projectedRevenue,
    projectedFtds: totals.totalConversions,
    blendedCpa: totals.blendedCpa,
    blendedRoas: totals.blendedRoas,
    month1Roas: result.roas.month1,
    paybackMonths: result.customerValue.paybackMonth,
    topChannel: nameOf(result.strongestChannelId) ?? 'Unknown',
    weakestChannel: nameOf(alerts.weakestChannelId) ?? null,
    scenarioBase: result.scenarios[1],
    alertCount: alerts.efficiencyActive.length,
  };
}

const NarrativeSchema = z.object({
  executiveSummary: z.string(),
  operatorInsight: z.string(),
  biggestRisk: z.string(),
  firstCheckIn: z.string(),
});

export type ReportNarrative = z.infer<typeof NarrativeSchema>;

function buildPrompt(input: ReportNarratorInput): string {
  const code = (input.currency && input.currency in CURRENCIES ? input.currency : 'EUR') as CurrencyCode;
  const fx = input.currencyRate && Number.isFinite(input.currencyRate) && input.currencyRate > 0 ? input.currencyRate : 1;
  const $ = (n: number) => formatMoney(n * fx, code);

  const p = input.profitability;
  const profitLines = p
    ? `- Monthly profit or loss (engine): ${
        p.losesMoney
          ? `LOSS of ${$(Math.abs(p.monthlyContribution))} per month`
          : `PROFIT of ${$(p.monthlyContribution)} per month`
      }
- Month-1 break-even CPA (engine): ${
        p.breakEvenCpa === null ? 'Not calculable' : $(p.breakEvenCpa)
      } (current ${p.blendedCpa === null ? 'Not calculable' : $(p.blendedCpa)})
`
    : '';
  const lossRules = p?.losesMoney
    ? `
THIS PLAN LOSES MONEY. The executiveSummary must open with the monthly loss and the break-even versus current cost per customer. Never describe return on spend or value as positive.`
    : '';

  return `You are a senior marketing strategist writing a report for a client.
The client may be a CMO with no marketing knowledge OR a campaign manager.
Write clearly for both.

Plan data:
${profitLines}- Total monthly budget: ${$(input.totalBudget)}
- Projected spend deployed: ${$(input.totalSpend)}
- ${input.revenueLabel ?? 'Projected customer value (not first-month revenue)'}: ${$(input.projectedRevenue)}
- Projected new customers: ${Math.round(input.projectedFtds).toLocaleString()}
- Blended cost per customer: ${input.blendedCpa ? $(input.blendedCpa) : 'Not calculable'}
- Lifetime ROAS (cohort): ${input.blendedRoas.toFixed(2)}x
- Month-1 ROAS: ${input.month1Roas == null ? 'Not calculable' : input.month1Roas.toFixed(2) + 'x'}
- Estimated payback period: ${input.paybackMonths ? input.paybackMonths + ' months' : 'Not calculable'}
- Top performing channel: ${input.topChannel}
- Weakest channel: ${input.weakestChannel ?? 'None identified'}
- LTV to CAC ratio (Base scenario): ${formatLtvToCac(input.scenarioBase.ltvToCac)}
- Projected cohort value (lifetime): ${$(input.scenarioBase.projectedCohortValue)}
- Active efficiency alerts: ${input.alertCount}
- Vertical: ${input.vertical ?? 'Not specified'}
- Target markets: ${input.geos.length > 0 ? input.geos.join(', ') : 'Global'}

Write the narrative. No jargon - a CMO should understand every word.
Never use the words: ROAS, CPM, CPC, CPA, FTD, LTV, CAC, programmatic.
Instead say: return on spend, cost per click, cost per customer, lifetime value, customer acquisition cost.
Quote figures exactly as given and never compute new ones. Never call projected customer value first-month revenue.${lossRules}

Respond with valid JSON matching this exact shape — no markdown, no explanation around it:
{
  "executiveSummary": "2-3 sentences leading with profit or loss",
  "operatorInsight": "2-3 sentences for the campaign manager, specific and actionable",
  "biggestRisk": "Single sentence — the one thing most likely to break this plan",
  "firstCheckIn": "Single sentence — what to look at after week 1"
}`;
}

export async function generateReportNarrative(
  input: ReportNarratorInput
): Promise<ReportNarrative | null> {
  try {
    const prompt = buildPrompt(input);
    // JSON must match the schema exactly; anything else is treated as no answer.
    const parsed = NarrativeSchema.safeParse(await generateJSON(`${prompt}

Return ONLY a JSON object with the fields described above.`));
    return parsed.success ? parsed.data : null;
  } catch (err) {
    // The free-tier cap is not a failure to hide: the caller shows how to keep going.
    if (isFreeTierLimit(err)) throw err;
    // Busy / rate-limited / unavailable are typed so the caller can say what happened and when to retry.
    if (aiErrorKind(err) !== 'generic') throw err;
    console.error('Report narrative generation failed.', err);
    return null;
  }
}
