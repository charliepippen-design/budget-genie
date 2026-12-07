import { SHOW_BILLING_UI } from '@/lib/feature-flags';
import { paybackPeriodText } from '@/lib/payback-label';
import { usePlanEconomics } from '@/hooks/use-plan-economics';
import { SectionErrorBoundary } from '@/components/common/SectionErrorBoundary';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  TrendingUp,
  Users,
  DollarSign,
  AlertTriangle,
  CheckCircle,
  ArrowLeft,
  Download,
  Moon,
  Sparkles,
  Clock,
  Shield,
  Sun,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { exportToPdf } from '@/lib/export-service';
import { useExportRunner } from '@/hooks/use-export-runner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useCurrency } from '@/contexts/CurrencyContext';
import { useShallow } from 'zustand/react/shallow';
import { useMediaPlanStore, usePlanResult } from '@/hooks/use-media-plan-store';
import { RangeLine } from '@/components/plan/RangeLine';
import { GROUP_COLORS, formatLtvToCac } from '@/lib/planning-insights';
import { useReportNarrative } from '@/hooks/use-report-narrative';
import { narratorPlanFigures } from '@/lib/report-narrator';
import { NarrativePrompt } from '@/components/NarrativePrompt';
import { useVerticalConfig } from '@/hooks/use-vertical-config';
import { FAMILY_INFO } from '@/types/channel';
import { useTheme } from '@/hooks/use-theme';
import { RoasPair } from '@/components/RoasPair';
import { formatRoasPair } from '@/lib/roas-pair';

const PIE_COLORS = ['#ffffff', '#d4d4d4', '#a6a6a6', '#808080', '#5e5e5e', '#444444', '#b998df', '#8767b8'];

