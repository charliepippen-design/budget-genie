import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SavedScenarioComparison } from '@/components/dashboard/SavedScenarioComparison';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import { computePlanResult } from '@/engine/use-plan-result';
import { useMediaPlanStore } from '@/hooks/use-media-plan-store';
import { applyOnboardingPlan } from '@/lib/onboarding-apply';
import { generatePlan } from '@/lib/plan-generator';
import { compareSavedScenarios } from '@/lib/scenario-comparison';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The comparison used to read the Timeline's scenarios, which no screen can save, so it stayed on
// "Save at least one scenario" whatever was saved in the Scenarios tab. It now reads that tab's own list.
let container: HTMLDivElement;
let root: Root;
const store = () => useMediaPlanStore.getState();
const mount = () => act(() => root.render(<CurrencyProvider><SavedScenarioComparison /></CurrencyProvider>));

beforeEach(() => {
  localStorage.clear();
  const plan = generatePlan({ industry: 'igaming', monthlyBudget: 50000 });
  applyOnboardingPlan({ vertical: 'igaming', subvertical: 'casino', budget: 50000, geos: [], generatedPlan: plan });
  useMediaPlanStore.setState({ presets: [] });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Scenario Comparison (Scenarios tab)', () => {
  it('asks for two scenarios with none or one saved', () => {
    mount();
    expect(container.textContent).toContain('Save at least two scenarios');
    act(() => store().savePreset('Scenario A'));
    expect(container.textContent).toContain('Save at least two scenarios');
    expect(container.textContent).toContain('1 saved: Scenario A');
    expect(container.querySelector('[data-testid="scenario-comparison"]')).toBeNull();
  });

  it('turns on with two saved scenarios and shows the key figures side by side', () => {
    act(() => {
      store().savePreset('Scenario A');
      store().setTotalBudget(80000);
      store().savePreset('Scenario B');
    });
    mount();
    const table = container.querySelector('[data-testid="scenario-comparison"]')!;
    expect(table).not.toBeNull();
    const text = table.textContent!;
    ['Scenario A', 'Scenario B', 'Budget / month', 'FTDs', 'Cost per FTD', 'Lifetime ROAS', 'Net / month', 'Payback'].forEach(
      (label) => expect(text).toContain(label)
    );
    expect(text).toContain('€50,000');
    expect(text).toContain('€80,000');
  });

  it('each column is what the scenario shows when loaded; a third (optimised) scenario adds a column', () => {
    act(() => {
      store().savePreset('Scenario A');
      store().setTotalBudget(80000);
      store().savePreset('Scenario B');
      store().setGlobalMultipliers({ retentionRate: 0.7 });
      store().savePreset('Optimized 10:00');
    });
    const figures = compareSavedScenarios(store().presets, 'igaming');
    expect(figures.map((f) => f.name)).toEqual(['Scenario A', 'Scenario B', 'Optimized 10:00']);
    expect(figures[0].budget).toBe(50000);
    expect(figures[1].conversions).toBeGreaterThan(figures[0].conversions);
    // Slower payout (higher retention): same lifetime ROAS, lower month-1 net.
    expect(figures[2].lifetimeRoas).toBeCloseTo(figures[1].lifetimeRoas, 9);
    expect(figures[2].netPerMonth!).toBeLessThan(figures[1].netPerMonth!);

    act(() => store().loadPreset('Scenario A'));
    const live = computePlanResult(store());
    expect(figures[0].conversions).toBeCloseTo(live.totals.totalConversions, 9);
    expect(figures[0].costPerConversion!).toBeCloseTo(live.totals.blendedCpa!, 9);
    expect(figures[0].lifetimeRoas).toBeCloseTo(live.roas.lifetime, 9);
    expect(figures[0].netPerMonth!).toBeCloseTo(live.economics.netValuePerMonth, 6);
    expect(figures[0].paybackMonth).toBe(live.customerValue.paybackMonth);

    mount();
    expect(container.querySelectorAll('[data-testid="scenario-comparison"] thead th')).toHaveLength(4);
  });
});
