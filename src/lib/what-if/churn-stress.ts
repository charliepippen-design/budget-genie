import { REFERENCE_CHURN_RATE } from '@/lib/planning-insights';

// The lab's churn slider on iGaming plans. Those plans take churn from the retention rate in
// Assumptions, so the slider is a stress relative to it, not a churn rate of its own.

/** The slider's neutral position, in %: here the lab runs on the plan's own churn. */
export const CHURN_STRESS_NEUTRAL_PCT = REFERENCE_CHURN_RATE * 100;

/** How many times faster than the plan players churn at this slider position (1 = the plan). */
export const churnStressMultiplier = (sliderPct: number) => sliderPct / CHURN_STRESS_NEUTRAL_PCT;

export const CHURN_STRESS_TOOLTIP =
  "Stress test, relative to the plan. 1.00x is the plan's own monthly churn (1 minus the retention rate in Assumptions). 2.00x means players leave twice as fast. The badge above shows the monthly churn actually used.";
