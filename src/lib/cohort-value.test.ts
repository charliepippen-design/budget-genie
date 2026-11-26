import { describe, expect, it } from 'vitest';
import {
  MAX_RETENTION,
  cohortMonthlyNgr,
  cohortPaybackMonth,
  cumulativeValueShare,
  monthlyValueShare,
  stressRetention,
  valuePerFtdByMonth,
} from './cohort-value';

const RETENTIONS = [0, 0.2, 0.45, 0.55, 0.6, 0.9, 0.99];

describe('value curve', () => {
  it.each(RETENTIONS)('the monthly shares add up to the whole lifetime value (retention %s)', (r) => {
    let total = 0;
    for (let month = 1; month <= 5000; month += 1) total += monthlyValueShare(r, month);
    expect(total).toBeCloseTo(1, 9);
  });

  it.each(RETENTIONS)('the cumulative share is the running total of the monthly shares (retention %s)', (r) => {
    let total = 0;
    for (let month = 1; month <= 36; month += 1) {
      total += monthlyValueShare(r, month);
      expect(cumulativeValueShare(r, month)).toBeCloseTo(total, 12);
    }
  });

  it.each(RETENTIONS)('value after 12 months never exceeds the lifetime value (retention %s)', (r) => {
    for (const value of [0, 8.27, 120, 200, 1500]) {
      for (let month = 1; month <= 240; month += 1) {
        expect(valuePerFtdByMonth(value, r, month)).toBeLessThanOrEqual(value);
      }
      expect(valuePerFtdByMonth(value, r, 12)).toBeLessThanOrEqual(value);
    }
  });

  it('crypto-casino preset: 55% of the value in month 1, then 45% of the month before', () => {
    expect(monthlyValueShare(0.45, 1)).toBeCloseTo(0.55, 12);
    expect(monthlyValueShare(0.45, 2)).toBeCloseTo(0.55 * 0.45, 12);
    expect(valuePerFtdByMonth(200, 0.45, 1)).toBeCloseTo(110, 9);
  });

  it('treats retention outside 0..99% as the nearest usable rate', () => {
    expect(monthlyValueShare(1, 1)).toBeCloseTo(1 - MAX_RETENTION, 12);
    expect(monthlyValueShare(-0.3, 1)).toBe(1);
    expect(monthlyValueShare(Number.NaN, 1)).toBe(1);
    expect(monthlyValueShare(0.5, 0)).toBe(0);
  });
});

describe('cohortMonthlyNgr', () => {
  it('one cohort: each month is FTDs x lifetime value x that month share', () => {
    const ngr = cohortMonthlyNgr({ valuePerFtd: 200, retentionRate: 0.45, ftdsByMonth: [100, 0, 0] });
    expect(ngr[0]).toBeCloseTo(100 * 200 * 0.55, 9);
    expect(ngr[1]).toBeCloseTo(100 * 200 * 0.55 * 0.45, 9);
    expect(ngr[2]).toBeCloseTo(100 * 200 * 0.55 * 0.45 * 0.45, 9);
  });

  it('stacks cohorts: a month earns from every cohort acquired so far', () => {
    const ngr = cohortMonthlyNgr({ valuePerFtd: 200, retentionRate: 0.5, ftdsByMonth: [100, 50] });
    expect(ngr[1]).toBeCloseTo(100 * 200 * 0.25 + 50 * 200 * 0.5, 9);
  });

  it('over a long enough run every cohort pays out its full lifetime value', () => {
    const ftdsByMonth = [120, 80, 0, 40, ...new Array<number>(400).fill(0)];
    const total = cohortMonthlyNgr({ valuePerFtd: 200, retentionRate: 0.45, ftdsByMonth }).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo((120 + 80 + 40) * 200, 6);
  });

  it('accepts a different lifetime value per cohort', () => {
    const ngr = cohortMonthlyNgr({ valuePerFtd: [200, 100], retentionRate: 0.5, ftdsByMonth: [10, 10] });
    expect(ngr[0]).toBeCloseTo(10 * 200 * 0.5, 9);
    expect(ngr[1]).toBeCloseTo(10 * 200 * 0.25 + 10 * 100 * 0.5, 9);
  });
});

describe('cohortPaybackMonth', () => {
  it('is the first month in which cumulative NGR per FTD covers the cost per FTD', () => {
    // 200 at 45% retention: 110 after month 1, 159.5 after month 2, 181.8 after month 3.
    expect(cohortPaybackMonth(200, 0.45, 91.65)).toBe(1);
    expect(cohortPaybackMonth(200, 0.45, 110)).toBe(1);
    expect(cohortPaybackMonth(200, 0.45, 110.01)).toBe(2);
    expect(cohortPaybackMonth(200, 0.45, 160)).toBe(3);
  });

  it('agrees with a month-by-month search', () => {
    for (const r of [0.2, 0.45, 0.6, 0.9]) {
      for (const cost of [10, 60, 150, 199]) {
        let month = 1;
        while (valuePerFtdByMonth(200, r, month) < cost) month += 1;
        expect(cohortPaybackMonth(200, r, cost)).toBe(month);
      }
    }
  });

  it('is null when the lifetime value never covers the cost, or a figure is missing', () => {
    expect(cohortPaybackMonth(200, 0.45, 200)).toBeNull();
    expect(cohortPaybackMonth(200, 0.45, 250)).toBeNull();
    expect(cohortPaybackMonth(0, 0.45, 50)).toBeNull();
    expect(cohortPaybackMonth(200, 0.45, null)).toBeNull();
    expect(cohortPaybackMonth(200, 0.45, 0)).toBeNull();
  });
});

describe('stressRetention', () => {
  it('speed 1 changes nothing', () => {
    expect(stressRetention(0.45, 1)).toEqual({ retentionRate: 0.45, lifetimeMultiplier: 1 });
  });

  it('faster churn lowers retention and the lifetime value, keeping month 1 the same', () => {
    const stressed = stressRetention(0.45, 2);
    expect(stressed.retentionRate).toBeCloseTo(0.2025, 12);
    expect(stressed.lifetimeMultiplier).toBeLessThan(1);
    // Month-1 value per FTD is unchanged: value * (1 - r) on both curves.
    expect(200 * stressed.lifetimeMultiplier * (1 - stressed.retentionRate)).toBeCloseTo(200 * 0.55, 9);
  });
});
