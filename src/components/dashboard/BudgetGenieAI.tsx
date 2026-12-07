import { SHOW_BILLING_UI } from '@/lib/feature-flags';
import { PlannerChat } from '../planner/PlannerChat';
import { AiCommandBar } from '../planner/AiCommandBar';
import { useState, useCallback, Suspense } from 'react';
import {
  CalendarRange,
  FlaskConical,
  Percent,
  GitCompare,
  Globe2,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  Table2,
} from 'lucide-react';
import { SectionErrorBoundary } from '@/components/common/SectionErrorBoundary';
import { lazyWithReload } from '@/lib/lazy-with-reload';
import { useBudgetGenieViewModel } from '@/hooks/use-budget-genie-view-model';
import { SettingsConsole } from './SettingsConsole';
import { DashboardHeader } from './DashboardHeader';
import { OverBudgetBanner } from './OverBudgetBanner';
import { PlanCanvas } from './PlanCanvas';
import { PlanKpiBar } from './PlanKpiBar';
import { ChannelTable } from './ChannelTable';
import { MonthConfigPanel } from '../multi-month/MonthConfigPanel';
import { ProgressionPatternSelector } from '../multi-month/ProgressionPatternSelector';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ChartSectionSkeleton, ScenarioListSkeleton } from '@/components/common/AppSkeletons';
import { useCurrency } from '@/contexts/CurrencyContext';
import { useTheme } from '@/hooks/use-theme';
import { toast } from 'sonner';
import { FTDVelocityEngine } from './FTDVelocityEngine';
import { GlobalGeoArbitrageTokenMatrix } from './GlobalGeoArbitrageTokenMatrix';
import { MarketSplitCard } from './MarketSplitCard';
import {
  exportToCsv,
  exportToExcel,
  exportToPdf,
  exportEnterpriseConfigJson,
} from '@/lib/export-service';
import { useSandboxStore } from '@/store/useSandboxStore';
import { cn } from '@/lib/utils';
import { useMediaPlanStore, usePlanResult } from '@/hooks/use-media-plan-store';
import { useExportRunner } from '@/hooks/use-export-runner';

const BudgetWizard = lazyWithReload(() =>
  import('./BudgetWizard').then((m) => ({ default: m.BudgetWizard })), 'BudgetWizard');
const ImportWizard = lazyWithReload(() =>
  import('../multi-month/ImportWizard').then((m) => ({ default: m.ImportWizard })), 'ImportWizard');
const PLTable = lazyWithReload(() => import('../multi-month/PLTable').then((m) => ({ default: m.PLTable })), 'PLTable');
const MultiMonthCharts = lazyWithReload(() =>
  import('../multi-month/MultiMonthCharts').then((m) => ({ default: m.MultiMonthCharts })), 'MultiMonthCharts');
const SavedScenarioComparison = lazyWithReload(() =>
  import('./SavedScenarioComparison').then((m) => ({ default: m.SavedScenarioComparison })), 'SavedScenarioComparison');
const ChartSection = lazyWithReload(() =>
  import('./ChartSection').then((m) => ({ default: m.ChartSection })), 'ChartSection');
const ScenarioSidebar = lazyWithReload(() =>
  import('./ScenarioSidebar').then((m) => ({ default: m.ScenarioSidebar })), 'ScenarioSidebar');
const StrategicInsightsPanel = lazyWithReload(() =>
  import('./StrategicInsightsPanel').then((m) => ({ default: m.StrategicInsightsPanel })), 'StrategicInsightsPanel');
const LtvForecastPanel = lazyWithReload(() =>
  import('./LtvForecastPanel').then((m) => ({ default: m.LtvForecastPanel })), 'LtvForecastPanel');
const RtpCalculator = lazyWithReload(() =>
  import('./RtpCalculator').then((m) => ({ default: m.RtpCalculator })), 'RtpCalculator');

// The workspace areas. Each groups the widgets a planner uses together, instead of one long page.
const WORKSPACE_TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'channels', label: 'Channels', icon: Table2 },
  { id: 'timeline', label: 'Timeline', icon: CalendarRange },
  { id: 'scenarios', label: 'Scenarios', icon: GitCompare },
  { id: 'markets', label: 'Markets', icon: Globe2 },
  { id: 'what-if', label: 'What-if', icon: FlaskConical },
  { id: 'rtp', label: 'RTP calculator', icon: Percent },
] as const;
type WorkspaceTab = (typeof WORKSPACE_TABS)[number]['id'];
const WORKSPACE_TAB_KEY = 'mediaplan-workspace-tab';
const RAIL_EXPANDED_KEY = 'mediaplan-rail-expanded';

