import { useId, useMemo, useState, type ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { igamingPerformUrl } from '@/lib/igaming-perform-links';
import {
  DEFAULT_RTP_INPUTS,
  RTP_CURRENCIES,
  VOLATILITY_LABELS,
  calculateRtp,
  formatRtpMoney,
  formatRtpPct,
  type RtpCurrency,
  type RtpField,
  type RtpInputs,
  type Volatility,
} from '@/lib/rtp-calculator';

// RTP and house edge calculator, as a tab of the planner. Same maths as the public calculator on
// igamingperform.com (src/lib/rtp-calculator.ts).
//
// It stands alone on purpose: it reads nothing from the plan and writes nothing to it. The house
// edge here belongs to one game (100 - RTP); the plan's margin and bonusRate are different figures
// and are never fed from this tab. Its currency is its own too, not the plan's.

const UTM_PLACEMENT = 'app_rtp_calculator_tab';
const RTP_TOOL_URL = igamingPerformUrl('/tools/rtp-house-edge-calculator/', UTM_PLACEMENT);
const GGR_NGR_URL = igamingPerformUrl('/insights/ggr-vs-ngr-casino-margin/', UTM_PLACEMENT);

interface RtpCalculatorProps {
  isDark?: boolean;
}

export function RtpCalculator({ isDark = true }: RtpCalculatorProps) {
  const uid = useId();
  const [inputs, setInputs] = useState<RtpInputs>(DEFAULT_RTP_INPUTS);
  const [currency, setCurrency] = useState<RtpCurrency>('USD');
  const [volatility, setVolatility] = useState<Volatility>('medium');
  const result = useMemo(() => calculateRtp(inputs), [inputs]);

  const money = (amount: number | null) => formatRtpMoney(amount, currency);
  const bonusNegative = result.bonus !== null && result.bonus.bonusValue < 0;

  // The Card primitive lifts and tilts on hover; a form should stay still.
  const cardClass = cn(
    'hover:translate-y-0 hover:rotate-0 hover:scale-100 hover:shadow-sm',
    isDark ? 'border-slate-800 bg-slate-900 text-slate-100' : 'border-slate-200 bg-white text-slate-900'
  );
  const mutedClass = isDark ? 'text-slate-400' : 'text-slate-600';
  const inputClass = cn(
    'h-10 font-mono tabular-nums',
    isDark ? 'border-slate-700 bg-slate-950 text-slate-100' : 'border-slate-300 bg-white text-slate-900'
  );
  const legendClass = cn('text-sm font-semibold', isDark ? 'text-slate-100' : 'text-slate-900');
  const linkClass = cn('font-semibold underline underline-offset-4', isDark ? 'text-white' : 'text-slate-900');
  const groupClass = cn('space-y-3 border-t pt-4', isDark ? 'border-slate-800' : 'border-slate-200');

  const field = (name: RtpField, label: string) => {
    const id = `${uid}-${name}`;
    const error = result.errors[name];
    return (
      <div className="space-y-1.5">
        <Label htmlFor={id}>{label}</Label>
        <Input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          data-testid={`rtp-${name}`}
          value={inputs[name]}
          onChange={(e) => setInputs((prev) => ({ ...prev, [name]: e.target.value }))}
          aria-invalid={error ? true : false}
          aria-describedby={error ? `${id}-error` : undefined}
          className={cn(inputClass, error && 'border-rose-500 focus-visible:ring-rose-500/60')}
        />
        {error ? (
          <p id={`${id}-error`} role="alert" className="text-xs text-rose-400">
            {error}
          </p>
        ) : null}
      </div>
    );
  };

  const row = (label: ReactNode, value: string, testId: string, valueClass?: string) => (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={cn('text-sm', mutedClass)}>{label}</dt>
      <dd data-testid={testId} className={cn('shrink-0 font-mono text-base font-semibold tabular-nums', valueClass)}>
        {value}
      </dd>
    </div>
  );

  return (
    <section aria-labelledby={`${uid}-title`} data-testid="rtp-calculator" className="space-y-4">
      <div>
        <h2 id={`${uid}-title`} className={cn('text-xl font-semibold tracking-tight', isDark ? 'text-white' : 'text-slate-900')}>
          RTP and house edge calculator
        </h2>
        <p className={cn('mt-1 max-w-3xl text-sm', mutedClass)}>
          A stand-alone calculator for one game. It does not read or change your plan: this house edge is not the
          plan&apos;s margin or bonus rate. Type rates as percentages (96 for 96%).
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className={cardClass}>
          <CardHeader className="pb-4">
            <CardTitle className="text-lg">Your numbers</CardTitle>
          </CardHeader>
          <CardContent>
            {/* Nothing to submit: Enter does nothing. */}
            <form noValidate onSubmit={(e) => e.preventDefault()} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                {field('rtp', 'Theoretical RTP (%)')}
                {field('wagered', 'Total amount wagered')}
                <div className="space-y-1.5">
                  <Label htmlFor={`${uid}-currency`}>Currency</Label>
                  <Select value={currency} onValueChange={(v) => setCurrency(v as RtpCurrency)}>
                    <SelectTrigger id={`${uid}-currency`} data-testid="rtp-currency" className={inputClass}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {RTP_CURRENCIES.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${uid}-volatility`}>Volatility (label only)</Label>
                  <Select value={volatility} onValueChange={(v) => setVolatility(v as Volatility)}>
                    <SelectTrigger id={`${uid}-volatility`} data-testid="rtp-volatility" className={inputClass}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(VOLATILITY_LABELS) as Volatility[]).map((v) => (
                        <SelectItem key={v} value={v}>
                          {VOLATILITY_LABELS[v]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <fieldset className={groupClass}>
                <legend className={legendClass}>Bonus (optional)</legend>
                <p className={cn('text-xs', mutedClass)}>
                  The wagering requirement is assumed to apply to the bonus amount only. Leave the bonus amount empty
                  to skip this block.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">{field('bonus', 'Bonus amount')}</div>
                  {field('wagering', 'Wagering requirement (x)')}
                  {field('contribution', 'Game contribution (%)')}
                </div>
              </fieldset>

              <fieldset className={groupClass}>
                <legend className={legendClass}>Actual RTP (optional)</legend>
                <p className={cn('text-xs', mutedClass)}>
                  Use real totals from a session, a game report or a back-office export.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  {field('payouts', 'Total payouts')}
                  {field('stakes', 'Total stakes')}
                </div>
              </fieldset>
            </form>
          </CardContent>
        </Card>

        <Card className={cardClass} aria-live="polite">
          <CardHeader className="pb-4">
            <CardTitle className="text-lg">Results</CardTitle>
            <CardDescription className={mutedClass}>
              Theoretical averages over large samples, not guaranteed outcomes.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-3">
              <dl className="space-y-2.5">
                {row('Player return', formatRtpPct(result.playerReturnPct), 'rtp-out-player-return')}
                {row('House edge', formatRtpPct(result.houseEdgePct), 'rtp-out-house-edge')}
                {row('Expected total payouts', money(result.expectedPayouts), 'rtp-out-payouts')}
                {row(
                  "Expected net loss for the player, which is the operator's expected GGR on this turnover",
                  money(result.expectedLoss),
                  'rtp-out-loss'
                )}
                {row('Volatility', VOLATILITY_LABELS[volatility], 'rtp-out-volatility')}
              </dl>
              <p className={cn('text-xs', mutedClass)}>
                Volatility does not change these averages. It only changes how far a short session can land from them.
              </p>
            </div>

            <div className={groupClass}>
              <h3 className={legendClass}>Bonus</h3>
              <dl className="space-y-2.5">
                {row('Required turnover', money(result.bonus?.requiredTurnover ?? null), 'rtp-out-turnover')}
                {row('Expected loss while wagering', money(result.bonus?.expectedLoss ?? null), 'rtp-out-bonus-loss')}
                {row(
                  'Bonus value left for the player',
                  money(result.bonus?.bonusValue ?? null),
                  'rtp-out-bonus-value',
                  bonusNegative ? 'text-rose-400' : undefined
                )}
              </dl>
              {bonusNegative ? (
                <p data-testid="rtp-out-bonus-note" className="text-xs text-rose-400">
                  Negative value: on average the wagering costs the player more than the bonus is worth.
                </p>
              ) : null}
            </div>

            <div className={groupClass}>
              <h3 className={legendClass}>Actual RTP</h3>
              <dl className="space-y-2.5">
                {row('Total payouts / total stakes', formatRtpPct(result.actualRtpPct), 'rtp-out-actual-rtp')}
              </dl>
            </div>
          </CardContent>
        </Card>
      </div>

      <p data-testid="rtp-links" className={cn('text-sm', mutedClass)}>
        The same calculator, with the formulas explained, is on{' '}
        <a href={RTP_TOOL_URL} target="_blank" rel="noopener" className={linkClass}>
          iGaming Perform
        </a>
        . To see what is left of GGR after bonuses, fees and partners, read{' '}
        <a href={GGR_NGR_URL} target="_blank" rel="noopener" className={linkClass}>
          GGR vs NGR
        </a>
        .
      </p>
    </section>
  );
}
