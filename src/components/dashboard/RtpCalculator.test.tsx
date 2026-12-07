import { act } from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, mount } from '@/test/mount';
import { useMediaPlanStore } from '@/hooks/use-media-plan-store';
import { RtpCalculator } from './RtpCalculator';

afterEach(cleanup);

const out = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="rtp-out-${id}"]`)?.textContent;
const input = (el: HTMLElement, name: string) => el.querySelector<HTMLInputElement>(`[data-testid="rtp-${name}"]`)!;

/** Types into a controlled input the way a browser does. */
async function type(el: HTMLElement, name: string, value: string) {
  const node = input(el, name);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(node, value);
    node.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('RTP calculator tab', () => {
  it('opens with the same numbers and results as the website calculator', async () => {
    const el = await mount(<RtpCalculator />);
    expect(input(el, 'rtp').value).toBe('96');
    expect(input(el, 'wagered').value).toBe('1000');
    expect(out(el, 'player-return')).toBe('96.00%');
    expect(out(el, 'house-edge')).toBe('4.00%');
    expect(out(el, 'payouts')).toBe('$960.00');
    expect(out(el, 'loss')).toBe('$40.00');
    expect(out(el, 'volatility')).toBe('Medium');
    expect(out(el, 'turnover')).toBe('$3,500.00');
    expect(out(el, 'bonus-loss')).toBe('$140.00');
    expect(out(el, 'bonus-value')).toBe('-$40.00');
    expect(el.querySelector('[data-testid="rtp-out-bonus-note"]')?.textContent).toContain('Negative value');
    expect(out(el, 'actual-rtp')).toBe('95.00%');
  });

  it('recalculates as the user types (RTP 97.5 on 25,000; bonus 200 at 35x and 50%; payouts 1,240 on 1,000)', async () => {
    const el = await mount(<RtpCalculator />);
    await type(el, 'rtp', '97.5');
    await type(el, 'wagered', '25000');
    expect(out(el, 'house-edge')).toBe('2.50%');
    expect(out(el, 'payouts')).toBe('$24,375.00');
    expect(out(el, 'loss')).toBe('$625.00');

    await type(el, 'rtp', '96');
    await type(el, 'bonus', '200');
    await type(el, 'contribution', '50');
    expect(out(el, 'turnover')).toBe('$14,000.00');
    expect(out(el, 'bonus-loss')).toBe('$560.00');
    expect(out(el, 'bonus-value')).toBe('-$360.00');

    await type(el, 'payouts', '1240');
    expect(out(el, 'actual-rtp')).toBe('124.00%');
  });

  it('shows the inline message and a dash for a wrong value, and no bonus note for an empty bonus', async () => {
    const el = await mount(<RtpCalculator />);
    await type(el, 'rtp', '120');
    expect(input(el, 'rtp').getAttribute('aria-invalid')).toBe('true');
    expect(el.querySelector('[role="alert"]')?.textContent).toBe('Enter an RTP between 0 and 100.');
    expect(out(el, 'house-edge')).toBe('-');
    expect(out(el, 'loss')).toBe('-');
    expect(out(el, 'bonus-value')).toBe('-');

    await type(el, 'rtp', '');
    expect(el.querySelector('[role="alert"]')?.textContent).toBe('This field is required.');

    await type(el, 'rtp', '96');
    await type(el, 'bonus', '');
    expect(el.querySelectorAll('[role="alert"]')).toHaveLength(0); // optional block: empty is silent
    expect(out(el, 'turnover')).toBe('-');
    expect(el.querySelector('[data-testid="rtp-out-bonus-note"]')).toBeNull();
  });

  it('links to the website calculator and the GGR vs NGR article, with utm parameters', async () => {
    const el = await mount(<RtpCalculator />);
    const hrefs = [...el.querySelectorAll('[data-testid="rtp-links"] a')].map((a) => a.getAttribute('href'));
    const utm = '?utm_source=mediaplannerpro&utm_medium=app&utm_campaign=app_rtp_calculator_tab';
    expect(hrefs).toEqual([
      `https://igamingperform.com/tools/rtp-house-edge-calculator/${utm}`,
      `https://igamingperform.com/insights/ggr-vs-ngr-casino-margin/${utm}`,
    ]);
  });

  it('stands alone: typing in it never changes the plan, and it offers no "Use in plan"', async () => {
    const before = JSON.stringify(useMediaPlanStore.getState());
    const el = await mount(<RtpCalculator />);
    await type(el, 'rtp', '90');
    await type(el, 'bonus', '500');
    expect(JSON.stringify(useMediaPlanStore.getState())).toBe(before);
    expect(el.textContent).not.toMatch(/use in plan/i);
    expect([...el.querySelectorAll('button')].map((b) => b.textContent).join(' ')).not.toMatch(/apply|plan/i);

    // No plan store, no engine, no plan currency, no charts in the component or its maths.
    for (const file of ['src/components/dashboard/RtpCalculator.tsx', 'src/lib/rtp-calculator.ts']) {
      const imports = readFileSync(file, 'utf8').split('\n').filter((l) => /^import |from '/.test(l)).join('\n');
      expect(imports).not.toMatch(/use-media-plan-store|engine|CurrencyContext|recharts|igaming-revenue-model|plan-generator/);
    }
  });
});

describe('workspace tabs', () => {
  it('registers "RTP calculator" in WORKSPACE_TABS', () => {
    const src = readFileSync('src/components/dashboard/BudgetGenieAI.tsx', 'utf8');
    const tabs = src.slice(src.indexOf('const WORKSPACE_TABS = ['), src.indexOf('] as const;'));
    expect(tabs).toContain("{ id: 'rtp', label: 'RTP calculator', icon: Percent }");
    expect(src).toContain('<TabsContent value="rtp"');
  });
});
