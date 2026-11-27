import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { computePlanResult } from '@/engine/use-plan-result';
import { useMediaPlanStore } from '@/hooks/use-media-plan-store';
import { applyOnboardingPlan } from '@/lib/onboarding-apply';
import { generatePlan } from '@/lib/plan-generator';
import { cleanup, click, mount } from '@/test/mount';
import { ChannelEditor } from './ChannelEditor';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// The "Configure" button of the Channels tab: it opens the channel's editor, and what the editor
// writes reaches the plan's figures.
const store = () => useMediaPlanStore.getState();
const open = async (model: string) => {
  const channel = store().channels.find((c) => c.buyingModel === model)!;
  const el = await mount(
    <ThemeProvider>
      <CurrencyProvider>
        <ChannelEditor channel={channel} />
      </CurrencyProvider>
    </ThemeProvider>
  );
  const button = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Configure'))!;
  expect(button).toBeDefined();
  await click(button);
  return { channel, text: () => document.body.textContent ?? '' };
};

describe('Channels: Configure', () => {
  beforeEach(() => {
    localStorage.clear();
    const plan = generatePlan({ industry: 'igaming', monthlyBudget: 50000 });
    applyOnboardingPlan({ vertical: 'igaming', subvertical: 'casino', budget: 50000, geos: [], generatedPlan: plan });
  });
  afterEach(cleanup);

  it('opens the editor with the channel name, buying model, price and value per FTD', async () => {
    const { channel, text } = await open('CPM');
    expect(text()).toContain(channel.name);
    expect(text()).toContain('Buying Model');
    expect(text()).toContain('CPM Price');
    expect(text()).toContain('Lifetime NGR per FTD');
  });

  it('a CPA deal shows the monthly cap and no saturation ceiling; a CPM channel the reverse', async () => {
    const cpa = await open('CPA');
    expect(cpa.text()).toContain('Max FTD per month');
    expect(cpa.text()).not.toContain('Enable Saturation Decay');
    await cleanup();
    const cpm = await open('CPM');
    expect(cpm.text()).toContain('Enable Saturation Decay');
    expect(cpm.text()).not.toContain('Max FTD per month');
  });

  it('typing a cap in the editor caps the channel in the plan', async () => {
    const { channel } = await open('CPA');
    const before = computePlanResult(store()).channels.find((c) => c.id === channel.id)!.metrics.conversions;
    const input = [...document.body.querySelectorAll('input')].find((i) => i.placeholder === 'No cap')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    const { act } = await import('react');
    await act(async () => {
      setter.call(input, '10');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const after = computePlanResult(store()).channels.find((c) => c.id === channel.id)!.metrics;
    expect(before).toBeGreaterThan(10);
    expect(after.conversions).toBe(10);
    expect(after.unspent).toBeGreaterThan(0);
  });
});
