import { cohortMonthlyNgr, monthlyValueShare } from '@/lib/cohort-value';
import type { Vertical, IgamingSubvertical } from '@/lib/vertical-presets';

export interface IgamingRevenueInputs {
  /** Lifetime NGR of one FTD (see cohort-value.ts). Not a monthly base. */
  playerValue: number;
  /** Monthly retention: sets how the lifetime value is spread over the months. */
  retentionRate: number;
  regToFtdCvr: number;
  /** Kept so saved plans load unchanged. No longer part of any calculation. */
  turnoverRate: number;
  /** Kept so saved plans load unchanged. No longer part of any calculation. */
  margin: number;
  /** Share of GGR given back as bonuses: GGR = NGR / (1 - bonusRate). */
  bonusRate: number;
}

export interface IgamingRevenueMonthInput {
  ftds: number;
  marketingCost: number;
  /** Lifetime NGR per FTD of this month's cohort; defaults to the inputs' `playerValue`. */
  valuePerFtd?: number;
}

export interface IgamingRevenueMonthValues {
  registrations: number;
  activePlayers: number;
  ggr: number;
  bonus: number;
  ngr: number;
  grossContribution: number;
  ngrPerPlayer: number;
}

export interface IgamingSubverticalPreset {
  label: string;
  description: string;
  margin: number;
  bonusRate: number;
  regToFtdCvr: number;
  playerValue: number;
  retentionRate: number;
  turnoverRate: number;
}

export const DEFAULT_IGAMING_REVENUE_INPUTS: Omit<IgamingRevenueInputs, 'playerValue'> = {
  retentionRate: 0.55,
  regToFtdCvr: 0.2,
  turnoverRate: 1,
  margin: 0.06,
  bonusRate: 0.25,
};

export const IGAMING_SUBVERTICAL_PRESETS: Record<IgamingSubvertical, IgamingSubverticalPreset> = {
  casino: {
    label: 'Casino',
    description: 'Balanced casino benchmark with moderate edge and heavier bonus cost.',
    margin: 0.06,
    bonusRate: 0.28,
    regToFtdCvr: 0.2,
    playerValue: 150,
    retentionRate: 0.55,
    turnoverRate: 1,
  },
  sportsbook: {
    label: 'Sportsbook',
    description: 'Higher hold profile with stronger registration-to-FTD efficiency.',
    margin: 0.08,
    bonusRate: 0.15,
    regToFtdCvr: 0.28,
    playerValue: 120,
    retentionRate: 0.6,
    turnoverRate: 1,
  },
  crypto_casino: {
    label: 'Crypto Casino',
    description: 'Higher-value cohorts with lower margin and more bonus pressure.',
    margin: 0.035,
    bonusRate: 0.35,
    regToFtdCvr: 0.14,
    playerValue: 200,
    retentionRate: 0.45,
    turnoverRate: 1,
  },
};

/** Fractions (retention, CVR, margin, bonus) live in [0, 1]: 0.55 means 55%. */
function clampRate(value: number, fallback: number) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

/** Turnover is a multiple of player value, so only the lower bound applies. */
function clampMultiple(value: number, fallback: number) {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, value);
}

