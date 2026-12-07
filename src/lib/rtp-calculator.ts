// RTP and house edge calculator: the maths, the validation and the number formats.
//
// Source of truth: tools/rtp-calculator.js on igamingperform.com (the public calculator at
// https://igamingperform.com/tools/rtp-house-edge-calculator/). Same inputs, same outputs, same
// bonus wagering maths and same validation messages. Keep the two in step.
//
// Pure module: no plan store, no engine, no React. The house edge here is a property of a game
// (100 - RTP). It is not the plan's margin and not its bonusRate, and must never be mixed with them.
//
// Rates are typed as percentages: 96 means 96%, never 0.96.

/** Keeps every product far away from Infinity. */
export const MAX_AMOUNT = 1e12;

// ---------- Pure maths ----------

export interface CoreResult {
  playerReturnPct: number;
  houseEdgePct: number;
  expectedPayouts: number;
  expectedLoss: number;
}

/** Core figures. rtpPct is 0..100, wagered is > 0. */
export function computeCore(rtpPct: number, wagered: number): CoreResult {
  const houseEdgePct = 100 - rtpPct;
  return {
    playerReturnPct: rtpPct,
    houseEdgePct,
    expectedPayouts: (wagered * rtpPct) / 100,
    expectedLoss: (wagered * (100 - rtpPct)) / 100,
  };
}

/** Actual RTP % from real totals. stakes > 0, payouts >= 0. */
export function computeActualRtp(payouts: number, stakes: number): number {
  return (payouts / stakes) * 100;
}

export interface BonusResult {
  requiredTurnover: number;
  expectedLoss: number;
  bonusValue: number;
}

/** Bonus block. The wagering requirement applies to the bonus amount only. */
export function computeBonus(
  bonusAmount: number,
  wageringMultiplier: number,
  contributionPct: number,
  houseEdgePct: number
): BonusResult {
  const requiredTurnover = (bonusAmount * wageringMultiplier) / (contributionPct / 100);
  const expectedLoss = requiredTurnover * (houseEdgePct / 100);
  return {
    requiredTurnover,
    expectedLoss,
    bonusValue: bonusAmount - expectedLoss,
  };
}

// ---------- Reading typed values ----------

export interface ParsedField {
  empty: boolean;
  /** NaN when the text is not a plain finite number. */
  value: number;
}

/** Reads a typed value. A comma is accepted as the decimal mark; anything that is not a plain number is NaN. */
export function parseField(raw: unknown): ParsedField {
  const text = String(raw ?? '').trim().replace(',', '.');
  if (text === '') return { empty: true, value: NaN };
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(text)) return { empty: false, value: NaN };
  const value = Number(text);
  return { empty: false, value: Number.isFinite(value) ? value : NaN };
}

export type Rule = (value: number) => string;

/** Validation rules. Each returns an error message, or '' when the value is fine. */
export const rules = {
  rtp: (v: number) => (Number.isFinite(v) && v >= 0 && v <= 100 ? '' : 'Enter an RTP between 0 and 100.'),
  positive: (v: number) => (Number.isFinite(v) && v > 0 && v <= MAX_AMOUNT ? '' : 'Enter a number above 0.'),
  zeroOrMore: (v: number) => (Number.isFinite(v) && v >= 0 && v <= MAX_AMOUNT ? '' : 'Enter 0 or a positive number.'),
  contribution: (v: number) =>
    Number.isFinite(v) && v > 0 && v <= 100 ? '' : 'Enter a contribution above 0 and up to 100.',
} satisfies Record<string, Rule>;

export const REQUIRED_MESSAGE = 'This field is required.';

export interface FieldReading {
  /** The number, or null when the field is empty or invalid. */
  value: number | null;
  /** Inline message, '' when there is nothing to say. */
  error: string;
}

/** One field: an empty optional field is silent, an empty required one says so, otherwise the rule decides. */
export function readField(raw: unknown, rule: Rule, optional: boolean): FieldReading {
  const { empty, value } = parseField(raw);
  const error = empty ? (optional ? '' : REQUIRED_MESSAGE) : rule(value);
  return { value: error || empty ? null : value, error };
}

