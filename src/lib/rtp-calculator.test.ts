import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RTP_INPUTS,
  MAX_AMOUNT,
  REQUIRED_MESSAGE,
  calculateRtp,
  computeActualRtp,
  computeBonus,
  computeCore,
  formatRtpMoney,
  formatRtpPct,
  parseField,
  readField,
  rules,
  type RtpInputs,
} from './rtp-calculator';

const EMPTY_OPTIONAL = { bonus: '', wagering: '', contribution: '', payouts: '', stakes: '' };
const inputs = (over: Partial<RtpInputs>): RtpInputs => ({ rtp: '96', wagered: '1000', ...EMPTY_OPTIONAL, ...over });

// The same four samples used to check the calculator on igamingperform.com.
describe('the four website samples', () => {
  it('RTP 96 on 1,000: house edge 4%, payouts 960, expected loss 40', () => {
    expect(computeCore(96, 1000)).toEqual({ playerReturnPct: 96, houseEdgePct: 4, expectedPayouts: 960, expectedLoss: 40 });

    const r = calculateRtp(inputs({ rtp: '96', wagered: '1000' }));
    expect(formatRtpPct(r.playerReturnPct)).toBe('96.00%');
    expect(formatRtpPct(r.houseEdgePct)).toBe('4.00%');
    expect(formatRtpMoney(r.expectedPayouts, 'USD')).toBe('$960.00');
    expect(formatRtpMoney(r.expectedLoss, 'USD')).toBe('$40.00');
    expect(r.bonus).toBeNull();
    expect(r.actualRtpPct).toBeNull();
    expect(Object.values(r.errors).join('')).toBe('');
  });

  it('RTP 97.5 on 25,000: house edge 2.5%, payouts 24,375, expected loss 625', () => {
    const core = computeCore(97.5, 25000);
    expect(core.houseEdgePct).toBe(2.5);
    expect(core.expectedPayouts).toBeCloseTo(24375, 8);
    expect(core.expectedLoss).toBeCloseTo(625, 8);

    const r = calculateRtp(inputs({ rtp: '97.5', wagered: '25000' }));
    expect(formatRtpPct(r.playerReturnPct)).toBe('97.50%');
    expect(formatRtpPct(r.houseEdgePct)).toBe('2.50%');
    expect(formatRtpMoney(r.expectedPayouts, 'EUR')).toBe('€24,375.00');
    expect(formatRtpMoney(r.expectedLoss, 'EUR')).toBe('€625.00');
  });

  it('RTP 94 on 500, with payouts 1,240 on stakes 1,000: loss 30, actual RTP 124%', () => {
    const core = computeCore(94, 500);
    expect(core.houseEdgePct).toBe(6);
    expect(core.expectedPayouts).toBeCloseTo(470, 8);
    expect(core.expectedLoss).toBeCloseTo(30, 8);
    expect(computeActualRtp(1240, 1000)).toBeCloseTo(124, 8);

    const r = calculateRtp(inputs({ rtp: '94', wagered: '500', payouts: '1240', stakes: '1000' }));
    expect(formatRtpPct(r.houseEdgePct)).toBe('6.00%');
    expect(formatRtpMoney(r.expectedPayouts, 'USD')).toBe('$470.00');
    expect(formatRtpMoney(r.expectedLoss, 'USD')).toBe('$30.00');
    // Above 100%: players won more than they staked in that sample. It is shown, not refused.
    expect(formatRtpPct(r.actualRtpPct)).toBe('124.00%');
    expect(r.errors.payouts).toBe('');
  });

  it('RTP 96 with a bonus of 200 at 35x and 50% contribution: turnover 14,000, loss 560, value -360', () => {
    const b = computeBonus(200, 35, 50, 4);
    expect(b.requiredTurnover).toBeCloseTo(14000, 8);
    expect(b.expectedLoss).toBeCloseTo(560, 8);
    expect(b.bonusValue).toBeCloseTo(-360, 8);

    const r = calculateRtp(inputs({ rtp: '96', bonus: '200', wagering: '35', contribution: '50' }));
    expect(formatRtpMoney(r.bonus!.requiredTurnover, 'USD')).toBe('$14,000.00');
    expect(formatRtpMoney(r.bonus!.expectedLoss, 'USD')).toBe('$560.00');
    expect(formatRtpMoney(r.bonus!.bonusValue, 'USD')).toBe('-$360.00');
    expect(formatRtpMoney(r.bonus!.bonusValue, 'USDT')).toBe('-360.00 USDT');
  });
});

