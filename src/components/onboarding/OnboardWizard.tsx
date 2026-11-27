import { BASE_CURRENCY, formatMoney, useCurrency } from '@/contexts/CurrencyContext';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Sparkles, CheckCircle } from 'lucide-react';
import { toast } from 'sonner';
import { announcePlanReady, applyOnboardingPlan, replacePlanConfirm } from '@/lib/onboarding-apply';
import { GOAL_OPTIONS } from '@/lib/onboarding-goals';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { useMediaPlanStore } from '@/hooks/use-media-plan-store';
import { getOnboardingMarkets } from '@/lib/geo-market-data';
import { IGAMING_SUBVERTICAL_PRESETS } from '@/lib/igaming-revenue-model';
import {
  ONBOARDING_AI_UNAVAILABLE_NOTICE,
  WizardAnswers,
  generateOnboardingPlan,
  generateWizardPlan,
  type OnboardingAIResult,
} from '@/lib/onboarding-ai';
import { IgamingSubvertical, Vertical, VERTICAL_PRESETS } from '@/lib/vertical-presets';
import { AIDisclosureNote } from '@/components/common/AIDisclosureNote';
import { ConfirmDialog, type ConfirmRequest } from '@/components/common/ConfirmDialog';
import {
  BUDGET_TIERS,
  WIZARD_MAX_BUDGET,
  WIZARD_MIN_BUDGET,
  defaultBudgetForTier,
  isValidBudget,
  parseBudgetInput,
} from '@/lib/wizard-budget';
import { useOnboardingDraftStore, type WizardDraft } from '@/store/useOnboardingDraftStore';

type WizardState = WizardDraft;

const STATUS_MESSAGES = [
  'Analysing your vertical...',
  'Selecting the right channels...',
  'Optimising for your markets...',
  'Calibrating performance benchmarks...',
  'Building your spend projections...',
  'Almost ready...',
] as const;

const GEO_GROUPS: Array<{ title: string; tier: 'tier1' | 'tier2' | 'tier3' }> = [
  { title: 'Premium Markets (Tier 1)', tier: 'tier1' },
  { title: 'Volume Markets (Tier 2)', tier: 'tier2' },
  { title: 'Emerging Markets (Tier 3)', tier: 'tier3' },
];

function toFlagEmoji(code: string): string {
  return code
    .toUpperCase()
    .replace(/./g, (char) => String.fromCodePoint(127397 + char.charCodeAt(0)));
}

function parsePositive(value: string): number | undefined {
  const parsed = Number.parseFloat(value.replace(/,/g, '').trim());
  if (!Number.isFinite(parsed) || parsed <= 0) return undefined;
  return parsed;
}

