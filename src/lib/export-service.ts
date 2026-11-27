import { BASE_CURRENCY, readStoredCurrency } from '@/contexts/CurrencyContext';
import { LIFETIME_ROAS_LABEL, MONTH1_ROAS_LABEL } from '@/lib/roas-pair';
// jspdf, jspdf-autotable and exceljs are large (~1.5 MB minified together), so they are
// loaded on demand inside the export functions instead of shipping with the dashboard.
import type jsPDF from 'jspdf';
import { BRAND_NAME } from './brand';
import { ChannelWithMetrics, GlobalMultipliers } from '@/hooks/use-media-plan-store';
import { BUYING_MODEL_INFO, FAMILY_INFO } from '@/types/channel';
import type { ScenarioEnvelopePoint } from '@/lib/planning-insights';
import type { EngineResult } from '@/engine/contract';
import { type SandboxExportSnapshot } from '@/store/useSandboxStore';

// ========== TYPES ==========

interface ExportOptions {
  currencySymbol: string;
  formatCurrency: (value: number) => string;
}

interface BlendedMetricsData {
  totalSpend: number;
  totalConversions: number;
  blendedCpa: number | null;
  projectedRevenue: number;
  blendedRoas: number;
  /** Month-1 ROAS from computePlanEconomics; omitted when unknown. */
  month1Roas?: number | null;
}

interface ExportAlert {
  channelName: string;
  reason: string;
  severity: 'high' | 'medium';
}

type JsPdfWithAutoTable = jsPDF & {
  lastAutoTable?: { finalY: number };
};

// ========== HELPERS ==========

function month1RoasText(m: BlendedMetricsData): string {
  return m.month1Roas == null ? 'N/A' : `${safeNumber(m.month1Roas).toFixed(2)}x`;
}

function safeFamilyName(family?: string): string {
  if (!family) return 'Paid Media';
  return FAMILY_INFO[family as keyof typeof FAMILY_INFO]?.name || family;
}

function safeBuyingModelName(buyingModel?: string): string {
  if (!buyingModel) return 'CPM';
  return BUYING_MODEL_INFO[buyingModel as keyof typeof BUYING_MODEL_INFO]?.name || buyingModel;
}

/**
 * A stored (base-currency) amount in the currency the user selected, for cells written as plain
 * numbers. Text cells go through `formatCurrency`, which converts on its own.
 */
function money(value: number): number {
  return value * readStoredCurrency().rate;
}

/** "USD (1 EUR = 1.08 USD)" or "EUR": which currency the amounts of an export are in. */
function currencyNote(): string {
  const { code, eurToUsd } = readStoredCurrency();
  return code === BASE_CURRENCY ? code : `${code} (1 ${BASE_CURRENCY} = ${eurToUsd} ${code})`;
}

function safeNumber(value: number | null | undefined, fallback = 0): number {
  if (value === null || value === undefined || isNaN(value)) return fallback;
  return value;
}

/** Summary figures of an export, read from the engine result. */
function summaryMetrics(result: EngineResult): BlendedMetricsData {
  const { totals } = result;
  return {
    totalSpend: totals.totalSpend,
    totalConversions: totals.totalConversions,
    blendedCpa: totals.blendedCpa,
    projectedRevenue: totals.projectedRevenue,
    blendedRoas: totals.blendedRoas,
    month1Roas: result.roas.month1,
  };
}

/** Efficiency alerts followed by data-integrity issues (listed as medium), as the exports print them. */
function exportAlerts(result: EngineResult): ExportAlert[] {
  return [
    ...result.alerts.efficiency.map((alert) => ({
      channelName: alert.channelName,
      reason: alert.reason,
      severity: alert.severity,
    })),
    ...result.alerts.integrity.map((issue) => ({
      channelName: issue.channelName,
      reason: issue.issue,
      severity: 'medium' as const,
    })),
  ];
}

// ========== PDF EXPORT ==========

