import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  CurrencyProvider,
  DEFAULT_EUR_TO_USD,
  SELECTABLE_CURRENCIES,
  cleanConversionRate,
  useCurrency,
} from '@/contexts/CurrencyContext';
import { computePlanResult } from '@/engine/use-plan-result';
import { computeTimelineResult } from '@/engine';
import { useMediaPlanStore } from '@/hooks/use-media-plan-store';
import { useMultiMonthStore } from '@/hooks/use-multi-month-store';
import { buildCsvFromResult } from '@/lib/export-service';
import { applyOnboardingPlan } from '@/lib/onboarding-apply';
import { generatePlan } from '@/lib/plan-generator';
import { buildSharePayload } from '@/lib/share-link';
import { calculateUnifiedMetrics, type ChannelTypeConfig } from '@/types/channel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const plan = () => useMediaPlanStore.getState();
const result = () => computePlanResult(plan());
const channelOf = (model: string) => plan().channels.find((c) => c.buyingModel === model)!;
const metricsOf = (id: string) => result().channels.find((c) => c.id === id)!.metrics;

beforeEach(() => {
  localStorage.clear();
  const generated = generatePlan({ industry: 'igaming', monthlyBudget: 50000 });
  applyOnboardingPlan({ vertical: 'igaming', subvertical: 'casino', budget: 50000, geos: [], generatedPlan: generated });
  useMultiMonthStore.setState({ planningMonths: 6, includeSoftLaunch: true, progressionPattern: 'linear', monthsCustomized: false });
  useMultiMonthStore.getState().generateMonths();
});

// B1: the saturation ceiling is a visible, editable input on every buying model except CPA.
describe('B1 diminishing-returns ceiling', () => {
  it.each(['CPM', 'CPC', 'HYBRID', 'FLAT_FEE', 'RETAINER'] as const)('%s: a lower ceiling buys fewer FTDs, no ceiling buys more', (model) => {
    const channel = channelOf(model);
    const ceiling = channel.typeConfig.baselineMetrics.saturationCeiling!;
    const before = metricsOf(channel.id).conversions;
    plan().updateChannelConfigField(channel.id, 'baselineMetrics', { saturationCeiling: ceiling / 2 });
    const lower = metricsOf(channel.id).conversions;
    plan().updateChannelConfigField(channel.id, 'baselineMetrics', { saturationCeiling: 0 });
    const off = metricsOf(channel.id).conversions;
    expect(lower).toBeLessThan(before);
    expect(off).toBeGreaterThan(before);
  });

  it('CPA: the ceiling changes nothing (the field is not shown for it)', () => {
    const channel = channelOf('CPA');
    const before = metricsOf(channel.id);
    plan().updateChannelConfigField(channel.id, 'baselineMetrics', { saturationCeiling: 1 });
    expect(metricsOf(channel.id)).toEqual(before);
  });
});

// B2: optional monthly cap on a CPA deal.
describe('B2 Max FTD per month on CPA deals', () => {
  const cpa: ChannelTypeConfig = { family: 'affiliate', buyingModel: 'CPA', price: 200, baselineMetrics: {} };

  it('empty: FTDs = budget / CPA, nothing unspent', () => {
    const m = calculateUnifiedMetrics(cpa, 20000, 150);
    expect(m.ftds).toBe(100);
    expect(m.spend).toBe(20000);
    expect(m.unspent).toBe(0);
  });

  it('with a cap: FTDs = min(budget / CPA, cap), the rest of the budget is unspent, the price holds', () => {
    const capped = { ...cpa, baselineMetrics: { maxConversions: 60 } };
    const m = calculateUnifiedMetrics(capped, 20000, 150);
    expect(m.ftds).toBe(60);
    expect(m.spend).toBe(12000);
    expect(m.unspent).toBe(8000);
    expect(m.cpa).toBe(200);
    // A cap above what the budget buys does nothing.
    expect(calculateUnifiedMetrics({ ...cpa, baselineMetrics: { maxConversions: 500 } }, 20000, 150).ftds).toBe(100);
  });

  it('in a plan: only the capped channel changes; the unspent budget is reported, not moved', () => {
    const before = result();
    const channel = channelOf('CPA');
    const row = metricsOf(channel.id);
    const cap = Math.floor(row.conversions / 2);
    plan().updateChannelConfigField(channel.id, 'baselineMetrics', { maxConversions: cap });
    const after = result();
    const capped = metricsOf(channel.id);
    expect(capped.conversions).toBe(cap);
    expect(capped.spend).toBeCloseTo(cap * 200, 6);
    expect(capped.unspent!).toBeCloseTo(row.spend - cap * 200, 6);
    expect(capped.cpa).toBeCloseTo(200, 6);
    after.channels
      .filter((c) => c.id !== channel.id)
      .forEach((c) => expect(c.metrics).toEqual(before.channels.find((b) => b.id === c.id)!.metrics));
    expect(after.totals.totalSpend).toBeCloseTo(before.totals.totalSpend - capped.unspent!, 6);
    // Timeline month 1 still is the Overview month.
    const month1 = computeTimelineResult(plan(), useMultiMonthStore.getState()).plan.months[0];
    expect(month1.spend).toBeCloseTo(after.totals.totalSpend, 4);
    expect(month1.conversions).toBeCloseTo(after.totals.totalConversions, 6);
    // Clearing the field removes the cap.
    plan().updateChannelConfigField(channel.id, 'baselineMetrics', { maxConversions: undefined });
    expect(metricsOf(channel.id).conversions).toBeCloseTo(row.conversions, 6);
  });

  it('generator: a CPA deal is not limited by the old saturation ceiling and gets no "pinned" warning', () => {
    // 90% of 200,000 on the CPA deal is far above its old 80,000 ceiling.
    const pinned = generatePlan({ industry: 'igaming', monthlyBudget: 200000, shareOverrides: { 'affiliate-cpa': 90 } });
    expect(pinned.warnings.join(' ')).not.toContain('Affiliates - CPA is pinned above its saturation point');
    // Other models still get the warning.
    const other = generatePlan({ industry: 'igaming', monthlyBudget: 200000, shareOverrides: { retargeting: 50 } });
    expect(other.warnings.join(' ')).toContain('Retargeting (Pixel) is pinned above its saturation point');
    // With a budget that used to hit the ceiling, the CPA deal now takes more than 80,000.
    const big = generatePlan({ industry: 'igaming', monthlyBudget: 1000000 });
    const cpaChannel = big.channels.find((c) => c.buyingModel === 'CPA')!;
    expect((cpaChannel.allocationPct / 100) * big.totalBudget).toBeGreaterThan(80000);
  });
});