const ReportContent = () => {
  const navigate = useNavigate();
  const vc = useVerticalConfig();
  const planResult = usePlanResult();
  const { alerts: alertsResult, channelInsights, groups, ranges } = planResult;
  const { totalBudget, globalMultipliers, activeGeos } = useMediaPlanStore(
    useShallow((s) => ({
      totalBudget: s.totalBudget,
      globalMultipliers: s.globalMultipliers,
      activeGeos: s.activeGeos,
    }))
  );
  const { format, code, symbol, rate } = useCurrency();

  const {
    active,
    totalSpend,
    projectedRevenue,
    projectedFtds,
    blendedCpa,
    blendedRoas,
    roasPair,
    netPnl,
    netCohort,
    paybackMonths,
    paybackLtvPerUser,
    scenarioEnvelope,
  } = usePlanEconomics();
  const isProfit = netPnl >= 0;

  const topChannel = useMemo(
    () => active.find((c) => c.id === planResult.strongestChannelId),
    [active, planResult.strongestChannelId]
  );

  const weakestChannel = useMemo(
    () => active.find((c) => c.id === alertsResult.weakestChannelId) ?? null,
    [active, alertsResult.weakestChannelId]
  );

  const roasTrend = groups.reportReturnTrend;

  const groupSpend = groups.spend;

  // Alerts over active, spending channels (the dashboard's list also weighs idle channels).
  const alerts = alertsResult.efficiencyActive;

  const pieData = useMemo(
    () => active.map((c) => ({ id: c.id, name: c.name, value: c.metrics.spend })),
    [active]
  );

  const { narrative, loading: narrativeLoading, error: narrativeError, generate } = useReportNarrative({
    ...narratorPlanFigures(planResult),
    totalBudget,
    vertical: vc.vertical,
    geos: activeGeos,
    currency: code,
    currencyRate: rate,
  });

  const { theme, cycleTheme } = useTheme();

  const $ = (n: number) => format(n);

  const pageDate = useMemo(
    () =>
      new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    []
  );

  const marketLabel = activeGeos.length > 0 ? activeGeos.join(', ') : 'Global';
  const verticalLabel = vc.label;

  const paybackColor =
    paybackMonths !== null && paybackMonths <= 3
      ? 'text-green-400'
      : paybackMonths !== null && paybackMonths <= 6
        ? 'text-amber-400'
        : 'text-red-400';

  // Bar scale: a 2x lifetime return fills the track.
  const revenueVsSpendWidth = Math.min(100, blendedRoas * 50);

  const sortedActiveBySpend = useMemo(
    () => [...active].sort((a, b) => b.metrics.spend - a.metrics.spend),
    [active]
  );

  const sortedPieLegend = useMemo(() => [...pieData].sort((a, b) => b.value - a.value), [pieData]);

  const roasTarget = globalMultipliers.roasTarget ?? 2;

  const userStatus = useMediaPlanStore((s) => s.userStatus);
  const { exporting, run: runExportTask } = useExportRunner();
  const handleExportPdf = () => {
    if (SHOW_BILLING_UI && userStatus === 'demo') {
      toast.error('Exporting requires the Pro plan.');
      return;
    }
    void runExportTask('PDF', () =>
      exportToPdf(planResult, totalBudget, { currencySymbol: symbol, formatCurrency: format }, active)
    );
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <nav className="w-full border-b border-border bg-background/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Button
            variant="ghost"
            onClick={() => navigate('/app')}
            className="gap-2 text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Plan
          </Button>
          <div className="text-center">
            <p className="text-base font-semibold text-foreground">Performance Report</p>
            <p className="text-xs text-muted-foreground">{pageDate}</p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={cycleTheme}
              title="Switch theme"
              className="text-muted-foreground hover:text-foreground"
            >
              {theme === 'dark' || theme === 'contrast' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </Button>
            <Button
              variant="ghost"
              onClick={handleExportPdf}
              disabled={exporting !== null}
              className="gap-2 text-muted-foreground hover:text-foreground"
            >
              {exporting !== null ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {exporting !== null ? 'Exporting...' : 'Export PDF'}
            </Button>
          </div>
        </div>
      </nav>

      <div className="mx-auto max-w-6xl space-y-12 px-6 py-8">
        <section className="space-y-5">
          <div>
            <h1 className="text-3xl font-bold">{vc.report.heroTitle}</h1>
            <p className="mt-2 text-muted-foreground">
              {verticalLabel} · {marketLabel}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <div className="rounded-2xl border border-border bg-card p-5">
              <div className="mb-3 flex items-center gap-2 text-indigo-400">
                <DollarSign className="h-5 w-5" />
                <p className="text-sm">Monthly Investment</p>
              </div>
              <p className="text-4xl font-bold">{$(totalBudget)}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                fully deployed across {active.length} channels
              </p>
            </div>

            <div className="rounded-2xl border border-border bg-card p-5">
              <div
                className={`mb-3 flex items-center gap-2 ${isProfit ? 'text-green-400' : 'text-red-400'}`}
              >
                <TrendingUp className="h-5 w-5" />
                <p className="text-sm">{vc.report.revenueLabel}</p>
              </div>
              <p className="text-4xl font-bold text-green-400">{$(projectedRevenue)}</p>
              <RangeLine range={ranges?.totals.revenue} format={$} className="mt-1 text-xs text-muted-foreground" />
              <RoasPair pair={roasPair} className="mt-2 text-xs text-muted-foreground" />
            </div>

            <div className="rounded-2xl border border-border bg-card p-5">
              <div className="mb-3 flex items-center gap-2 text-indigo-400">
                <Users className="h-5 w-5" />
                <p className="text-sm">{vc.report.customerCountLabel}</p>
              </div>
              <p className="text-4xl font-bold">{Math.round(projectedFtds).toLocaleString('en-US')}</p>
              <RangeLine
                range={ranges?.totals.conversions}
                format={(n) => Math.round(n).toLocaleString('en-US')}
                className="mt-1 text-xs text-muted-foreground"
              />
              <p className="mt-2 text-xs text-muted-foreground">
                {blendedCpa
                  ? `at ${$(blendedCpa)} per ${vc.terms.conversion.toLowerCase()}`
                  : `${vc.terms.costPerConversion.toLowerCase()} not calculable`}
              </p>
            </div>

            <div className="rounded-2xl border border-border bg-card p-5">
              <div className="mb-3 flex items-center gap-2 text-amber-400">
                <Clock className="h-5 w-5" />
                <p className="text-sm">{vc.report.paybackLabel}</p>
              </div>
              <p className={`text-4xl font-bold ${paybackColor}`}>
                {paybackPeriodText(paybackMonths, vc.vertical)}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                based on {$(paybackLtvPerUser)} 12-month {vc.terms.customerValue.toLowerCase()} per{' '}
                {vc.terms.conversion.toLowerCase()}
              </p>
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-sm text-indigo-300">
            <Sparkles className="h-4 w-4" />
            AI Analysis
          </div>
          <p className="text-sm text-muted-foreground">{vc.report.cohortValueLabel}</p>
          {narrativeLoading ? (
            <div className="space-y-3 rounded-2xl border border-border bg-card p-6">
              <div className="h-5 w-4/5 animate-pulse rounded bg-muted" />
              <div className="h-5 w-full animate-pulse rounded bg-muted" />
              <div className="h-5 w-3/4 animate-pulse rounded bg-muted" />
            </div>
          ) : narrative ? (
            <>
              <div className="rounded-2xl border border-indigo-500/30 bg-card p-6">
                <p className="text-xs uppercase tracking-widest text-indigo-400">
                  EXECUTIVE SUMMARY
                </p>
                <p className="mt-3 text-lg leading-relaxed text-foreground">
                  {narrative.executiveSummary}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs uppercase tracking-widest text-muted-foreground">
                    CAMPAIGN INSIGHT
                  </p>
                  <p className="mt-2 text-sm text-foreground/90">{narrative.operatorInsight}</p>
                </div>
                <div className="rounded-xl border border-border border-l-4 border-l-amber-400 bg-card p-4">
                  <p className="text-xs uppercase tracking-widest text-amber-400">BIGGEST RISK</p>
                  <p className="mt-2 text-sm text-foreground/90">{narrative.biggestRisk}</p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="text-xs uppercase tracking-widest text-muted-foreground">
                    WEEK 1 FOCUS
                  </p>
                  <p className="mt-2 text-sm text-foreground/90">{narrative.firstCheckIn}</p>
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-border bg-card p-6 text-foreground/90">
              Plan deploys {$(totalSpend)}: {formatRoasPair(roasPair)}.{' '}
              {topChannel ? `${topChannel.name} is your strongest channel.` : ''}
            </div>
          )}
          {!narrative && (
            <NarrativePrompt loading={narrativeLoading} error={narrativeError} onGenerate={generate} />
          )}
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl font-bold">Profit & Loss Projection</h2>
          <div className="rounded-2xl border border-border bg-card p-8">
            <div className="grid grid-cols-1 gap-8 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-start">
              <div>
                <p className="text-sm text-muted-foreground">{vc.report.revenueLabel}</p>
                <p className="mt-2 text-3xl font-bold text-green-400">{$(projectedRevenue)}</p>
                <p className="mt-5 text-sm text-muted-foreground">{vc.report.cohortValueLabel}</p>
                <p className="mt-2 text-xl font-semibold">
                  {$(scenarioEnvelope[1].projectedCohortValue)}
                </p>
                <p className="text-xs text-muted-foreground">total cohort value (Base)</p>
              </div>

              <div className="hidden h-full w-px bg-border md:block" />

              <div>
                <p className="text-sm text-muted-foreground">Total Investment</p>
                <p className="mt-2 text-3xl font-bold text-foreground">{$(totalSpend)}</p>
                <p className="mt-5 text-sm text-muted-foreground">{vc.terms.costPerConversion}</p>
                <p className="mt-2 text-xl font-semibold">{blendedCpa ? $(blendedCpa) : 'N/A'}</p>
              </div>

              <div className="hidden h-full w-px bg-border md:block" />

              <div>
                <p className="text-sm text-muted-foreground">Net Value per month (month 1 value − spend)</p>
                <p
                  className={`mt-2 text-3xl font-bold ${isProfit ? 'text-green-400' : 'text-red-400'}`}
                >
                  {$(netPnl)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Lifetime cohort net: {$(netCohort)}
                </p>
                <p className="mt-4 text-sm text-muted-foreground">LTV:CAC (lifetime)</p>
                <p
                  className={`mt-2 text-xl font-semibold ${
                    (scenarioEnvelope[1].ltvToCac ?? 0) > 2
                      ? 'text-green-400'
                      : (scenarioEnvelope[1].ltvToCac ?? 0) >= 1
                        ? 'text-amber-400'
                        : 'text-red-400'
                  }`}
                >
                  {formatLtvToCac(scenarioEnvelope[1].ltvToCac)}
                </p>
                <p className="text-xs text-muted-foreground">lifetime value vs acquisition cost</p>
              </div>
            </div>

            <div className="mt-8">
              <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${revenueVsSpendWidth}%`, backgroundColor: vc.accent.hex }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                <span>Investment</span>
                <span>Revenue</span>
              </div>
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div>
            <h2 className="text-2xl font-bold">What Could Happen</h2>
            <p className="mt-1 text-muted-foreground">
              Three scenarios based on market conditions. Base is most likely.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-red-500/30 bg-red-950/20 p-5">
              <Badge className="bg-red-500/20 text-red-300">BEAR CASE</Badge>
              <p className="mt-4 text-sm text-muted-foreground">
                {vc.terms.customerValue} per {vc.terms.conversion}
              </p>
              <p className="text-2xl font-bold">{$(scenarioEnvelope[0].projectedLtvPerUser)}</p>
              <p className="mt-3 text-sm text-muted-foreground">{vc.report.cohortValueLabel}</p>
              <p className="text-lg font-semibold">{$(scenarioEnvelope[0].projectedCohortValue)}</p>
              <p className="mt-3 text-sm text-muted-foreground">LTV:CAC (lifetime)</p>
              <p className="text-lg font-semibold">{formatLtvToCac(scenarioEnvelope[0].ltvToCac)}</p>
              <p className="mt-4 text-xs text-muted-foreground">
                If market conditions worsen by 15%
              </p>
            </div>

            <div className="rounded-2xl border border-indigo-500/40 bg-indigo-950/20 p-5 ring-1 ring-indigo-500/40">
              <div className="flex items-center gap-2">
                <Badge className="bg-indigo-500/20 text-indigo-300">BASE CASE</Badge>
                <span className="text-xs text-indigo-300">Most Likely</span>
              </div>
              <p className="mt-4 text-sm text-muted-foreground">
                {vc.terms.customerValue} per {vc.terms.conversion}
              </p>
              <p className="text-2xl font-bold">{$(scenarioEnvelope[1].projectedLtvPerUser)}</p>
              <p className="mt-3 text-sm text-muted-foreground">{vc.report.cohortValueLabel}</p>
              <p className="text-lg font-semibold">{$(scenarioEnvelope[1].projectedCohortValue)}</p>
              <p className="mt-3 text-sm text-muted-foreground">LTV:CAC (lifetime)</p>
              <p className="text-lg font-semibold">{formatLtvToCac(scenarioEnvelope[1].ltvToCac)}</p>
              <p className="mt-4 text-xs text-muted-foreground">
                Expected outcome based on your benchmarks
              </p>
            </div>

            <div className="rounded-2xl border border-green-500/30 bg-green-950/20 p-5">
              <Badge className="bg-green-500/20 text-green-300">BULL CASE</Badge>
              <p className="mt-4 text-sm text-muted-foreground">
                {vc.terms.customerValue} per {vc.terms.conversion}
              </p>
              <p className="text-2xl font-bold">{$(scenarioEnvelope[2].projectedLtvPerUser)}</p>
              <p className="mt-3 text-sm text-muted-foreground">{vc.report.cohortValueLabel}</p>
              <p className="text-lg font-semibold">{$(scenarioEnvelope[2].projectedCohortValue)}</p>
              <p className="mt-3 text-sm text-muted-foreground">LTV:CAC (lifetime)</p>
              <p className="text-lg font-semibold">{formatLtvToCac(scenarioEnvelope[2].ltvToCac)}</p>
              <p className="mt-4 text-xs text-muted-foreground">If conditions improve by 15%</p>
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div>
            <h2 className="text-2xl font-bold">Channel by Channel</h2>
            <p className="mt-1 text-muted-foreground">How each channel contributes to your plan.</p>
          </div>

          <div className="overflow-hidden rounded-2xl border border-border bg-card">
            <div className="grid grid-cols-6 gap-3 bg-muted/50 px-4 py-3 text-xs uppercase tracking-wide text-muted-foreground">
              <div>Channel</div>
              <div>Spend</div>
              <div>% of Budget</div>
              <div>Est. {vc.terms.conversionPlural}</div>
              <div>{vc.terms.costPerConversion}</div>
              <div>Return</div>
            </div>

            {sortedActiveBySpend.map((c) => {
              const pct = channelInsights[c.id]?.spendSharePct ?? 0;
              const returnClass =
                c.metrics.roas >= roasTarget
                  ? 'text-green-400'
                  : c.metrics.roas >= 1
                    ? 'text-amber-400'
                    : 'text-red-400';

              return (
                <div
                  key={c.id}
                  className="grid grid-cols-6 gap-3 border-b border-border px-4 py-3 hover:bg-muted/50"
                >
                  <div>
                    <p className="font-medium text-foreground">{c.name}</p>
                    <span className="text-xs text-muted-foreground">{FAMILY_INFO[c.family]?.name ?? c.family}</span>
                  </div>
                  <div>{$(c.metrics.spend)}</div>
                  <div>{pct.toFixed(1)}%</div>
                  <div>{Math.round(c.metrics.conversions).toLocaleString('en-US')}</div>
                  <div>{c.metrics.cpa ? $(c.metrics.cpa) : 'N/A'}</div>
                  <div className={returnClass}>{c.metrics.roas.toFixed(2)}x</div>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="flex h-5 overflow-hidden rounded-full border border-border bg-muted">
              {sortedActiveBySpend.map((c, i) => {
                const width = channelInsights[c.id]?.spendSharePct ?? 0;
                return (
                  <div
                    key={c.id}
                    title={`${c.name}: ${$(c.metrics.spend)}`}
                    className="h-full"
                    style={{
                      width: `${width}%`,
                      backgroundColor: PIE_COLORS[i % PIE_COLORS.length],
                    }}
                  />
                );
              })}
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-2xl font-bold">Where Your Budget Goes</h2>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-border bg-card p-4">
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={110}
                    innerRadius={60}
                  >
                    {pieData.map((entry, i) => (
                      <Cell key={`${entry.name}-${i}`} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value: number) => [$(value), 'Spend']}
                    contentStyle={{
                      background: '#1c1c1c',
                      border: '1px solid #333333',
                      borderRadius: 10,
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="rounded-2xl border border-border bg-card p-4">
              <div className="space-y-3">
                {sortedPieLegend.map((row, i) => {
                  const pct = channelInsights[row.id]?.spendSharePct ?? 0;
                  return (
                    <div key={row.name} className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <span
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }}
                        />
                        <span className="text-sm text-foreground/90">{row.name}</span>
                      </div>
                      <div className="text-right text-sm">
                        <p className="text-foreground">{$(row.value)}</p>
                        <p className="text-xs text-muted-foreground">{pct.toFixed(1)}%</p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 border-t border-border pt-4">
                <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">
                  Group totals
                </p>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <p className="text-muted-foreground">
                    Paid: <span className="text-foreground">{$(groupSpend.paid)}</span>
                  </p>
                  <p className="text-muted-foreground">
                    Organic: <span className="text-foreground">{$(groupSpend.organic)}</span>
                  </p>
                  <p className="text-muted-foreground">
                    Affiliate: <span className="text-foreground">{$(groupSpend.affiliate)}</span>
                  </p>
                  <p className="text-muted-foreground">
                    Influencer: <span className="text-foreground">{$(groupSpend.influencer)}</span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div>
            <h2 className="text-2xl font-bold">Projected Performance Over 6 Months</h2>
            <p className="mt-1 text-muted-foreground">
              How each channel group's return is expected to evolve, accounting for audience
              saturation and retention.
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-4">
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={roasTrend}>
                <XAxis dataKey="month" stroke="#979797" />
                <YAxis stroke="#979797" tickFormatter={(v: number) => `${v.toFixed(1)}x`} />
                <Tooltip
                  formatter={(value: number) => `${value.toFixed(2)}x`}
                  contentStyle={{
                    background: '#1c1c1c',
                    border: '1px solid #333333',
                    borderRadius: 10,
                  }}
                />
                <Legend />
                <Area
                  type="monotone"
                  dataKey="Paid"
                  stroke={GROUP_COLORS.paid}
                  fill={GROUP_COLORS.paid}
                  fillOpacity={0.15}
                />
                <Area
                  type="monotone"
                  dataKey="Organic"
                  stroke={GROUP_COLORS.organic}
                  fill={GROUP_COLORS.organic}
                  fillOpacity={0.15}
                />
                <Area
                  type="monotone"
                  dataKey="Affiliate"
                  stroke={GROUP_COLORS.affiliate}
                  fill={GROUP_COLORS.affiliate}
                  fillOpacity={0.15}
                />
                <Area
                  type="monotone"
                  dataKey="Influencer"
                  stroke={GROUP_COLORS.influencer}
                  fill={GROUP_COLORS.influencer}
                  fillOpacity={0.15}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {alerts.length > 0 ? (
          <section className="space-y-4">
            <div className="flex items-center gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-400" />
              <h2 className="text-2xl font-bold">Efficiency Alerts</h2>
              <Badge className="bg-amber-500/20 text-amber-300">{alerts.length}</Badge>
            </div>

            <div className="space-y-3">
              {alerts.map((alert, idx) => (
                <div
                  key={`${alert.channelId}-${idx}`}
                  className="rounded-xl border border-amber-700/40 bg-amber-950/30 p-4"
                >
                  <div className="flex items-center gap-3">
                    <Badge
                      className={
                        alert.severity === 'high'
                          ? 'bg-red-500/20 text-red-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }
                    >
                      {alert.severity.toUpperCase()}
                    </Badge>
                    <p className="font-semibold">{alert.channelName}</p>
                  </div>
                  <p className="mt-2 text-muted-foreground">{alert.reason}</p>
                  {alert.severity === 'high' ? (
                    <p className="mt-2 text-xs text-red-400">Immediate attention recommended</p>
                  ) : null}
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section className="space-y-4">
          <h2 className="text-2xl font-bold">Before You Launch</h2>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-amber-500/30 bg-card p-5">
              <div className="flex items-center gap-2 text-amber-400">
                <Shield className="h-5 w-5" />
                <p className="font-semibold">Key Risk</p>
              </div>
              <p className="mt-3 text-foreground/90">
                {narrative?.biggestRisk
                  ? narrative.biggestRisk
                  : weakestChannel
                    ? `${weakestChannel.name} is operating below 1x return. Consider reducing its allocation before launch.`
                    : alerts.length > 0
                      ? `${alerts[0].channelName} is approaching its efficiency ceiling.`
                      : 'No critical risks identified in this plan.'}
              </p>
            </div>

            <div className="rounded-2xl border border-indigo-500/30 bg-card p-5">
              <div className="flex items-center gap-2 text-indigo-400">
                <CheckCircle className="h-5 w-5" />
                <p className="font-semibold">What To Do After Week 1</p>
              </div>
              <p className="mt-3 text-foreground/90">
                {narrative?.firstCheckIn
                  ? narrative.firstCheckIn
                  : `Review your ${vc.terms.costPerConversion.toLowerCase()} vs your target. If it's running above ${
                      globalMultipliers.cpaTarget
                        ? format(globalMultipliers.cpaTarget)
                        : 'your target'
                    }, pause the lowest-performing channel and reallocate to your top performer.`}
              </p>
            </div>
          </div>

          <Button
            onClick={() => navigate('/app')}
            className="w-full bg-indigo-600 hover:bg-indigo-500"
          >
            Return to Plan →
          </Button>
        </section>
      </div>
    </div>
  );
};

const Report = () => (
  <SectionErrorBoundary name="report">
    <ReportContent />
  </SectionErrorBoundary>
);

export default Report;