// ---------- The whole calculator ----------

export const RTP_FIELDS = ['rtp', 'wagered', 'bonus', 'wagering', 'contribution', 'payouts', 'stakes'] as const;
export type RtpField = (typeof RTP_FIELDS)[number];

/** What the user typed, as text. */
export type RtpInputs = Record<RtpField, string>;

/** The numbers the public calculator opens with. */
export const DEFAULT_RTP_INPUTS: RtpInputs = {
  rtp: '96',
  wagered: '1000',
  bonus: '100',
  wagering: '35',
  contribution: '100',
  payouts: '950',
  stakes: '1000',
};

export interface RtpResult {
  errors: Record<RtpField, string>;
  /** Null when the RTP is missing or invalid. */
  playerReturnPct: number | null;
  houseEdgePct: number | null;
  /** Null unless both the RTP and the amount wagered are valid. */
  expectedPayouts: number | null;
  expectedLoss: number | null;
  /** Null unless the RTP and all three bonus fields are valid. */
  bonus: BonusResult | null;
  /** Null unless payouts and stakes are both valid. */
  actualRtpPct: number | null;
}

/** Everything the calculator shows, from the typed text. Mirrors update() of the website calculator. */
export function calculateRtp(inputs: RtpInputs): RtpResult {
  const rtp = readField(inputs.rtp, rules.rtp, false);
  const wagered = readField(inputs.wagered, rules.positive, false);
  const bonus = readField(inputs.bonus, rules.positive, true);
  const wagering = readField(inputs.wagering, rules.positive, true);
  const contribution = readField(inputs.contribution, rules.contribution, true);
  const payouts = readField(inputs.payouts, rules.zeroOrMore, true);
  const stakes = readField(inputs.stakes, rules.positive, true);

  const core = rtp.value !== null && wagered.value !== null ? computeCore(rtp.value, wagered.value) : null;

  return {
    errors: {
      rtp: rtp.error,
      wagered: wagered.error,
      bonus: bonus.error,
      wagering: wagering.error,
      contribution: contribution.error,
      payouts: payouts.error,
      stakes: stakes.error,
    },
    playerReturnPct: rtp.value,
    houseEdgePct: rtp.value !== null ? 100 - rtp.value : null,
    expectedPayouts: core ? core.expectedPayouts : null,
    expectedLoss: core ? core.expectedLoss : null,
    bonus:
      rtp.value !== null && bonus.value !== null && wagering.value !== null && contribution.value !== null
        ? computeBonus(bonus.value, wagering.value, contribution.value, 100 - rtp.value)
        : null,
    actualRtpPct:
      payouts.value !== null && stakes.value !== null ? computeActualRtp(payouts.value, stakes.value) : null,
  };
}

// ---------- Formatting ----------

export const RTP_CURRENCIES = ['USD', 'EUR', 'USDT'] as const;
export type RtpCurrency = (typeof RTP_CURRENCIES)[number];

const CURRENCY_MARKS: Record<RtpCurrency, { prefix: string; suffix: string }> = {
  USD: { prefix: '$', suffix: '' },
  EUR: { prefix: '€', suffix: '' },
  USDT: { prefix: '', suffix: ' USDT' },
};

export const VOLATILITY_LABELS = { low: 'Low', medium: 'Medium', high: 'High' } as const;
export type Volatility = keyof typeof VOLATILITY_LABELS;

const numberFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Shown for a figure that cannot be calculated yet. */
export const DASH = '-';

export function formatRtpMoney(amount: number | null, currency: RtpCurrency): string {
  if (amount === null || !Number.isFinite(amount)) return DASH;
  const c = CURRENCY_MARKS[currency] ?? CURRENCY_MARKS.USD;
  const sign = amount < 0 ? '-' : '';
  return `${sign}${c.prefix}${numberFormat.format(Math.abs(amount))}${c.suffix}`;
}

export function formatRtpPct(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return DASH;
  return `${numberFormat.format(value)}%`;
}