/**
 * Every number printed comes from `result`. `channels` narrows the rows (the report page lists
 * only active, spending channels); it must be a subset of `result.channels`.
 */
export async function exportToPdf(
  result: EngineResult,
  totalBudget: number,
  options: ExportOptions,
  channels: ChannelWithMetrics[] = result.channels
): Promise<void> {
  try {
    const blendedMetrics = summaryMetrics(result);
    const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    const { formatCurrency } = options;
    const doc = new JsPDF();
    const typedDoc = doc as JsPdfWithAutoTable;

    // Title
    doc.setFontSize(20);
    doc.setTextColor(40, 40, 40);
    doc.text(`${BRAND_NAME} - Budget Report`, 14, 20);

    // Date
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.text(`Generated: ${new Date().toLocaleDateString()}`, 14, 28);

    // Summary Section
    doc.setFontSize(14);
    doc.setTextColor(40, 40, 40);
    doc.text('Summary', 14, 40);

    const summaryData = [
      ['Total Budget', formatCurrency(totalBudget)],
      [
        'Blended CPA',
        blendedMetrics.blendedCpa ? formatCurrency(blendedMetrics.blendedCpa) : 'N/A',
      ],
      ['Total FTDs', Math.round(safeNumber(blendedMetrics.totalConversions)).toLocaleString()],
      ['Projected Revenue', formatCurrency(safeNumber(blendedMetrics.projectedRevenue))],
      [LIFETIME_ROAS_LABEL, `${safeNumber(blendedMetrics.blendedRoas).toFixed(2)}x`],
      [MONTH1_ROAS_LABEL, month1RoasText(blendedMetrics)],
    ];

    autoTable(doc, {
      startY: 45,
      head: [['Metric', 'Value']],
      body: summaryData,
      theme: 'striped',
      headStyles: { fillColor: [59, 130, 246] },
      margin: { left: 14 },
      tableWidth: 80,
    });

    // Channel Details Table
    doc.setFontSize(14);
    doc.text('Channel Breakdown', 14, (typedDoc.lastAutoTable?.finalY ?? 45) + 15);

    const channelHeaders = ['Channel', 'Type', 'Model', 'Alloc %', 'Spend', 'FTDs', 'CPA', 'Lifetime ROAS'];

    const channelRows = channels.map((ch) => {
      // Safely get metrics - use calculated unified metrics if available
      const spend = safeNumber(ch.metrics?.spend);
      const conversions = safeNumber(ch.metrics?.conversions);
      const cpa = ch.metrics?.cpa;
      const roas = safeNumber(ch.metrics?.roas);

      return [
        ch.name || 'Unknown Channel',
        safeFamilyName(ch.family),
        safeBuyingModelName(ch.buyingModel),
        `${safeNumber(ch.allocationPct).toFixed(1)}%`,
        formatCurrency(spend),
        Math.round(conversions).toLocaleString(),
        cpa ? formatCurrency(cpa) : 'N/A',
        `${roas.toFixed(2)}x`,
      ];
    });

    autoTable(doc, {
      startY: (typedDoc.lastAutoTable?.finalY ?? 45) + 20,
      head: [channelHeaders],
      body: channelRows,
      theme: 'striped',
      headStyles: { fillColor: [59, 130, 246] },
      styles: { fontSize: 8, cellPadding: 2 },
      columnStyles: {
        0: { cellWidth: 45 },
        1: { cellWidth: 22 },
        2: { cellWidth: 18 },
        3: { cellWidth: 16 },
        4: { cellWidth: 22 },
        5: { cellWidth: 16 },
        6: { cellWidth: 20 },
        7: { cellWidth: 16 },
      },
    });

    // Footer
    const pageCount = doc.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150, 150, 150);
      doc.text(
        `Page ${i} of ${pageCount} | ${BRAND_NAME}`,
        doc.internal.pageSize.width / 2,
        doc.internal.pageSize.height - 10,
        { align: 'center' }
      );
    }

    // Save
    doc.save(`mediaplan-${new Date().toISOString().split('T')[0]}.pdf`);
  } catch (error) {
    console.error('PDF Export Error:', error);
    throw new Error('Failed to generate PDF. Please try again.');
  }
}

