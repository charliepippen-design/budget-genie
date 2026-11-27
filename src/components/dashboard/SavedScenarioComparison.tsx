import { useMemo } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useCurrency } from '@/contexts/CurrencyContext';
import { useMediaPlanStore } from '@/hooks/use-media-plan-store';
import { useVerticalConfig } from '@/hooks/use-vertical-config';
import { paybackPeriodText } from '@/lib/payback-label';
import { compareSavedScenarios, MIN_SCENARIOS_TO_COMPARE, type ScenarioFigures } from '@/lib/scenario-comparison';

/**
 * The scenarios saved in this tab, side by side. Each one is recomputed by the engine from what
 * was saved, so the figures are the ones the scenario would show if loaded.
 */
export function SavedScenarioComparison() {
  const presets = useMediaPlanStore((s) => s.presets);
  const vertical = useMediaPlanStore((s) => s.onboardingVertical);
  const { format } = useCurrency();
  const vc = useVerticalConfig();
  const scenarios = useMemo(() => compareSavedScenarios(presets, vertical), [presets, vertical]);

  if (scenarios.length < MIN_SCENARIOS_TO_COMPARE) {
    return (
      <Card className="border-border">
        <CardContent className="py-12 text-center text-muted-foreground" data-testid="scenario-comparison-empty">
          Save at least two scenarios to compare them
          {scenarios.length === 1 ? ` (1 saved: ${scenarios[0].name}).` : '.'}
        </CardContent>
      </Card>
    );
  }

  const rows: Array<{ label: string; value: (s: ScenarioFigures) => string }> = [
    { label: 'Budget / month', value: (s) => format(s.budget) },
    { label: vc.terms.conversionPlural, value: (s) => Math.round(s.conversions).toLocaleString('en-US') },
    { label: vc.terms.costPerConversion, value: (s) => (s.costPerConversion === null ? 'n/a' : format(s.costPerConversion)) },
    { label: 'Lifetime ROAS', value: (s) => `${s.lifetimeRoas.toFixed(2)}x` },
    { label: 'Net / month', value: (s) => (s.netPerMonth === null ? 'n/a' : format(s.netPerMonth)) },
    { label: 'Payback', value: (s) => paybackPeriodText(s.paybackMonth, vertical) },
  ];

  return (
    <Card className="border-border">
      <CardContent className="p-0">
        <Table data-testid="scenario-comparison">
          <TableHeader>
            <TableRow>
              <TableHead>Metric</TableHead>
              {scenarios.map((s) => (
                <TableHead key={s.name} className="text-right">
                  {s.name}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.label}>
                <TableCell className="font-medium">{row.label}</TableCell>
                {scenarios.map((s) => (
                  <TableCell key={s.name} className="text-right font-mono">
                    {row.value(s)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