describe('the numbers the calculator opens with', () => {
  it('match the static results printed on the website page', () => {
    const r = calculateRtp(DEFAULT_RTP_INPUTS);
    expect(formatRtpPct(r.playerReturnPct)).toBe('96.00%');
    expect(formatRtpPct(r.houseEdgePct)).toBe('4.00%');
    expect(formatRtpMoney(r.expectedPayouts, 'USD')).toBe('$960.00');
    expect(formatRtpMoney(r.expectedLoss, 'USD')).toBe('$40.00');
    expect(formatRtpMoney(r.bonus!.requiredTurnover, 'USD')).toBe('$3,500.00');
    expect(formatRtpMoney(r.bonus!.expectedLoss, 'USD')).toBe('$140.00');
    expect(formatRtpMoney(r.bonus!.bonusValue, 'USD')).toBe('-$40.00');
    expect(formatRtpPct(r.actualRtpPct)).toBe('95.00%');
  });
});

describe('percentages are typed as percentages', () => {
  it('96 means 96%, and 0.96 means 0.96% (never a 0 to 1 rate)', () => {
    const r = calculateRtp(inputs({ rtp: '0.96', wagered: '1000' }));
    expect(r.playerReturnPct).toBe(0.96);
    expect(r.houseEdgePct).toBeCloseTo(99.04, 10);
    expect(r.expectedPayouts).toBeCloseTo(9.6, 10);
  });

  it('does not use the plan helpers (parseRateInput) or the plan store', () => {
    const src = readFileSync('src/lib/rtp-calculator.ts', 'utf8');
    expect(src).not.toMatch(/^import /m);
    expect(src).not.toMatch(/parseRateInput\(/);
  });
});

describe('parseField', () => {
  it('accepts plain numbers, a decimal comma and surrounding spaces', () => {
    expect(parseField('96')).toEqual({ empty: false, value: 96 });
    expect(parseField(' 97,5 ')).toEqual({ empty: false, value: 97.5 });
    expect(parseField('.5')).toEqual({ empty: false, value: 0.5 });
    expect(parseField('5.')).toEqual({ empty: false, value: 5 });
    expect(parseField('+3')).toEqual({ empty: false, value: 3 });
    expect(parseField('-3')).toEqual({ empty: false, value: -3 });
  });

  it('reports empty text as empty', () => {
    for (const raw of ['', '   ', null, undefined]) {
      const p = parseField(raw);
      expect(p.empty).toBe(true);
      expect(p.value).toBeNaN();
    }
  });

  it.each(['abc', '96%', '1e3', '1,000.50', '1 000', '0x10', 'Infinity', 'NaN', '--5', '5..2'])(
    'refuses %s as not a plain number',
    (raw) => {
      const p = parseField(raw);
      expect(p.empty).toBe(false);
      expect(p.value).toBeNaN();
    }
  );
});

describe('validation rules', () => {
  it('RTP: 0 to 100 inclusive', () => {
    expect(rules.rtp(0)).toBe('');
    expect(rules.rtp(100)).toBe('');
    for (const v of [-0.01, 100.01, NaN]) expect(rules.rtp(v)).toBe('Enter an RTP between 0 and 100.');
  });

  it('amounts above 0, up to the ceiling', () => {
    expect(rules.positive(0.01)).toBe('');
    expect(rules.positive(MAX_AMOUNT)).toBe('');
    for (const v of [0, -1, MAX_AMOUNT + 1, NaN]) expect(rules.positive(v)).toBe('Enter a number above 0.');
  });

  it('payouts may be 0', () => {
    expect(rules.zeroOrMore(0)).toBe('');
    for (const v of [-1, MAX_AMOUNT + 1, NaN]) expect(rules.zeroOrMore(v)).toBe('Enter 0 or a positive number.');
  });

  it('contribution: above 0 and up to 100', () => {
    expect(rules.contribution(100)).toBe('');
    expect(rules.contribution(0.5)).toBe('');
    for (const v of [0, 100.1, -5, NaN]) expect(rules.contribution(v)).toBe('Enter a contribution above 0 and up to 100.');
  });

  it('an empty required field is an error, an empty optional one is silent', () => {
    expect(readField('', rules.rtp, false)).toEqual({ value: null, error: REQUIRED_MESSAGE });
    expect(readField('', rules.positive, true)).toEqual({ value: null, error: '' });
    expect(readField('abc', rules.positive, true)).toEqual({ value: null, error: 'Enter a number above 0.' });
    expect(readField('12,5', rules.positive, true)).toEqual({ value: 12.5, error: '' });
  });
});

describe('what shows when inputs are missing or wrong', () => {
  it('a valid RTP alone still gives player return and house edge, but no money figures', () => {
    const r = calculateRtp(inputs({ wagered: '' }));
    expect(r.errors.wagered).toBe(REQUIRED_MESSAGE);
    expect(r.houseEdgePct).toBe(4);
    expect(r.expectedPayouts).toBeNull();
    expect(r.expectedLoss).toBeNull();
    expect(formatRtpMoney(r.expectedLoss, 'USD')).toBe('-');
  });

  it('an invalid RTP blanks every figure that depends on it, including the bonus', () => {
    const r = calculateRtp({ ...DEFAULT_RTP_INPUTS, rtp: '101' });
    expect(r.errors.rtp).toBe('Enter an RTP between 0 and 100.');
    expect(r.playerReturnPct).toBeNull();
    expect(r.houseEdgePct).toBeNull();
    expect(r.expectedPayouts).toBeNull();
    expect(r.bonus).toBeNull();
    // The actual RTP does not depend on the theoretical one.
    expect(r.actualRtpPct).toBe(95);
    expect(formatRtpPct(r.houseEdgePct)).toBe('-');
  });

  it('the bonus block needs all three of its fields', () => {
    expect(calculateRtp(inputs({ bonus: '200', wagering: '35' })).bonus).toBeNull();
    expect(calculateRtp(inputs({ bonus: '200', contribution: '50' })).bonus).toBeNull();
    const zero = calculateRtp(inputs({ bonus: '200', wagering: '35', contribution: '0' }));
    expect(zero.errors.contribution).toBe('Enter a contribution above 0 and up to 100.');
    expect(zero.bonus).toBeNull(); // never a division by zero
  });

  it('the actual RTP needs stakes above 0', () => {
    const r = calculateRtp(inputs({ payouts: '950', stakes: '0' }));
    expect(r.errors.stakes).toBe('Enter a number above 0.');
    expect(r.actualRtpPct).toBeNull();
    expect(calculateRtp(inputs({ payouts: '0', stakes: '1000' })).actualRtpPct).toBe(0);
  });

  it('edge RTPs: 100% leaves nothing to the house, 0% leaves everything', () => {
    expect(computeCore(100, 1000)).toMatchObject({ houseEdgePct: 0, expectedPayouts: 1000, expectedLoss: 0 });
    expect(computeCore(0, 1000)).toMatchObject({ houseEdgePct: 100, expectedPayouts: 0, expectedLoss: 1000 });
    // No house edge: the whole bonus is left for the player.
    expect(computeBonus(100, 35, 100, 0).bonusValue).toBe(100);
  });
});

describe('formats', () => {
  it('money: two decimals, thousands separators, the sign before the currency mark', () => {
    expect(formatRtpMoney(1234567.891, 'USD')).toBe('$1,234,567.89');
    expect(formatRtpMoney(-40, 'EUR')).toBe('-€40.00');
    expect(formatRtpMoney(3500, 'USDT')).toBe('3,500.00 USDT');
    expect(formatRtpMoney(NaN, 'USD')).toBe('-');
    expect(formatRtpMoney(null, 'USD')).toBe('-');
  });

  it('percentages: two decimals', () => {
    expect(formatRtpPct(2.5)).toBe('2.50%');
    expect(formatRtpPct(Infinity)).toBe('-');
    expect(formatRtpPct(null)).toBe('-');
  });
});
