import { describe, expect, it } from 'vitest';

import { cohortMonthlyNgr } from '@/lib/cohort-value';
import {
  calculateIgamingRevenueMonth,
  calculateIgamingRevenueSeries,
  cohortRevenueInputs,
  DEFAULT_IGAMING_REVENUE_INPUTS,
  normalizeIgamingRevenueInputs,
  parseRateInput,
} from '@/lib/igaming-revenue-model';

describe('igaming revenue model', () => {
  const inputs = {
    playerValue: 150,
    ...DEFAULT_IGAMING_REVENUE_INPUTS,
  };

  // Player value is the LIFETIME NGR of one FTD (decision of 2026-11-26). The old expectations
  // (GGR 900, NGR 675, 6.75 per player) read it as a monthly base: 150 x turnover x margin.
  // Now a month earns its share of the lifetime value: 150 x (1 - 0.55 retention) = 67.50 per
  // FTD in month 1, and GGR is NGR before the 25% bonus share.
  it('calculates the monthly waterfall from FTDs and spend', () => {
    const result = calculateIgamingRevenueMonth(
      {
        ftds: 100,
        marketingCost: 5000,
      },
      0,
      inputs
    );

    expect(result.registrations).toBeCloseTo(500);
    expect(result.activePlayers).toBe(100);
    expect(result.ngr).toBeCloseTo(6750);
    expect(result.ggr).toBeCloseTo(9000);
    expect(result.bonus).toBeCloseTo(2250);
    expect(result.grossContribution).toBeCloseTo(1750);
    expect(result.ngrPerPlayer).toBeCloseTo(67.5);
  });

  // Was 641.25 on the monthly-base reading. Month 2 now earns the second-month share of the
  // first cohort (100 x 150 x 0.45 x 0.55 = 3,712.50) plus the first-month share of the second
  // (40 x 150 x 0.45 = 2,700).
  it('rolls active players forward using retention plus new FTDs', () => {
    const series = calculateIgamingRevenueSeries(
      [
        { ftds: 100, marketingCost: 5000 },
        { ftds: 40, marketingCost: 3000 },
      ],
      inputs
    );

    expect(series[0].activePlayers).toBe(100);
    expect(series[1].activePlayers).toBeCloseTo(95);
    expect(series[1].ngr).toBeCloseTo(6412.5);
  });

  it('monthly NGR is the single cohort-value source, month by month', () => {
    const ftdsByMonth = [100, 40, 0, 75, 10, 0];
    const series = calculateIgamingRevenueSeries(
      ftdsByMonth.map((ftds) => ({ ftds, marketingCost: 0 })),
      inputs
    );
    const expected = cohortMonthlyNgr({ valuePerFtd: 150, retentionRate: 0.55, ftdsByMonth });
    series.forEach((month, index) => expect(month.ngr).toBeCloseTo(expected[index], 9));
  });

  it('over the customers lifetime the months add up to FTDs x player value', () => {
    const months = [{ ftds: 100, marketingCost: 0 }, ...new Array(300).fill({ ftds: 0, marketingCost: 0 })];
    const total = calculateIgamingRevenueSeries(months, inputs).reduce((sum, month) => sum + month.ngr, 0);
    expect(total).toBeCloseTo(100 * 150, 6);
  });

  it('a cohort can carry its own lifetime value per FTD', () => {
    const series = calculateIgamingRevenueSeries(
      [
        { ftds: 10, marketingCost: 0, valuePerFtd: 200 },
        { ftds: 10, marketingCost: 0, valuePerFtd: 100 },
      ],
      inputs
    );
    expect(series[1].ngr).toBeCloseTo(10 * 200 * 0.45 * 0.55 + 10 * 100 * 0.45);
  });

  it('margin and turnover no longer change any figure', () => {
    const month = { ftds: 100, marketingCost: 5000 };
    const base = calculateIgamingRevenueMonth(month, 0, inputs);
    expect(calculateIgamingRevenueMonth(month, 0, { ...inputs, margin: 0.5, turnoverRate: 9 })).toEqual(base);
  });

  it('cohortRevenueInputs takes the cohort value, not the raw player value setting', () => {
    const out = cohortRevenueInputs({ playerValue: 200, retentionRate: 0.45, bonusRate: 0.35 }, 119.39);
    expect(out.playerValue).toBe(119.39);
    expect(out.retentionRate).toBe(0.45);
    expect(out.bonusRate).toBe(0.35);
  });
});

// N-8: rates typed as percentages (55 instead of 0.55) must not blow up the waterfall.
describe('rate inputs are fractions in [0, 1] (N-8)', () => {
  it('normalizeIgamingRevenueInputs clamps fractional rates to 1 and keeps turnover as a multiple', () => {
    const out = normalizeIgamingRevenueInputs(
      { retentionRate: 55, regToFtdCvr: 20, margin: 6, bonusRate: 25, turnoverRate: 3 },
      150
    );
    expect(out.retentionRate).toBe(1);
    expect(out.regToFtdCvr).toBe(1);
    expect(out.margin).toBe(1);
    expect(out.bonusRate).toBe(1);
    expect(out.turnoverRate).toBe(3);
  });

  it('keeps valid fractions and clamps negatives to 0', () => {
    const out = normalizeIgamingRevenueInputs({ retentionRate: 0.55, margin: -0.2 }, 150);
    expect(out.retentionRate).toBe(0.55);
    expect(out.margin).toBe(0);
  });

  it('parseRateInput clamps what the user types', () => {
    expect(parseRateInput('55')).toBe(1);
    expect(parseRateInput('0.55')).toBe(0.55);
    expect(parseRateInput('-3')).toBe(0);
    expect(parseRateInput('')).toBe(0);
  });
});