/** Parses a fractional rate typed into a settings field, clamped to [0, 1]. */
export function parseRateInput(raw: string): number {
  const value = parseFloat(raw);
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function isIgamingVertical(vertical: Vertical | null | undefined): vertical is 'igaming' {
  return vertical === 'igaming';
}

export function normalizeIgamingRevenueInputs(
  partial: Partial<IgamingRevenueInputs> | undefined,
  playerValue: number
): IgamingRevenueInputs {
  return {
    playerValue: Number.isFinite(partial?.playerValue)
      ? Math.max(0, partial!.playerValue!)
      : playerValue,
    retentionRate: clampRate(
      partial?.retentionRate ?? DEFAULT_IGAMING_REVENUE_INPUTS.retentionRate,
      DEFAULT_IGAMING_REVENUE_INPUTS.retentionRate
    ),
    regToFtdCvr: clampRate(
      partial?.regToFtdCvr ?? DEFAULT_IGAMING_REVENUE_INPUTS.regToFtdCvr,
      DEFAULT_IGAMING_REVENUE_INPUTS.regToFtdCvr
    ),
    turnoverRate: clampMultiple(
      partial?.turnoverRate ?? DEFAULT_IGAMING_REVENUE_INPUTS.turnoverRate,
      DEFAULT_IGAMING_REVENUE_INPUTS.turnoverRate
    ),
    margin: clampRate(
      partial?.margin ?? DEFAULT_IGAMING_REVENUE_INPUTS.margin,
      DEFAULT_IGAMING_REVENUE_INPUTS.margin
    ),
    bonusRate: clampRate(
      partial?.bonusRate ?? DEFAULT_IGAMING_REVENUE_INPUTS.bonusRate,
      DEFAULT_IGAMING_REVENUE_INPUTS.bonusRate
    ),
  };
}

/**
 * `playerValue` is the lifetime NGR per FTD of the cohort the figures are for: the plan's blended,
 * market-adjusted value, not the raw setting. Rates come from the plan's assumptions.
 */
export function cohortRevenueInputs(
  partial: Partial<IgamingRevenueInputs> | undefined,
  valuePerFtd: number
): IgamingRevenueInputs {
  return {
    ...normalizeIgamingRevenueInputs(partial, valuePerFtd),
    playerValue: Number.isFinite(valuePerFtd) ? Math.max(0, valuePerFtd) : 0,
  };
}

/** GGR, bonus and contribution read backwards from the month's NGR. */
function waterfall(
  ngr: number,
  ftds: number,
  activePlayers: number,
  marketingCost: number,
  inputs: IgamingRevenueInputs,
  valuePerFtd: number
): IgamingRevenueMonthValues {
  // NGR is what is left of GGR after bonuses, so GGR is NGR before the bonus share.
  const ggr = inputs.bonusRate < 1 ? ngr / (1 - inputs.bonusRate) : ngr;
  return {
    registrations: inputs.regToFtdCvr > 0 ? ftds / inputs.regToFtdCvr : 0,
    activePlayers,
    ggr,
    bonus: ggr - ngr,
    ngr,
    grossContribution: ngr - marketingCost,
    // NGR of one FTD in the month it converts.
    ngrPerPlayer: valuePerFtd * monthlyValueShare(inputs.retentionRate, 1),
  };
}

/**
 * One month of the waterfall. NGR is the month's slice of the players' lifetime value
 * (cohort-value.ts): each active player earns `playerValue * (1 - retention)` this month.
 */
export function calculateIgamingRevenueMonth(
  input: IgamingRevenueMonthInput,
  previousActivePlayers: number,
  inputs: IgamingRevenueInputs
): IgamingRevenueMonthValues {
  const ftds = Math.max(0, input.ftds);
  const marketingCost = Math.max(0, input.marketingCost);
  const valuePerFtd = Math.max(0, input.valuePerFtd ?? inputs.playerValue);
  const activePlayers = Math.max(0, previousActivePlayers * inputs.retentionRate + ftds);
  const ngr = activePlayers * valuePerFtd * monthlyValueShare(inputs.retentionRate, 1);
  return waterfall(ngr, ftds, activePlayers, marketingCost, inputs, valuePerFtd);
}

/** Month after month: every cohort acquired so far keeps earning its share of lifetime value. */
export function calculateIgamingRevenueSeries(
  months: IgamingRevenueMonthInput[],
  inputs: IgamingRevenueInputs
): IgamingRevenueMonthValues[] {
  const ftdsByMonth = months.map((month) => Math.max(0, month.ftds));
  const valuePerFtd = months.map((month) => Math.max(0, month.valuePerFtd ?? inputs.playerValue));
  const ngrByMonth = cohortMonthlyNgr({ valuePerFtd, retentionRate: inputs.retentionRate, ftdsByMonth });
  let previousActivePlayers = 0;

  return months.map((month, index) => {
    const activePlayers = Math.max(0, previousActivePlayers * inputs.retentionRate + ftdsByMonth[index]);
    previousActivePlayers = activePlayers;
    return waterfall(
      ngrByMonth[index],
      ftdsByMonth[index],
      activePlayers,
      Math.max(0, month.marketingCost),
      inputs,
      valuePerFtd[index]
    );
  });
}