// ========== CSV EXPORT ==========

export function exportToCsv(
  result: EngineResult,
  totalBudget: number,
  options: ExportOptions,
  sandboxSnapshot: SandboxExportSnapshot | null = null
): void {
  try {
    const csvContent = buildCsvFromResult(result, totalBudget, options, sandboxSnapshot);

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mediaplan-${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  } catch (error) {
    console.error('CSV Export Error:', error);
    throw new Error('Failed to generate CSV. Please try again.');
  }
}

/** The CSV for an engine result: all channels, its scenarios and its alerts. */
export function buildCsvFromResult(
  result: EngineResult,
  totalBudget: number,
  options: ExportOptions,
  sandboxSnapshot: SandboxExportSnapshot | null = null
): string {
  return buildCsvContent(
    result.channels,
    totalBudget,
    summaryMetrics(result),
    options,
    result.scenarios,
    exportAlerts(result),
    sandboxSnapshot
  );
}

export function buildCsvContent(
  channels: ChannelWithMetrics[],
  totalBudget: number,
  blendedMetrics: BlendedMetricsData,
  options: ExportOptions,
  scenarioOutputs: ScenarioEnvelopePoint[] = [],
  efficiencyAlerts: ExportAlert[] = [],
  sandboxSnapshot: SandboxExportSnapshot | null = null
): string {
  const { formatCurrency } = options;

  const headers = [
    'Channel',
    'Family',
    'Buying Model',
    'Category',
    'Allocation %',
    'Spend',
    'Impressions',
    'Clicks',
    'FTDs',
    'CPA',
    'Cohort lifetime value',
    'Lifetime ROAS',
  ];

  const rows = channels.map((ch) => {
    const spend = safeNumber(ch.metrics?.spend);
    const impressions = safeNumber(ch.metrics?.impressions);
    const clicks = safeNumber(ch.metrics?.clicks);
    const conversions = safeNumber(ch.metrics?.conversions);
    const cpa = ch.metrics?.cpa;
    const revenue = safeNumber(ch.metrics?.revenue);
    const roas = safeNumber(ch.metrics?.roas);

    return [
      ch.name || 'Unknown',
      safeFamilyName(ch.family),
      safeBuyingModelName(ch.buyingModel),
      ch.category || 'other',
      safeNumber(ch.allocationPct).toFixed(2),
      money(spend).toFixed(2),
      Math.round(impressions).toString(),
      Math.round(clicks).toString(),
      Math.round(conversions).toString(),
      cpa ? money(cpa).toFixed(2) : 'N/A',
      money(revenue).toFixed(2),
      roas.toFixed(2),
    ];
  });

  return [
    'Allocation Table',
    headers.join(','),
    ...rows.map((row) => row.map((cell) => `"${cell}"`).join(',')),
    '',
    'Scenario Outputs',
    '"Scenario","Projected LTV/User","Projected Cohort Value","LTV:CAC (lifetime)"',
    ...scenarioOutputs.map((scenario) =>
      [
        scenario.scenario,
        money(scenario.projectedLtvPerUser).toFixed(4),
        money(scenario.projectedCohortValue).toFixed(4),
        scenario.ltvToCac === null ? 'n/a' : scenario.ltvToCac.toFixed(4),
      ]
        .map((cell) => `"${cell}"`)
        .join(',')
    ),
    ...(sandboxSnapshot
      ? [
          '',
          'Sandbox Summary',
          `"Enabled","${sandboxSnapshot.enabled ? 'Yes' : 'No'}"`,
          `"Insight","${sandboxSnapshot.summaryText}"`,
          `"Baseline Spend","${money(sandboxSnapshot.baselineMetrics.totalSpend).toFixed(2)}"`,
          `"Adjusted Spend","${money(sandboxSnapshot.adjustedMetrics.totalSpend).toFixed(2)}"`,
          `"Baseline ROI %","${sandboxSnapshot.baselineMetrics.roiPct.toFixed(2)}"`,
          `"Adjusted ROI %","${sandboxSnapshot.adjustedMetrics.roiPct.toFixed(2)}"`,
          '',
          'Sandbox Channel Comparison',
          '"Channel","Group","Baseline Spend","Adjusted Spend","Baseline CPA","Adjusted CPA","Baseline Lifetime ROAS","Adjusted Lifetime ROAS","Churn %"',
          ...sandboxSnapshot.channelComparisons.map((channel) =>
            [
              channel.channelName,
              channel.group,
              money(channel.baselineSpend).toFixed(4),
              money(channel.adjustedSpend).toFixed(4),
              money(channel.baselineCpa).toFixed(4),
              money(channel.adjustedCpa).toFixed(4),
              channel.baselineRoas.toFixed(4),
              channel.adjustedRoas.toFixed(4),
              channel.churnPct.toFixed(2),
            ]
              .map((cell) => `"${cell}"`)
              .join(',')
          ),
          '',
          'Sandbox Scenario Comparison',
          '"Scenario","Baseline Cohort Value","Adjusted Cohort Value","Baseline LTV:CAC (lifetime)","Adjusted LTV:CAC (lifetime)","Baseline ROI %","Adjusted ROI %"',
          ...sandboxSnapshot.scenarioComparisons.map((scenario) =>
            [
              scenario.scenario,
              money(scenario.baselineProjectedCohortValue).toFixed(4),
              money(scenario.adjustedProjectedCohortValue).toFixed(4),
              scenario.baselineLtvToCac === null ? 'n/a' : scenario.baselineLtvToCac.toFixed(4),
              scenario.adjustedLtvToCac === null ? 'n/a' : scenario.adjustedLtvToCac.toFixed(4),
              scenario.baselineRoiPct.toFixed(4),
              scenario.adjustedRoiPct.toFixed(4),
            ]
              .map((cell) => `"${cell}"`)
              .join(',')
          ),
        ]
      : []),
    '',
    'Efficiency Alerts',
    '"Channel","Severity","Reason"',
    ...efficiencyAlerts.map((alert) =>
      [alert.channelName, alert.severity.toUpperCase(), alert.reason]
        .map((cell) => `"${cell}"`)
        .join(',')
    ),
    '',
    'Summary',
    `"Currency","${currencyNote()}"`,
    `"Total Budget","${formatCurrency(totalBudget)}"`,
    `"Blended CPA","${blendedMetrics.blendedCpa ? formatCurrency(blendedMetrics.blendedCpa) : 'N/A'}"`,
    `"Total FTDs","${Math.round(safeNumber(blendedMetrics.totalConversions))}"`,
    `"Projected Revenue","${formatCurrency(safeNumber(blendedMetrics.projectedRevenue))}"`,
    `"${LIFETIME_ROAS_LABEL}","${safeNumber(blendedMetrics.blendedRoas).toFixed(2)}x"`,
    `"${MONTH1_ROAS_LABEL}","${month1RoasText(blendedMetrics)}"`,
  ].join('\n');
}

export async function exportToExcel(
  result: EngineResult,
  totalBudget: number,
  sandboxSnapshot: SandboxExportSnapshot | null = null
): Promise<void> {
  try {
    const channels = result.channels;
    const blendedMetrics = summaryMetrics(result);
    const scenarios = result.scenarios;
    const alerts = exportAlerts(result);

    const { default: ExcelJS } = await import('exceljs');
    const workbook = new ExcelJS.Workbook();
    workbook.creator = BRAND_NAME;
    workbook.created = new Date();

    // ── Sheet 1: Allocation Table ──────────────────────────────────────────────
    const alloc = workbook.addWorksheet('Allocation Table');
    alloc.columns = [
      { header: 'Channel', key: 'Channel', width: 28 },
      { header: 'Family', key: 'Family', width: 18 },
      { header: 'Buying Model', key: 'BuyingModel', width: 14 },
      { header: 'Allocation %', key: 'AllocationPct', width: 13, style: { numFmt: '0.0%' } },
      { header: 'Spend', key: 'Spend', width: 12, style: { numFmt: '#,##0' } },
      { header: 'Impressions', key: 'Impressions', width: 13, style: { numFmt: '#,##0' } },
      { header: 'Clicks', key: 'Clicks', width: 10, style: { numFmt: '#,##0' } },
      { header: 'Conversions', key: 'Conversions', width: 13, style: { numFmt: '#,##0' } },
      { header: 'CPA', key: 'CPA', width: 12, style: { numFmt: '#,##0.00' } },
      { header: 'Cohort lifetime value', key: 'Revenue', width: 12, style: { numFmt: '#,##0' } },
      { header: 'Lifetime ROAS', key: 'ROAS', width: 10, style: { numFmt: '0.00"x"' } },
    ];
    alloc.getRow(1).font = { bold: true };
    // Share of what is actually spent (stored allocation weights don't include fixed fees).
    channels.forEach((ch) => {
      alloc.addRow({
        Channel: ch.name,
        Family: safeFamilyName(ch.family),
        BuyingModel: safeBuyingModelName(ch.buyingModel),
        AllocationPct: safeNumber(result.channelInsights[ch.id]?.spendSharePct) / 100,
        Spend: Number(money(safeNumber(ch.metrics.spend)).toFixed(4)),
        Impressions: Math.round(safeNumber(ch.metrics.impressions)),
        Clicks: Math.round(safeNumber(ch.metrics.clicks)),
        Conversions: Number(safeNumber(ch.metrics.conversions).toFixed(2)),
        CPA: ch.metrics.cpa != null ? Number(money(ch.metrics.cpa).toFixed(4)) : 'N/A',
        Revenue: Number(money(safeNumber(ch.metrics.revenue)).toFixed(4)),
        ROAS: Number(safeNumber(ch.metrics.roas).toFixed(4)),
      });
    });

    // ── Sheet 2: Scenarios ─────────────────────────────────────────────────────
    const scen = workbook.addWorksheet('Scenario Outputs');
    scen.columns = [
      { header: 'Scenario', key: 'Scenario', width: 10 },
      { header: 'LTV / User', key: 'LtvPerUser', width: 14, style: { numFmt: '#,##0.00' } },
      { header: 'Cohort Value', key: 'CohortValue', width: 16, style: { numFmt: '#,##0' } },
      { header: 'LTV:CAC (lifetime)', key: 'LtvToCac', width: 18, style: { numFmt: '0.00"x"' } },
    ];
    scen.getRow(1).font = { bold: true };
    scenarios.forEach((s) => {
      scen.addRow({
        Scenario: s.scenario,
        LtvPerUser: Number(money(s.projectedLtvPerUser).toFixed(4)),
        CohortValue: Number(money(s.projectedCohortValue).toFixed(4)),
        LtvToCac: s.ltvToCac === null ? null : Number(s.ltvToCac.toFixed(4)),
      });
    });

    // ── Sheet 3: Efficiency Alerts ─────────────────────────────────────────────
    const alertSheet = workbook.addWorksheet('Efficiency Alerts');
    alertSheet.columns = [
      { header: 'Channel', key: 'Channel', width: 28 },
      { header: 'Severity', key: 'Severity', width: 10 },
      { header: 'Reason', key: 'Reason', width: 50 },
    ];
    alertSheet.getRow(1).font = { bold: true };
    alerts.forEach((a) => {
      alertSheet.addRow({ Channel: a.channelName, Severity: a.severity.toUpperCase(), Reason: a.reason });
    });

    // ── Sheet 4: Summary ───────────────────────────────────────────────────────
    const summ = workbook.addWorksheet('Summary');
    summ.columns = [
      { header: 'Metric', key: 'Metric', width: 22 },
      { header: 'Value', key: 'Value', width: 18 },
    ];
    summ.getRow(1).font = { bold: true };
    summ.addRows([
      { Metric: 'Currency', Value: currencyNote() },
      { Metric: 'Total Budget', Value: Number(money(safeNumber(totalBudget)).toFixed(4)) },
      { Metric: 'Blended CPA', Value: blendedMetrics.blendedCpa ? Number(money(blendedMetrics.blendedCpa).toFixed(4)) : 'N/A' },
      { Metric: 'Total Conversions', Value: Number(safeNumber(blendedMetrics.totalConversions).toFixed(2)) },
      { Metric: 'Projected Revenue', Value: Number(money(safeNumber(blendedMetrics.projectedRevenue)).toFixed(4)) },
      { Metric: LIFETIME_ROAS_LABEL, Value: Number(safeNumber(blendedMetrics.blendedRoas).toFixed(4)) },
      {
        Metric: MONTH1_ROAS_LABEL,
        Value: blendedMetrics.month1Roas == null ? 'N/A' : Number(safeNumber(blendedMetrics.month1Roas).toFixed(4)),
      },
    ]);

    // ── Optional sandbox sheets ────────────────────────────────────────────────
    if (sandboxSnapshot) {
      const sbSumm = workbook.addWorksheet('Sandbox Summary');
      sbSumm.columns = [{ header: 'Metric', key: 'Metric', width: 22 }, { header: 'Value', key: 'Value', width: 24 }];
      sbSumm.getRow(1).font = { bold: true };
      sbSumm.addRows([
        { Metric: 'Sandbox Enabled', Value: sandboxSnapshot.enabled ? 'Yes' : 'No' },
        { Metric: 'Insight', Value: sandboxSnapshot.summaryText },
        { Metric: 'Baseline Spend', Value: Number(money(sandboxSnapshot.baselineMetrics.totalSpend).toFixed(4)) },
        { Metric: 'Adjusted Spend', Value: Number(money(sandboxSnapshot.adjustedMetrics.totalSpend).toFixed(4)) },
        { Metric: 'Baseline ROI %', Value: Number(sandboxSnapshot.baselineMetrics.roiPct.toFixed(4)) },
        { Metric: 'Adjusted ROI %', Value: Number(sandboxSnapshot.adjustedMetrics.roiPct.toFixed(4)) },
      ]);

      const sbCh = workbook.addWorksheet('Sandbox Channels');
      sbCh.columns = [
        { header: 'Channel', key: 'Channel', width: 28 }, { header: 'Group', key: 'Group', width: 14 },
        { header: 'Baseline Spend', key: 'BaselineSpend', width: 16 }, { header: 'Adjusted Spend', key: 'AdjustedSpend', width: 16 },
        { header: 'Baseline CPA', key: 'BaselineCpa', width: 14 }, { header: 'Adjusted CPA', key: 'AdjustedCpa', width: 14 },
        { header: 'Baseline Lifetime ROAS', key: 'BaselineRoas', width: 22 }, { header: 'Adjusted Lifetime ROAS', key: 'AdjustedRoas', width: 22 },
        { header: 'Churn %', key: 'ChurnPct', width: 10 },
      ];
      sbCh.getRow(1).font = { bold: true };
      sandboxSnapshot.channelComparisons.forEach((c) => {
        sbCh.addRow({
          Channel: c.channelName, Group: c.group,
          BaselineSpend: Number(money(c.baselineSpend).toFixed(4)), AdjustedSpend: Number(money(c.adjustedSpend).toFixed(4)),
          BaselineCpa: Number(money(c.baselineCpa).toFixed(4)), AdjustedCpa: Number(money(c.adjustedCpa).toFixed(4)),
          BaselineRoas: Number(c.baselineRoas.toFixed(4)), AdjustedRoas: Number(c.adjustedRoas.toFixed(4)),
          ChurnPct: Number(c.churnPct.toFixed(4)),
        });
      });

      const sbSc = workbook.addWorksheet('Sandbox Scenarios');
      sbSc.columns = [
        { header: 'Scenario', key: 'Scenario', width: 10 },
        { header: 'Baseline Cohort', key: 'BaselineCohort', width: 16 }, { header: 'Adjusted Cohort', key: 'AdjustedCohort', width: 16 },
        { header: 'Baseline LTV:CAC (lifetime)', key: 'BaselineLtv', width: 26 }, { header: 'Adjusted LTV:CAC (lifetime)', key: 'AdjustedLtv', width: 26 },
        { header: 'Baseline ROI %', key: 'BaselineRoi', width: 14 }, { header: 'Adjusted ROI %', key: 'AdjustedRoi', width: 14 },
      ];
      sbSc.getRow(1).font = { bold: true };
      sandboxSnapshot.scenarioComparisons.forEach((s) => {
        sbSc.addRow({
          Scenario: s.scenario,
          BaselineCohort: Number(money(s.baselineProjectedCohortValue).toFixed(4)),
          AdjustedCohort: Number(money(s.adjustedProjectedCohortValue).toFixed(4)),
          BaselineLtv: s.baselineLtvToCac === null ? null : Number(s.baselineLtvToCac.toFixed(4)),
          AdjustedLtv: s.adjustedLtvToCac === null ? null : Number(s.adjustedLtvToCac.toFixed(4)),
          BaselineRoi: Number(s.baselineRoiPct.toFixed(4)),
          AdjustedRoi: Number(s.adjustedRoiPct.toFixed(4)),
        });
      });
    }

    // ── Write & download ───────────────────────────────────────────────────────
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mediaplan-${new Date().toISOString().split('T')[0]}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  } catch (error) {
    console.error('Excel Export Error:', error);
    throw new Error('Failed to generate Excel export. Please try again.');
  }
}

// ========== PNG EXPORT ==========

export async function exportToPng(): Promise<void> {
  // PNG export is intentionally disabled because DOM capture is not implemented safely
  // across browsers in the current build. UI entry points are removed.
  throw new Error('PNG export is currently unavailable in web builds.');
}

// ========== ENTERPRISE CONFIG EXPORT ==========

interface EnterpriseExportPayload {
  event_name: string;
  generated_at: string;
  plan_name: string;
  /** Currency of every amount in the payload. */
  currency: string;
  total_budget: number;
  target_cpa: number | null;
  target_roas: number | null;
  campaign_allocation: Array<{
    channel_id: string;
    channel_name: string;
    category: string;
    buying_model: string;
    allocation_pct: number;
    planned_budget: number;
    projected_revenue: number;
    projected_roas: number;
    locked: boolean;
  }>;
}

export function exportEnterpriseConfigJson(
  result: EngineResult,
  totalBudget: number,
  globalMultipliers: Pick<GlobalMultipliers, 'cpaTarget' | 'roasTarget'>,
  planName = `${BRAND_NAME} Plan`
): void {
  const payload: EnterpriseExportPayload = {
    event_name: 'media_plan_configuration_ready',
    generated_at: new Date().toISOString(),
    plan_name: planName,
    currency: readStoredCurrency().code,
    total_budget: Number(money(totalBudget).toFixed(2)),
    target_cpa: globalMultipliers.cpaTarget ? Number(money(globalMultipliers.cpaTarget).toFixed(2)) : null,
    target_roas: globalMultipliers.roasTarget ?? null,
    campaign_allocation: result.channels.map((channel) => ({
      channel_id: channel.id,
      channel_name: channel.name,
      category: channel.category,
      buying_model: safeBuyingModelName(channel.buyingModel),
      allocation_pct: Number(channel.allocationPct.toFixed(4)),
      planned_budget: Number(money(channel.metrics.spend).toFixed(2)),
      projected_revenue: Number(money(channel.metrics.revenue).toFixed(2)),
      projected_roas: Number(channel.metrics.roas.toFixed(4)),
      locked: channel.locked,
    })),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `mediaplanner-export-config-${new Date().toISOString().split('T')[0]}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
