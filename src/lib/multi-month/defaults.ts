import type { ChannelMonthConfig, GlobalPlanSettings, OptimizationConstraints, ProgressionPattern } from './types';

// ========== DEFAULT DATA ==========

export const DEFAULT_CHANNELS: ChannelMonthConfig[] = [
  {
    channelId: 'seo-tech',
    name: 'SEO - Tech Audit',
    category: 'SEO/Content',
    allocationPct: 2.33,
    cpm: 2.5,
    ctr: 0.8,
    cr: 2.5,
    roas: 3.2,
    impressionMode: 'CPM',
    fixedImpressions: 100000,
    locked: false,
  },
  {
    channelId: 'seo-content',
    name: 'SEO - Content',
    category: 'SEO/Content',
    allocationPct: 6.98,
    cpm: 1.8,
    ctr: 1.2,
    cr: 2.5,
    roas: 4.5,
    impressionMode: 'CPM',
    fixedImpressions: 100000,
    locked: false,
  },
  {
    channelId: 'seo-backlinks',
    name: 'SEO - Backlinks',
    category: 'SEO/Content',
    allocationPct: 4.65,
    cpm: 3.5,
    ctr: 0.5,
    cr: 2.5,
    roas: 2.8,
    impressionMode: 'CPM',
    fixedImpressions: 100000,
    locked: false,
  },
  {
    channelId: 'paid-native',
    name: 'Paid - Native Ads',
    category: 'Display/Programmatic',
    allocationPct: 11.63,
    cpm: 4.2,
    ctr: 0.35,
    cr: 2.5,
    roas: 1.8,
    impressionMode: 'CPM',
    fixedImpressions: 100000,
    locked: false,
  },
  {
    channelId: 'paid-push',
    name: 'Paid - Push',
    category: 'Display/Programmatic',
    allocationPct: 6.98,
    cpm: 1.2,
    ctr: 2.5,
    cr: 2.5,
    roas: 2.2,
    impressionMode: 'CPM',
    fixedImpressions: 100000,
    locked: false,
  },
  {
    channelId: 'paid-programmatic',
    name: 'Paid - Display',
    category: 'Display/Programmatic',
    allocationPct: 4.65,
    cpm: 5.5,
    ctr: 0.15,
    cr: 2.5,
    roas: 1.5,
    impressionMode: 'CPM',
    fixedImpressions: 100000,
    locked: false,
  },
  {
    channelId: 'paid-retargeting',
    name: 'Paid - Retargeting',
    category: 'Display/Programmatic',
    allocationPct: 2.33,
    cpm: 8.0,
    ctr: 1.8,
    cr: 2.5,
    roas: 4.2,
    impressionMode: 'CPM',
    fixedImpressions: 100000,
    locked: false,
  },
  {
    channelId: 'affiliate-listing',
    name: 'Affiliate - Listing',
    category: 'Affiliate',
    allocationPct: 4.65,
    cpm: 15.0,
    ctr: 3.5,
    cr: 2.5,
    roas: 2.0,
    impressionMode: 'FIXED',
    fixedImpressions: 100000,
    locked: false,
  },
  {
    channelId: 'affiliate-cpa',
    name: 'Affiliate - CPA',
    category: 'Affiliate',
    allocationPct: 39.53,
    cpm: 25.0,
    ctr: 4.2,
    cr: 2.5,
    roas: 3.5,
    impressionMode: 'CPM',
    fixedImpressions: 100000,
    locked: false,
  },
  {
    channelId: 'influencer-retainers',
    name: 'Influencer - Retainers',
    category: 'Paid Social',
    allocationPct: 9.3,
    cpm: 12.0,
    ctr: 1.5,
    cr: 2.5,
    roas: 2.5,
    impressionMode: 'FIXED',
    fixedImpressions: 200000,
    locked: false,
  },
  {
    channelId: 'influencer-funds',
    name: 'Influencer - Play Funds',
    category: 'Paid Social',
    allocationPct: 6.98,
    cpm: 10.0,
    ctr: 2.0,
    cr: 2.5,
    roas: 3.0,
    impressionMode: 'FIXED',
    fixedImpressions: 200000,
    locked: false,
  },
];

/** Operating costs as a share of net revenue when the user has not set one. */
export const DEFAULT_OPERATING_COST_RATE = 0.15;

/** The rate the Timeline P&L uses: the setting, limited to 0-100%, or the default. */
export function operatingCostRateOf(settings: Pick<GlobalPlanSettings, 'operatingCostRate'>): number {
  const rate = settings.operatingCostRate;
  if (typeof rate !== 'number' || !Number.isFinite(rate)) return DEFAULT_OPERATING_COST_RATE;
  return Math.min(1, Math.max(0, rate));
}

export const DEFAULT_GLOBAL_SETTINGS: GlobalPlanSettings = {
  baseMonthlyBudget: 50000,
  growthRate: 10,
  growthType: 'linear',
  spendMultiplier: 1.0,
  defaultCpmOverride: null,
  ctrBump: 0,
  cpaTarget: null,
  roasTarget: null,
  operatingCostRate: DEFAULT_OPERATING_COST_RATE,
};

export const DEFAULT_CONSTRAINTS: OptimizationConstraints = {
  minTotalBudget: 50000,
  maxTotalBudget: 1000000,
  minMonthlyBudget: 10000,
  maxMonthlyBudget: 200000,
  breakEvenByMonth: null,
  maxCacTolerance: null,
  minRoasTarget: null,
  channelConstraints: {},
};

/**
 * The curves offered. 'linear' and 'custom' are not: both spread the budget exactly like 'flat'
 * (the engine has no formula of their own for them), so they were two more buttons for the same
 * result. Timelines saved with one of them keep working and show as Flat.
 */
export const SELECTABLE_PATTERNS: ProgressionPattern[] = [
  'flat',
  'exponential',
  'u-shaped',
  'inverse-u',
  'seasonal',
  'step',
  'aggressive-launch',
];