export const OnboardWizard = () => {
  const { format, symbol, code, fromDisplay } = useCurrency();
  // Amounts typed on these screens (budget, known CPA and LTV) are in the selected currency and
  // are converted to the stored currency when the plan is built. `typed` formats such an amount
  // as it is; `format` is for amounts that come back from the engine.
  const typed = (value: number) => formatMoney(value, code);
  const navigate = useNavigate();
  const hasExistingPlan = useMediaPlanStore((state) => state.hasCompletedOnboarding);

  // Answers and step live in a persisted store so a reload resumes where the user left off.
  const state = useOnboardingDraftStore((s) => s.draft);
  const setState = useOnboardingDraftStore((s) => s.setDraft);
  const selectedBudgetTierKey = useOnboardingDraftStore((s) => s.selectedBudgetTierKey);
  const setSelectedBudgetTierKey = useOnboardingDraftStore((s) => s.setSelectedBudgetTierKey);
  const resetDraft = useOnboardingDraftStore((s) => s.reset);

  // Coming back after a finished run starts a fresh wizard.
  useEffect(() => {
    if (useOnboardingDraftStore.getState().draft.step === 'done') resetDraft();
  }, [resetDraft]);
  const [statusIndex, setStatusIndex] = useState(0);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [isContinueAttentionActive, setIsContinueAttentionActive] = useState(false);
  const [showContinueLetsGo, setShowContinueLetsGo] = useState(false);
  const continuePulseTimerRef = useRef<number | null>(null);
  const continueLabelTimerRef = useRef<number | null>(null);

  const selectedBudgetTier = useMemo(
    () => BUDGET_TIERS.find((tier) => tier.key === selectedBudgetTierKey) ?? null,
    [selectedBudgetTierKey]
  );

  const selectedPreset = useMemo(
    () => (state.vertical ? VERTICAL_PRESETS[state.vertical] : null),
    [state.vertical]
  );
  const selectedSubverticalPreset = useMemo(
    () => (state.subvertical ? IGAMING_SUBVERTICAL_PRESETS[state.subvertical] : null),
    [state.subvertical]
  );

  const isBudgetValid = isValidBudget(state.budget);

  const goToStep = useCallback((step: WizardState['step']) => {
    setState((prev) => ({ ...prev, step }));
  }, [setState]);

  const continueFromBudget = useCallback(() => {
    if (!selectedBudgetTierKey || !isBudgetValid) return;
    goToStep(2);
  }, [goToStep, isBudgetValid, selectedBudgetTierKey]);

  const triggerStepOneContinueAttention = useCallback(() => {
    if (continuePulseTimerRef.current) {
      window.clearTimeout(continuePulseTimerRef.current);
    }
    if (continueLabelTimerRef.current) {
      window.clearTimeout(continueLabelTimerRef.current);
    }

    setIsContinueAttentionActive(true);
    setShowContinueLetsGo(true);

    continuePulseTimerRef.current = window.setTimeout(() => {
      setIsContinueAttentionActive(false);
    }, 600);

    continueLabelTimerRef.current = window.setTimeout(() => {
      setShowContinueLetsGo(false);
    }, 1000);
  }, []);

  const selectVertical = useCallback(
    (vertical: Vertical) => {
      // Market lists differ per industry, so a vertical change clears picked markets.
      setState((prev) => ({
        ...prev,
        vertical,
        subvertical: null,
        geos: prev.vertical === vertical ? prev.geos : [],
      }));
      window.setTimeout(() => goToStep(vertical === 'igaming' ? 3 : 4), 300);
    },
    [goToStep, setState]
  );

  const selectSubvertical = useCallback(
    (subvertical: IgamingSubvertical | null) => {
      setState((prev) => ({ ...prev, subvertical }));
      window.setTimeout(() => goToStep(4), 300);
    },
    [goToStep, setState]
  );

  const selectGoal = useCallback(
    (goal: WizardAnswers['goal']) => {
      setState((prev) => ({ ...prev, goal }));
      window.setTimeout(() => goToStep(5), 300);
    },
    [goToStep, setState]
  );

  const toggleGeo = useCallback((code: string) => {
    setState((prev) => ({
      ...prev,
      geos: prev.geos.includes(code)
        ? prev.geos.filter((c) => c !== code)
        : [...prev.geos, code],
    }));
  }, [setState]);

  const onboardingMarkets = useMemo(() => getOnboardingMarkets(state.vertical), [state.vertical]);

  const applyPlan = useCallback(
    async (withBenchmarks: boolean, replaceConfirmed = false) => {
      if (!state.vertical || !state.goal || typeof state.budget !== 'number') return;

      const typedCpa = withBenchmarks ? parsePositive(state.benchmarks.cpa) : undefined;
      const typedLtv = withBenchmarks ? parsePositive(state.benchmarks.ltv) : undefined;
      const parsedCpa = typedCpa === undefined ? undefined : fromDisplay(typedCpa);
      const parsedLtv = typedLtv === undefined ? undefined : fromDisplay(typedLtv);

      const answers: WizardAnswers = {
        budget: fromDisplay(state.budget),
        vertical: state.vertical,
        goal: state.goal,
        geos: state.geos,
        benchmarks: {
          cpa: parsedCpa,
          ltv: parsedLtv,
        },
      };

      if (hasExistingPlan && !replaceConfirmed) {
        setConfirmRequest(replacePlanConfirm(() => void applyPlan(withBenchmarks, true)));
        return;
      }

      goToStep('generating');

      const startedAt = Date.now();
      // Industries with a channel pack are planned by the deterministic generator: the engine computes
      // every number, so the AI is not asked for channel percentages. Other verticals still use the
      // AI-refined preset. AI failure never blocks onboarding: continue with the standard template and say so.
      const generatedPlan = generateWizardPlan(answers);
      const aiResult: OnboardingAIResult = generatedPlan
        ? { ok: false, reason: 'error' }
        : await generateOnboardingPlan(answers, BASE_CURRENCY).catch(
            (): OnboardingAIResult => ({ ok: false, reason: 'error' })
          );
      const refinedPlan = aiResult.ok ? aiResult.plan : null;
      const elapsed = Date.now() - startedAt;
      if (elapsed < 2000) {
        await new Promise((resolve) => window.setTimeout(resolve, 2000 - elapsed));
      }

      applyOnboardingPlan({
        vertical: answers.vertical,
        subvertical: state.subvertical,
        budget: answers.budget,
        geos: answers.geos,
        generatedPlan,
        refinedPlan,
        knownCpa: parsedCpa,
        knownLtv: parsedLtv,
      });

      goToStep('done');
      window.requestAnimationFrame(() => navigate('/app', { replace: true }));

      announcePlanReady();
      if (!generatedPlan && !aiResult.ok) toast.info(ONBOARDING_AI_UNAVAILABLE_NOTICE);
    },
    [
      fromDisplay,
      hasExistingPlan,
      goToStep,
      navigate,
      state,
    ]
  );

  useEffect(() => {
    if (state.step !== 'generating') return;

    const interval = window.setInterval(() => {
      setStatusIndex((prev) => (prev + 1) % STATUS_MESSAGES.length);
    }, 800);

    return () => window.clearInterval(interval);
  }, [state.step]);

  useEffect(() => {
    return () => {
      if (continuePulseTimerRef.current) {
        window.clearTimeout(continuePulseTimerRef.current);
      }
      if (continueLabelTimerRef.current) {
        window.clearTimeout(continueLabelTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (hasExistingPlan && state.step !== 'generating') {
          resetDraft();
          navigate('/app');
        }
        return;
      }

      if (event.key !== 'Enter') return;
      // Enter on a focused option button selects it; don't also advance the step.
      if ((event.target as HTMLElement | null)?.tagName === 'BUTTON') return;

      if (state.step === 1) {
        event.preventDefault();
        continueFromBudget();
      } else if (state.step === 5) {
        event.preventDefault();
        goToStep(6);
      } else if (state.step === 6) {
        event.preventDefault();
        void applyPlan(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [applyPlan, continueFromBudget, goToStep, hasExistingPlan, navigate, resetDraft, state.step]);

  const progress = typeof state.step === 'number' ? Math.min(state.step, 6) : 6;

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <ConfirmDialog request={confirmRequest} onClose={() => setConfirmRequest(null)} />
      <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-5 pb-12 pt-8 sm:px-8">
        {hasExistingPlan && state.step !== 'generating' && (
          <button
            type="button"
            onClick={() => {
              resetDraft();
              navigate('/app');
            }}
            className="mb-4 self-start text-sm text-slate-400 hover:text-white"
          >
            ← Back to my plan
          </button>
        )}
        {state.step !== 'generating' && (
          <div className="mb-8 flex items-center gap-2">
            {[1, 2, 3, 4, 5, 6].map((dot) => (
              <span
                key={dot}
                className={`h-2.5 w-8 rounded-full transition-colors ${
                  dot <= progress ? 'bg-indigo-600' : 'bg-slate-800'
                }`}
              />
            ))}
            <Link
              to="/onboard"
              className="ml-auto rounded text-sm text-slate-400 underline-offset-4 hover:text-white hover:underline"
            >
              Quick start (one screen)
            </Link>
          </div>
        )}

        {state.step === 1 && (
          <section className="flex flex-1 flex-col justify-center">
            <h1 className="text-4xl font-bold tracking-tight">
              What's your monthly marketing budget?
            </h1>
            <p className="mt-3 text-slate-400">We'll build your entire plan around this number.</p>
            <p className="mt-2 text-sm text-slate-500">
              Not sure? Pick the closest range - you can always change it later.
            </p>

            <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2">
              {BUDGET_TIERS.map((tier) => {
                const selected = tier.key === selectedBudgetTierKey;

                return (
                  <Card
                    key={tier.key}
                    role="button"
                    tabIndex={0}
                    className={`relative cursor-pointer rounded-2xl border p-6 transition-all ${
                      selected
                        ? 'border-indigo-500 bg-indigo-950/40 ring-2 ring-indigo-500/30'
                        : 'border-slate-700 bg-slate-900 hover:border-slate-500 hover:bg-slate-800/60'
                    }`}
                    onClick={() => {
                      if (!selectedBudgetTierKey) {
                        triggerStepOneContinueAttention();
                      }
                      setSelectedBudgetTierKey(tier.key);
                      setState((prev) => ({ ...prev, budget: defaultBudgetForTier(tier) }));
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        if (!selectedBudgetTierKey) {
                          triggerStepOneContinueAttention();
                        }
                        setSelectedBudgetTierKey(tier.key);
                        setState((prev) => ({ ...prev, budget: defaultBudgetForTier(tier) }));
                      }
                    }}
                  >
                    {selected ? (
                      <CheckCircle className="absolute right-4 top-4 h-5 w-5 text-indigo-400" />
                    ) : null}
                    <p className="text-sm font-semibold text-slate-200">{tier.title}</p>
                    <p className="mt-2 text-2xl font-bold text-white">{tier.rangeLabel.replace(/\$/g, symbol)}</p>
                    <p className="mt-1 text-sm text-slate-400">{tier.helper}</p>
                    <p className="mt-2 text-sm text-slate-400">{tier.description}</p>
                  </Card>
                );
              })}
            </div>

            <div
              className={`overflow-hidden transition-all duration-300 ${
                selectedBudgetTier ? 'mt-6 max-h-[32rem] opacity-100' : 'max-h-0 opacity-0'
              }`}
            >
              <div className="rounded-2xl border border-slate-700 bg-slate-900 p-6">
                <p className="text-sm text-slate-400">Your exact monthly budget</p>
                <p className="mt-1 text-xs text-slate-500">
                  {selectedBudgetTier
                    ? `Starting at the bottom of the ${selectedBudgetTier.title} range (${typed(defaultBudgetForTier(selectedBudgetTier))}). Change it to the exact amount you plan to spend.`
                    : ''}
                </p>
                <div className="relative mt-4 max-w-xs">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                    {symbol}
                  </span>
                  <Input
                    inputMode="numeric"
                    value={typeof state.budget === 'number' ? String(state.budget) : ''}
                    onChange={(event) => {
                      const next = parseBudgetInput(event.target.value);
                      setState((prev) => ({ ...prev, budget: next }));
                    }}
                    className="h-12 border-slate-700 bg-slate-950 pl-10 text-lg text-white"
                    aria-label="Exact monthly budget"
                  />
                </div>
                <input
                  type="range"
                  min={selectedBudgetTier?.min ?? WIZARD_MIN_BUDGET}
                  max={selectedBudgetTier?.max ?? WIZARD_MAX_BUDGET}
                  step={5000}
                  value={
                    typeof state.budget === 'number'
                      ? state.budget
                      : (selectedBudgetTier?.min ?? WIZARD_MIN_BUDGET)
                  }
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    setState((prev) => ({ ...prev, budget: next }));
                  }}
                  className="mt-4 h-2 w-full accent-indigo-500"
                  aria-label="Fine tune monthly budget"
                />
                <p className="mt-4 text-3xl font-bold text-indigo-400">
                  {typeof state.budget === 'number' ? typed(state.budget) : typed(0)}
                </p>
                {!isBudgetValid ? (
                  <p role="alert" className="mt-2 text-xs text-red-400">
                    {`Enter a monthly budget between ${typed(WIZARD_MIN_BUDGET)} and ${typed(WIZARD_MAX_BUDGET)}.`}
                  </p>
                ) : null}
                <p className="mt-2 text-xs text-slate-500">
                  You can adjust this at any time from the dashboard.
                </p>
              </div>
            </div>

            <div className="mt-12 flex justify-end">
              <Button
                className={`bg-indigo-600 px-7 text-base hover:bg-indigo-500 ${
                  isContinueAttentionActive ? 'animate-pulse' : ''
                }`}
                disabled={!selectedBudgetTierKey || !isBudgetValid}
                onClick={continueFromBudget}
              >
                {showContinueLetsGo ? "Continue → Let's go" : 'Continue →'}
              </Button>
            </div>
          </section>
        )}

        {state.step === 2 && (
          <section className="flex flex-1 flex-col">
            <h1 className="text-4xl font-bold tracking-tight">What are you promoting?</h1>
            <p className="mt-3 text-slate-400">
              This sets your default channel mix and performance benchmarks.
            </p>

            <div className="mt-10 grid grid-cols-2 gap-4 md:grid-cols-3">
              {(Object.keys(VERTICAL_PRESETS) as Vertical[]).map((vertical) => {
                const preset = VERTICAL_PRESETS[vertical];
                const selected = state.vertical === vertical;

                return (
                  <Card
                    key={vertical}
                    role="button"
                    tabIndex={0}
                    className={`cursor-pointer border bg-slate-900 p-5 transition-all ${
                      selected
                        ? 'border-indigo-500 ring-2 ring-indigo-500/60'
                        : 'border-slate-700 hover:border-indigo-400'
                    }`}
                    onClick={() => selectVertical(vertical)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        selectVertical(vertical);
                      }
                    }}
                  >
                    <div className="text-4xl">{preset.emoji}</div>
                    <h3 className="mt-4 text-lg font-semibold">{preset.label}</h3>
                    <p className="mt-2 text-sm text-slate-400">{preset.description}</p>
                  </Card>
                );
              })}
            </div>

            <div className="mt-10 flex items-center justify-between">
              <Button
                variant="ghost"
                className="text-muted-foreground hover:bg-slate-900 hover:text-white"
                onClick={() => goToStep(1)}
              >
                ← Back
              </Button>
              <p className="text-sm text-slate-500">Select a vertical to continue</p>
            </div>
          </section>
        )}

        {state.step === 3 && (
          <section className="flex flex-1 flex-col">
            <h1 className="text-4xl font-bold tracking-tight">Choose your iGaming preset</h1>
            <p className="mt-3 text-slate-400">
              These are industry benchmarks. You can adjust them in Settings at any time.
            </p>

            <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
              {(Object.keys(IGAMING_SUBVERTICAL_PRESETS) as IgamingSubvertical[]).map((key) => {
                const preset = IGAMING_SUBVERTICAL_PRESETS[key];
                const selected = state.subvertical === key;

                return (
                  <Card
                    key={key}
                    role="button"
                    tabIndex={0}
                    className={`cursor-pointer border bg-slate-900 p-5 transition-all ${
                      selected
                        ? 'border-indigo-500 ring-2 ring-indigo-500/60'
                        : 'border-slate-700 hover:border-indigo-400'
                    }`}
                    onClick={() => selectSubvertical(key)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        selectSubvertical(key);
                      }
                    }}
                  >
                    <h3 className="text-lg font-semibold">{preset.label}</h3>
                    <p className="mt-2 text-sm text-slate-400">{preset.description}</p>
                    <div className="mt-4 rounded-xl border border-slate-700 bg-slate-950/80 p-4 text-sm text-slate-300 space-y-1">
                      <p>Lifetime NGR per FTD: {format(preset.playerValue)}</p>
                      <p>Monthly Retention Rate: {(preset.retentionRate * 100).toFixed(0)}%</p>
                      <p>Bonus Rate: {(preset.bonusRate * 100).toFixed(1)}%</p>
                      <p>Reg to FTD CVR: {(preset.regToFtdCvr * 100).toFixed(1)}%</p>
                    </div>
                  </Card>
                );
              })}
            </div>

            <div className="mt-10 rounded-2xl border border-slate-700 bg-slate-900 p-6">
              <p className="text-sm font-semibold text-slate-200">Preview</p>
              <p className="mt-2 text-sm text-slate-400">
                {selectedSubverticalPreset
                  ? `${selectedSubverticalPreset.label}: lifetime NGR per FTD ${format(selectedSubverticalPreset.playerValue)}, monthly retention ${(selectedSubverticalPreset.retentionRate * 100).toFixed(0)}%, bonus ${(selectedSubverticalPreset.bonusRate * 100).toFixed(1)}%, reg to FTD ${(selectedSubverticalPreset.regToFtdCvr * 100).toFixed(1)}%.`
                  : 'Skip this if you want to enter your own revenue model inputs later.'}
              </p>
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-between gap-3">
              <Button
                variant="ghost"
                className="text-muted-foreground hover:bg-slate-900 hover:text-white"
                onClick={() => goToStep(2)}
              >
                ← Back
              </Button>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="ghost"
                  className="text-slate-300 hover:bg-slate-900 hover:text-white"
                  onClick={() => selectSubvertical(null)}
                >
                  Skip / I'll enter my own numbers
                </Button>
              </div>
            </div>
          </section>
        )}

        {state.step === 4 && (
          <section className="flex flex-1 flex-col">
            <h1 className="text-4xl font-bold tracking-tight">
              What's your primary goal this month?
            </h1>
            <p className="mt-3 text-slate-400">
              This shapes how your budget is weighted across channels.
            </p>

            <div className="mt-10 space-y-4">
              {GOAL_OPTIONS.map(({ key, title, subtitle, Icon }) => {
                const selected = state.goal === key;
                return (
                  <Card
                    key={key}
                    role="button"
                    tabIndex={0}
                    className={`cursor-pointer border bg-slate-900 p-5 transition-all ${
                      selected
                        ? 'border-indigo-500 ring-2 ring-indigo-500/60'
                        : 'border-slate-700 hover:border-indigo-400'
                    }`}
                    onClick={() => selectGoal(key)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        selectGoal(key);
                      }
                    }}
                  >
                    <div className="flex items-start gap-4">
                      <span className="rounded-md bg-slate-800 p-2">
                        <Icon className="h-5 w-5 text-indigo-300" />
                      </span>
                      <div>
                        <h3 className="text-lg font-semibold">{title}</h3>
                        <p className="mt-1 text-sm text-slate-400">{subtitle}</p>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>

            <div className="mt-10 flex items-center justify-between">
              <Button
                variant="ghost"
                className="text-muted-foreground hover:bg-slate-900 hover:text-white"
                onClick={() => goToStep(state.vertical === 'igaming' ? 3 : 2)}
              >
                ← Back
              </Button>
              <p className="text-sm text-slate-500">Select a goal to continue</p>
            </div>
          </section>
        )}

        {state.step === 5 && (
          <section className="flex flex-1 flex-col">
            <h1 className="text-4xl font-bold tracking-tight">Where are your target markets?</h1>
            <p className="mt-3 max-w-3xl text-slate-400">
              Select the countries you want to reach. We'll optimise your cost and customer value
              estimates for your chosen markets. Skip if unsure and we'll use global defaults.
            </p>

            <div className="mt-8 space-y-8">
              {GEO_GROUPS.map((group) => {
                const countries = onboardingMarkets.filter((geo) => geo.tier === group.tier);
                if (countries.length === 0) return null;
                return (
                  <div key={group.tier}>
                    <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-300">
                      {group.title}
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {countries.map((geo) => {
                        const selected = state.geos.includes(geo.code);
                        return (
                          <Button
                            key={geo.code}
                            type="button"
                            variant="outline"
                            className={`h-11 border-slate-700 bg-slate-900 px-4 text-sm ${
                              selected
                                ? 'border-indigo-500 bg-indigo-600 text-white hover:bg-indigo-500'
                                : 'text-slate-200 hover:bg-slate-800'
                            }`}
                            aria-pressed={selected}
                            onClick={() => toggleGeo(geo.code)}
                          >
                            <span className="mr-2">{toFlagEmoji(geo.code)}</span>
                            {geo.name}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-between gap-3">
              <Button
                variant="ghost"
                className="text-muted-foreground hover:bg-slate-900 hover:text-white"
                onClick={() => goToStep(4)}
              >
                ← Back
              </Button>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="ghost"
                  className="text-slate-300 hover:bg-slate-900 hover:text-white"
                  onClick={() => {
                    setState((prev) => ({ ...prev, geos: [] }));
                    goToStep(6);
                  }}
                >
                  Skip - use global defaults
                </Button>
                <Button
                  className="bg-indigo-600 px-7 hover:bg-indigo-500"
                  onClick={() => goToStep(6)}
                >
                  Continue →
                </Button>
              </div>
            </div>
          </section>
        )}

        {state.step === 6 && (
          <section className="flex flex-1 flex-col">
            <h1 className="text-4xl font-bold tracking-tight">Do you know your numbers?</h1>
            <p className="mt-3 max-w-3xl text-slate-400">
              If you have real data, enter it here. Otherwise skip and we'll use industry averages
              for your selected business type.
            </p>
            <p className="mt-2 text-sm text-slate-300" data-testid="wizard-budget-summary">
              Monthly budget: {typeof state.budget === 'number' ? typed(state.budget) : typed(0)}
            </p>

            <div className="mt-10 grid gap-6 md:grid-cols-2">
              <Card className="border-slate-700 bg-slate-900 p-5">
                <label className="text-sm font-semibold text-slate-200">
                  Cost to acquire one customer
                </label>
                <div className="relative mt-3">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                    {symbol}
                  </span>
                  <Input
                    inputMode="decimal"
                    value={state.benchmarks.cpa}
                    onChange={(event) =>
                      setState((prev) => ({
                        ...prev,
                        benchmarks: { ...prev.benchmarks, cpa: event.target.value },
                      }))
                    }
                    placeholder={String(selectedPreset?.defaultCpaTarget ?? '')}
                    className="h-12 border-slate-700 bg-slate-950 pl-10 text-lg text-white"
                    aria-label="Cost to acquire one customer"
                  />
                </div>
                <p className="mt-3 text-xs text-slate-500">
                  How much does it cost you to acquire one paying customer?
                </p>
              </Card>

              <Card className="border-slate-700 bg-slate-900 p-5">
                <label className="text-sm font-semibold text-slate-200">
                  {state.vertical === 'igaming' ? 'Lifetime NGR per FTD' : 'Customer lifetime value'}
                </label>
                <div className="relative mt-3">
                  <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400">
                    {symbol}
                  </span>
                  <Input
                    inputMode="decimal"
                    value={state.benchmarks.ltv}
                    onChange={(event) =>
                      setState((prev) => ({
                        ...prev,
                        benchmarks: { ...prev.benchmarks, ltv: event.target.value },
                      }))
                    }
                    placeholder={String(selectedPreset?.defaultPlayerValue ?? '')}
                    className="h-12 border-slate-700 bg-slate-950 pl-10 text-lg text-white"
                    aria-label={state.vertical === 'igaming' ? 'Lifetime NGR per FTD' : 'Customer lifetime value'}
                  />
                </div>
                <p className="mt-3 text-xs text-slate-500">
                  {state.vertical === 'igaming'
                    ? 'Net gaming revenue (after bonuses) one first-time depositor brings in over their whole life. A lifetime total, not a monthly figure.'
                    : 'How much does one customer spend with you over their lifetime?'}
                </p>
              </Card>
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-between gap-3">
              <Button
                variant="ghost"
                className="text-muted-foreground hover:bg-slate-900 hover:text-white"
                onClick={() => goToStep(5)}
              >
                ← Back
              </Button>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="ghost"
                  className="text-slate-300 hover:bg-slate-900 hover:text-white"
                  onClick={() => void applyPlan(false)}
                >
                  Skip - use defaults
                </Button>
                <Button
                  className="h-12 bg-indigo-600 px-8 text-base hover:bg-indigo-500"
                  onClick={() => void applyPlan(true)}
                >
                  Build my plan →
                </Button>
              </div>
            </div>
            <div className="mt-4 space-y-1 text-xs text-slate-500">
              <AIDisclosureNote />
            </div>
          </section>
        )}

        {state.step === 'generating' && (
          <section className="flex flex-1 flex-col items-center justify-center">
            <div className="rounded-full bg-indigo-600/20 p-6">
              <Sparkles className="h-16 w-16 animate-pulse text-indigo-400" />
            </div>
            <p className="mt-8 text-lg text-slate-200">{STATUS_MESSAGES[statusIndex]}</p>
          </section>
        )}
      </div>
    </div>
  );
};
