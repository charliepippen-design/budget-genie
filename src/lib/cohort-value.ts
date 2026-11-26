// Single source of truth for when a customer's lifetime value is earned.
//
// "Player value" (the store's `playerValue`) is the LIFETIME net revenue (NGR) of one new
// depositor (FTD). It is not a monthly base. Monthly figures are that total spread over the
// months of the customer's life with the plan's monthly retention rate `r` (Assumptions):
//
//   share(month m)      = (1 - r) * r^(m - 1)     m = 1, 2, 3, ...   (the shares add up to 1)
//   cumulative(month m) = 1 - r^m                                     (never above 1)
//
// So a customer earns (1 - r) of the lifetime value in the first month and r times the previous
// month in each month after. Everything that shows a month of NGR, a value after N months or a
// payback month reads it from here: Overview, Timeline, What-if, reports and exports.

/** Retention above this is treated as this: at 100% a customer would never finish paying out. */
export const MAX_RETENTION = 0.99;

/** Monthly retention as a usable rate: 0 (everything in month 1) to MAX_RETENTION. */
export function normaliseRetention(retentionRate: number): number {
  if (!Number.isFinite(retentionRate)) return 0;
  return Math.min(MAX_RETENTION, Math.max(0, retentionRate));
}

/** Share of the lifetime value earned in `month` (1 = the month the customer converts). */
export function monthlyValueShare(retentionRate: number, month: number): number {
  if (!Number.isFinite(month) || month < 1) return 0;
  const r = normaliseRetention(retentionRate);
  return (1 - r) * Math.pow(r, Math.floor(month) - 1);
}

/** Share of the lifetime value earned by the end of `month`. Between 0 and 1. */
export function cumulativeValueShare(retentionRate: number, month: number): number {
  if (!Number.isFinite(month) || month < 1) return 0;
  const r = normaliseRetention(retentionRate);
  return 1 - Math.pow(r, Math.floor(month));
}

/** Value one customer has earned by the end of `month`. Never above `valuePerFtd`. */
export function valuePerFtdByMonth(valuePerFtd: number, retentionRate: number, month: number): number {
  return Math.max(0, valuePerFtd) * cumulativeValueShare(retentionRate, month);
}

export interface CohortNgrInput {
  /** Lifetime NGR of one FTD: one figure for every month, or one per month's cohort. */
  valuePerFtd: number | number[];
  /** Monthly retention rate (0-1). */
  retentionRate: number;
  /** New FTDs acquired in month 1, 2, 3, ... */
  ftdsByMonth: number[];
}

/**
 * NGR earned in each month by every cohort acquired so far: the cohort of month c earns
 * `ftds * valuePerFtd * share(t - c + 1)` in month t. One entry per entry of `ftdsByMonth`.
 */
export function cohortMonthlyNgr({ valuePerFtd, retentionRate, ftdsByMonth }: CohortNgrInput): number[] {
  const valueOf = (cohort: number) => {
    const value = Array.isArray(valuePerFtd) ? valuePerFtd[cohort] : valuePerFtd;
    return Number.isFinite(value) ? Math.max(0, value as number) : 0;
  };
  return ftdsByMonth.map((_, t) => {
    let ngr = 0;
    for (let cohort = 0; cohort <= t; cohort += 1) {
      const ftds = Number.isFinite(ftdsByMonth[cohort]) ? Math.max(0, ftdsByMonth[cohort]) : 0;
      ngr += ftds * valueOf(cohort) * monthlyValueShare(retentionRate, t - cohort + 1);
    }
    return ngr;
  });
}

/**
 * Cohort payback: the first month in which the cumulative NGR of one FTD covers what that FTD
 * cost to acquire. null when it never does (lifetime value at or below the cost) or when either
 * figure is missing.
 */
export function cohortPaybackMonth(
  valuePerFtd: number,
  retentionRate: number,
  costPerFtd: number | null | undefined
): number | null {
  if (!Number.isFinite(valuePerFtd) || valuePerFtd <= 0) return null;
  if (costPerFtd === null || costPerFtd === undefined || !Number.isFinite(costPerFtd) || costPerFtd <= 0) return null;
  const r = normaliseRetention(retentionRate);
  // Month 1 alone earns (1 - r) of the value.
  if (valuePerFtd * (1 - r) >= costPerFtd) return 1;
  // The cumulative value approaches the lifetime value without ever exceeding it.
  if (valuePerFtd <= costPerFtd || r <= 0) return null;
  // Smallest m with value * (1 - r^m) >= cost.
  let month = Math.max(1, Math.ceil(Math.log(1 - costPerFtd / valuePerFtd) / Math.log(r) - 1e-9));
  while (valuePerFtdByMonth(valuePerFtd, r, month) < costPerFtd) month += 1;
  return month;
}

/**
 * The customer-value lab's churn stress, read the way the response-curve engine reads it: churn
 * `speed` times as fast turns retention r into r^speed (1 = unchanged). A month of an active
 * customer is worth the same, so faster churn also lowers the lifetime value.
 */
export function stressRetention(
  retentionRate: number,
  speed: number
): { retentionRate: number; lifetimeMultiplier: number } {
  const r = normaliseRetention(retentionRate);
  const safeSpeed = Number.isFinite(speed) ? Math.max(0.01, speed) : 1;
  const stressed = normaliseRetention(Math.pow(r, safeSpeed));
  return { retentionRate: stressed, lifetimeMultiplier: (1 - r) / (1 - stressed) };
}