function readRailExpanded(): boolean {
  try {
    return localStorage.getItem(RAIL_EXPANDED_KEY) === '1';
  } catch {
    return false;
  }
}

function readSavedTab(): WorkspaceTab {
  try {
    const saved = localStorage.getItem(WORKSPACE_TAB_KEY);
    return WORKSPACE_TABS.find((t) => t.id === saved)?.id ?? 'overview';
  } catch {
    return 'overview';
  }
}

export const BudgetGenieAI = () => {
  // 1. VIEW MODEL (The Brain)
  // Connects to store, handles math, provides stable data
  const vm = useBudgetGenieViewModel();
  // Exports print the engine result, so they show the same numbers as the dashboard.
  const planResult = usePlanResult();
  const { symbol, format } = useCurrency();
  const { theme } = useTheme();
  const { globalMultipliers, userStatus } = useMediaPlanStore();
  const sandboxSnapshot = useSandboxStore((state) => state.exportSnapshot);
  const isDark = theme === 'dark' || theme === 'contrast';

  // 2. UI STATE (The Skin)
  // Purely presentational state
  // Assumptions drawer (targets, multipliers, channel list). Closed by default: the workspace
  // tabs hold the everyday controls, so the plan gets the width.
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [tab, setTab] = useState<WorkspaceTab>(readSavedTab);
  const selectTab = useCallback((value: string) => {
    setTab(value as WorkspaceTab);
    try {
      localStorage.setItem(WORKSPACE_TAB_KEY, value);
    } catch {
      // storage unavailable: the tab just isn't remembered
    }
  }, []);
  // The rail remembers whether the user wants names next to the icons.
  const [railExpanded, setRailExpanded] = useState(readRailExpanded);
  const toggleRail = useCallback(() => {
    setRailExpanded((expanded) => {
      try {
        localStorage.setItem(RAIL_EXPANDED_KEY, expanded ? '0' : '1');
      } catch {
        // storage unavailable: the choice just isn't remembered
      }
      return !expanded;
    });
  }, []);
  const railIconClass = 'h-[18px] w-[18px] shrink-0';
  const railButtonClass = cn(
    'flex h-10 min-h-0 items-center rounded-xl text-sm font-medium transition-colors',
    railExpanded ? 'w-full gap-3 px-3' : 'w-10 justify-center',
    isDark ? 'text-slate-500 hover:bg-slate-900 hover:text-white' : 'text-slate-500 hover:bg-white hover:text-slate-900'
  );
  const railActiveClass = isDark ? 'bg-slate-800 text-white' : 'bg-white text-slate-900 shadow-sm';
  const loadingClass = cn('p-4 text-sm', isDark ? 'text-slate-400' : 'text-slate-600');
  const [isBudgetWizardOpen, setIsBudgetWizardOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);

  const { exporting, run: runExportTask } = useExportRunner();

  const handleExport = useCallback(
    async (formatType: 'pdf' | 'csv' | 'xlsx' | 'json') => {
      if (SHOW_BILLING_UI && userStatus === 'demo') {
        toast.error(
          'Deployment Blocked. Exporting optimized CPA and ROAS targets requires the Pro plan.'
        );
        return;
      }

      const exportOptions = {
        currencySymbol: symbol,
        formatCurrency: format,
      };

      switch (formatType) {
        case 'pdf':
          await runExportTask('PDF', () =>
            exportToPdf(planResult, vm.totalBudget, exportOptions)
          );
          return;
        case 'csv':
          await runExportTask('CSV', () =>
            exportToCsv(planResult, vm.totalBudget, exportOptions, sandboxSnapshot)
          );
          return;
        case 'json':
          await runExportTask('JSON config', () =>
            exportEnterpriseConfigJson(
              planResult,
              vm.totalBudget,
              {
                cpaTarget: globalMultipliers.cpaTarget,
                roasTarget: globalMultipliers.roasTarget,
              },
              vm.projectName
            )
          );
          return;
        case 'xlsx':
          await runExportTask('Excel', () =>
            exportToExcel(planResult, vm.totalBudget, sandboxSnapshot)
          );
          return;
      }
    },
    [
      format,
      globalMultipliers.cpaTarget,
      globalMultipliers.roasTarget,
      planResult,
      runExportTask,
      sandboxSnapshot,
      symbol,
      userStatus,
      vm.projectName,
      vm.totalBudget,
    ]
  );

  return (
    <SectionErrorBoundary name="dashboard">
      <div
        className={cn(
          'flex h-screen overflow-hidden font-inter selection:bg-indigo-500/30 transition-colors duration-300',
          isDark ? 'bg-[#0b0b0b] text-white' : 'bg-slate-200 text-slate-900'
        )}
      >
        {/* WIZARD MODAL */}
        <Suspense fallback={null}>
          <BudgetWizard isOpen={isBudgetWizardOpen} onClose={() => setIsBudgetWizardOpen(false)} />
        </Suspense>

        {/* Mobile: toggle + backdrop for the settings drawer */}
        <button
          type="button"
          onClick={() => setIsSidebarOpen((open) => !open)}
          className="fixed bottom-4 left-4 z-[60] rounded-full bg-slate-800 px-4 py-2 text-sm font-medium text-white shadow-xl lg:hidden"
        >
          {isSidebarOpen ? 'Close settings' : 'Settings'}
        </button>
        {isSidebarOpen && (
          <div
            className="fixed inset-0 z-40 bg-black/50 lg:hidden"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}

        {/* RAIL: the workspace areas, then assumptions. Collapsed it shows icons; expanded, icons and names. */}
        <nav
          aria-label="Workspace"
          className={cn(
            'hidden shrink-0 flex-col gap-1 py-3 transition-[width] duration-200 md:flex',
            railExpanded ? 'w-[184px] px-2' : 'w-[60px] items-center'
          )}
        >
          <button
            type="button"
            onClick={toggleRail}
            aria-expanded={railExpanded}
            aria-label={railExpanded ? 'Collapse menu' : 'Expand menu'}
            title={railExpanded ? 'Collapse menu' : 'Expand menu: show the names'}
            className={cn(railButtonClass, 'mb-2')}
          >
            {railExpanded ? <PanelLeftClose className={railIconClass} /> : <PanelLeftOpen className={railIconClass} />}
            {railExpanded ? <span className="truncate">Collapse</span> : null}
          </button>
          <div role="tablist" aria-orientation="vertical" className="flex flex-col gap-1">
            {WORKSPACE_TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                aria-label={label}
                title={railExpanded ? undefined : label}
                onClick={() => selectTab(id)}
                className={cn(railButtonClass, tab === id && railActiveClass)}
              >
                <Icon className={railIconClass} />
                {railExpanded ? <span className="truncate">{label}</span> : null}
              </button>
            ))}
          </div>
          <div className="mt-auto flex flex-col gap-1">
            <button
              type="button"
              onClick={() => setIsSidebarOpen((open) => !open)}
              aria-pressed={isSidebarOpen}
              aria-label="Assumptions"
              title={railExpanded ? 'Targets, multipliers and the channel list' : 'Assumptions: targets, multipliers and the channel list'}
              className={cn(railButtonClass, isSidebarOpen && railActiveClass)}
            >
              <Settings2 className={railIconClass} />
              {railExpanded ? <span className="truncate">Assumptions</span> : null}
            </button>
          </div>
        </nav>

        {/* LEFT SIDEBAR (SETTINGS) */}
        <div
          className={cn(
            'fixed inset-y-0 left-0 z-50 w-80 backdrop-blur-xl border-r transform transition-transform duration-300 ease-in-out shadow-2xl',
            isDark ? 'bg-slate-950/95 border-indigo-500/10' : 'bg-white/95 border-slate-200',
            isSidebarOpen ? 'translate-x-0 lg:relative' : '-translate-x-full'
          )}
        >
          <div className="h-full overflow-y-auto custom-scrollbar">
            <SettingsConsole />
          </div>
        </div>

        {/* MAIN CONTENT AREA */}
        <div
          id="dashboard-main-capture"
          className={cn(
            'relative z-10 flex min-w-0 flex-1 flex-col overflow-hidden transition-colors duration-300 md:my-2 md:rounded-2xl',
            isDark ? 'bg-slate-950' : 'bg-slate-50'
          )}
        >
          <DashboardHeader
            onExport={handleExport}
            exportingLabel={exporting}
            onImport={() => setIsImportOpen(true)}
            onReset={() => vm.resetAll()}
            onLaunchMasterWizard={() => setIsBudgetWizardOpen(true)}
          />

          <PlanKpiBar />

          <div className="space-y-2 px-4 pt-2 empty:hidden">
            <OverBudgetBanner />
          </div>

          <Tabs value={tab} onValueChange={selectTab} className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center gap-2 px-4 pt-3 md:hidden">
              <TabsList
                className={cn(
                  'h-10 min-w-0 flex-1 justify-start gap-1 overflow-x-auto rounded-full border p-1',
                  isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                )}
              >
                {WORKSPACE_TABS.map(({ id, label, icon: Icon }) => (
                  <TabsTrigger
                    key={id}
                    value={id}
                    className={cn(
                      'h-8 gap-2 rounded-full px-4 py-0 transition-all data-[state=active]:bg-indigo-600',
                      !isDark && 'text-slate-700'
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>

            <main className="min-h-0 flex-1 overflow-y-auto !p-0">
              <div className="mx-auto max-w-[1600px] space-y-6 p-4 pb-20">
                <TabsContent value="overview" className="mt-0 space-y-6">
                  <AiCommandBar />
                  <div id="hero-charts-anchor">
                    <PlanCanvas onOpenChannels={() => selectTab('channels')} />
                  </div>
                  <div id="primary-charts-anchor">
                    <Suspense fallback={<ChartSectionSkeleton />}>
                      <ChartSection channels={vm.channels} categoryTotals={vm.categoryTotals} />
                    </Suspense>
                  </div>
                  <Suspense fallback={<p className={loadingClass}>Loading insights...</p>}>
                    <StrategicInsightsPanel />
                  </Suspense>
                </TabsContent>

                <TabsContent value="channels" className="mt-0">
                  <div
                    className={cn(
                      'rounded-xl border shadow-sm overflow-hidden',
                      isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                    )}
                  >
                    <ChannelTable />
                  </div>
                </TabsContent>

                <TabsContent value="timeline" className="mt-0 space-y-6">
                  <MonthConfigPanel />
                  <ProgressionPatternSelector />
                  <Tabs defaultValue="multi" className="w-full">
                    <TabsList
                      className={cn(
                        'mb-4 h-10 p-1 border',
                        isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                      )}
                    >
                      <TabsTrigger value="multi">Multi-Month Detailed View</TabsTrigger>
                      <TabsTrigger value="multi-charts">Multi-Month Charts</TabsTrigger>
                    </TabsList>
                    <TabsContent value="multi" className="mt-0">
                      <Suspense fallback={<p className={loadingClass}>Loading table...</p>}>
                        <PLTable />
                      </Suspense>
                    </TabsContent>
                    <TabsContent value="multi-charts" className="mt-0">
                      <Suspense fallback={<ChartSectionSkeleton />}>
                        <MultiMonthCharts />
                      </Suspense>
                    </TabsContent>
                  </Tabs>
                </TabsContent>

                <TabsContent value="scenarios" className="mt-0">
                  <div className="grid grid-cols-1 gap-6 xl:grid-cols-[384px_minmax(0,1fr)]">
                    <Suspense fallback={<ScenarioListSkeleton />}>
                      <ScenarioSidebar
                        totalBudget={vm.totalBudget}
                        channelAllocations={vm.currentAllocations}
                        onLoadScenario={vm.handleLoadScenario}
                        onReset={vm.resetAll}
                        onNormalize={vm.normalizeAllocations}
                      />
                    </Suspense>
                    <div className="min-w-0">
                      <h2 className="mb-3 text-lg font-semibold">Scenario Comparison</h2>
                      <Suspense fallback={<ChartSectionSkeleton />}>
                        <SavedScenarioComparison />
                      </Suspense>
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="markets" className="mt-0 space-y-6">
                  <MarketSplitCard />
                  <GlobalGeoArbitrageTokenMatrix />
                  <FTDVelocityEngine />
                </TabsContent>

                <TabsContent value="what-if" className="mt-0">
                  <Suspense fallback={<p className={loadingClass}>Modeling LTV scenarios...</p>}>
                    <LtvForecastPanel />
                  </Suspense>
                </TabsContent>

                {/* Stand-alone: reads nothing from the plan and writes nothing to it. */}
                <TabsContent value="rtp" className="mt-0">
                  <Suspense fallback={<p className={loadingClass}>Loading the calculator...</p>}>
                    <RtpCalculator isDark={isDark} />
                  </Suspense>
                </TabsContent>
              </div>
            </main>
          </Tabs>
        </div>

        <SectionErrorBoundary name="planner-chat">
          <PlannerChat />
        </SectionErrorBoundary>

        {/* MODALS */}
        <Suspense fallback={null}>
          <ImportWizard open={isImportOpen} onOpenChange={setIsImportOpen} />
        </Suspense>
      </div>
    </SectionErrorBoundary>
  );
};
