// Wording for the cohort payback: the first month in which the cumulative value of one customer
// covers what that customer cost. iGaming plans know the whole lifetime value (cohort-value.ts),
// so "no payback" there means never; other industries only look 12 months ahead.

/** The badge next to the 12-month projection. */
export function paybackBadgeText(paybackMonth: number | null, vertical: string | null | undefined): string {
  if (paybackMonth !== null) return `Pays back in month ${paybackMonth}`;
  return vertical === 'igaming'
    ? 'No payback: lifetime value per FTD is below its cost'
    : 'No payback within 12 months';
}

/** The payback figure on the report and plan pages. */
export function paybackPeriodText(paybackMonth: number | null, vertical: string | null | undefined): string {
  if (paybackMonth) return `${paybackMonth} months`;
  return vertical === 'igaming' ? 'Never' : '12+ months';
}
