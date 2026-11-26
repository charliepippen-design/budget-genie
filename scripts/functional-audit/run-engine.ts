/* eslint-disable @typescript-eslint/no-explicit-any -- audit runner: scenario JSON is untyped */
// Feeds the audit scenarios to the app's ACTIVE (default) engine and dumps what it returns.
import fs from 'node:fs';
import { computePlanResult, getEngine } from '@/engine';
const file = process.argv[2];
const sc = JSON.parse(fs.readFileSync(file, 'utf8'));
const out: Record<string, unknown> = {};
for (const key of ['A', 'B', 'C']) {
  const s = sc[key];
  const channels = s.channels.map((c: any) => {
    const fixed = c.model === 'FLAT_FEE' || c.model === 'RETAINER';
    const baselineMetrics: any = {};
    if (c.ctr !== undefined) baselineMetrics.ctr = c.ctr;
    if (c.cr !== undefined) baselineMetrics.conversionRate = c.cr;
    if (c.traffic !== undefined) baselineMetrics.trafficPerUnit = c.traffic;
    if (c.sat !== undefined) baselineMetrics.saturationCeiling = c.sat;
    return { id: c.id, name: c.name, category: 'Affiliate', allocationPct: c.alloc, family: c.family, buyingModel: c.model,
      typeConfig: { family: c.family, buyingModel: c.model, price: c.price, secondaryPrice: c.secondary ?? 0, baselineMetrics },
      tier: fixed ? 'fixed' : 'scalable', maxSpendLimit: 0, locked: false, isActive: c.active !== false };
  });
  const state: any = { totalBudget: s.budget, channels, globalMultipliers: s.assumptions, activeTiers: s.tiers, activeGeos: s.geos, geoOverrides: {}, onboardingVertical: 'igaming', observedLtv: { m1: null, m3: null, m6: null } };
  const r: any = computePlanResult(state);
  out[key] = { engine: r.engine, active: getEngine().id,
    channels: r.channels.map((c: any) => ({ id: c.id, ...c.metrics, payback: r.channelInsights[c.id].paybackMonths, spendShare: r.channelInsights[c.id].spendSharePct })),
    totals: r.totals, economics: r.economics, roas: r.roas, revenueModelMonth: r.revenueModelMonth,
    customerValue: { paybackMonth: r.customerValue.paybackMonth, v12: r.customerValue.valuePerCustomer12m, ltvToCac12m: r.customerValue.ltvToCac12m, curve: r.customerValue.curve.map((p: any) => p.cumulativeLtvPerUser) },
    scenarios: r.scenarios, integrity: r.alerts.integrity };
}
fs.writeFileSync(file.replace('scenarios.json', 'engine-out.json'), JSON.stringify(out, null, 1));
console.log('engine:', JSON.stringify((out as any).A.engine), 'written');