// B3: EUR and USD with an editable conversion rate.
describe('B3 currency', () => {
  const read = (setup: (c: ReturnType<typeof useCurrency>) => void = () => {}) => {
    let ctx!: ReturnType<typeof useCurrency>;
    let applied = false;
    function Probe() {
      ctx = useCurrency();
      return null;
    }
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => root.render(<CurrencyProvider><Probe /></CurrencyProvider>));
    if (!applied) {
      applied = true;
      act(() => setup(ctx));
    }
    const value = ctx;
    act(() => root.unmount());
    return value;
  };

  it('offers EUR and USD, 1.08 by default', () => {
    expect(SELECTABLE_CURRENCIES).toEqual(['EUR', 'USD']);
    expect(DEFAULT_EUR_TO_USD).toBe(1.08);
    const eur = read();
    expect(eur.code).toBe('EUR');
    expect(eur.rate).toBe(1);
    expect(eur.format(50000)).toBe('€50,000');
    expect(eur.toInput(123.456789)).toBe(123.456789);
  });

  it('USD converts every amount shown and takes inputs in USD', () => {
    const usd = read((c) => c.setCode('USD'));
    expect(usd.rate).toBe(1.08);
    expect(usd.format(50000)).toBe('$54,000');
    expect(usd.toInput(200)).toBe(216);
    expect(usd.fromDisplay(216)).toBeCloseTo(200, 9);
  });

  it('the rate is editable and remembered; a bad rate falls back to the default', () => {
    read((c) => {
      c.setCode('USD');
      c.setEurToUsd(1.25);
    });
    const again = read();
    expect(again.code).toBe('USD');
    expect(again.format(100)).toBe('$125');
    expect(cleanConversionRate(0)).toBe(1.08);
    expect(cleanConversionRate(-3)).toBe(1.08);
    expect(cleanConversionRate('abc')).toBe(1.08);
  });

  it('a currency no longer offered falls back to EUR', () => {
    localStorage.setItem('app_currency', 'GBP');
    expect(read().code).toBe('EUR');
  });

  it('ratios do not move with the currency: the engine result is the same, exported amounts are converted', () => {
    const r = result();
    const eurCsv = buildCsvFromResult(r, plan().totalBudget, { currencySymbol: '€', formatCurrency: (v) => `EUR ${v.toFixed(2)}` });
    localStorage.setItem('app_currency', 'USD');
    const usd = read();
    expect(result()).toEqual(r);
    const usdCsv = buildCsvFromResult(result(), plan().totalBudget, { currencySymbol: '$', formatCurrency: usd.format });
    const row = (csv: string, name: string) => csv.split('\n').find((line) => line.startsWith(`"${name}"`))!.split('","').map((c) => c.replace(/"/g, ''));
    const name = r.channels.find((c) => c.buyingModel === 'CPA')!.name;
    const [eurRow, usdRow] = [row(eurCsv, name), row(usdCsv, name)];
    // Columns: ..., Spend (5), ..., CPA (9), Cohort lifetime value (10), Lifetime ROAS (11)
    expect(Number(usdRow[5])).toBeCloseTo(Number(eurRow[5]) * 1.08, 1);
    expect(Number(usdRow[9])).toBeCloseTo(Number(eurRow[9]) * 1.08, 1);
    expect(Number(usdRow[10])).toBeCloseTo(Number(eurRow[10]) * 1.08, 1);
    expect(usdRow[11]).toBe(eurRow[11]);
    expect(usdCsv).toContain('"Currency","USD (1 EUR = 1.08 USD)"');
    expect(usdCsv).toContain(`"Total Budget","${usd.format(plan().totalBudget)}"`);
    expect(eurCsv).toContain('"Currency","EUR"');
    // LTV:CAC and payback are engine figures: identical in both currencies.
    expect(usdCsv.match(/"Base","[^"]*","[^"]*","([^"]*)"/)![1]).toBe(eurCsv.match(/"Base","[^"]*","[^"]*","([^"]*)"/)![1]);
  });

  it('a share link carries the currency and its rate', () => {
    expect(buildSharePayload(plan(), 'USD', 1.08)).toMatchObject({ currency: 'USD', currencyRate: 1.08 });
    expect(buildSharePayload(plan(), 'EUR').currencyRate).toBe(1);
  });
});
