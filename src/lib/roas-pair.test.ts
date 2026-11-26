import { describe, expect, it } from 'vitest';
import type { GlobalMultipliers } from '@/hooks/use-media-plan-store';
import { computePlanEconomics } from './plan-economics';
import {
  LIFETIME_ROAS_LABEL,
  MONTH1_ROAS_LABEL,
  computeRoasPair,
  formatRoasPair,
  roasPairFromEconomics,
} from './roas-pair';

const mults = {
  playerValue: 100,
  retentionRate: 0.5,
  regToFtdCvr: 0.2,
  turnoverRate: 1,
  margin: 0.25,
  bonusRate: 0,
} as GlobalMultipliers;

// Lifetime NGR per FTD = 100, half of it (50) earned in month 1 at 50% retention. Spend was 40k
// when month 1 was read as 100 x margin = 25 per FTD; 80k keeps the case this test is about:
// lifetime ROAS above 1x, month-1 ROAS below.
const losing = {
  totalSpend: 80000,
  totalConversions: 1000,
  projectedRevenue: 100000,
  blendedRoas: 1.25,
};

describe('roas pair', () => {
  it('uses the shared labels', () => {
    expect(LIFETIME_ROAS_LABEL).toBe('Lifetime ROAS (cohort)');
    expect(MONTH1_ROAS_LABEL).toBe('Month-1 ROAS');
  });

  it('losing plan: lifetime ROAS stays above 1x while Month-1 ROAS is below 1x', () => {
    const pair = computeRoasPair(losing, 'igaming', mults);
    expect(pair.lifetime).toBe(1.25);
    expect(pair.month1).toBeCloseTo(50000 / 80000);
    expect(pair.month1).toBeLessThan(1);
  });

  it('month-1 value comes from computePlanEconomics', () => {
    const e = computePlanEconomics(losing, 'igaming', mults);
    expect(roasPairFromEconomics(e, losing.blendedRoas).month1).toBeCloseTo(
      e.monthlyValue / e.monthlySpend
    );
  });

  it('is null when the plan is not computable', () => {
    const pair = computeRoasPair({ ...losing, totalConversions: 0 }, 'igaming', mults);
    expect(pair.month1).toBeNull();
    expect(formatRoasPair(pair)).toBe(`${LIFETIME_ROAS_LABEL} 1.25x, ${MONTH1_ROAS_LABEL} n/a`);
  });

  it('formats both labels', () => {
    expect(formatRoasPair({ lifetime: 1.44, month1: 0.6 })).toBe(
      'Lifetime ROAS (cohort) 1.44x, Month-1 ROAS 0.60x'
    );
  });
});
