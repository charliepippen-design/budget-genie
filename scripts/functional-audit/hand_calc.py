#!/usr/bin/env python3
"""Independent hand calculation of the three audit scenarios.
Definition in force since 2026-11-26: player value is the LIFETIME NGR of one FTD. A month earns
its share of that total along the monthly retention rate r: share(m) = (1-r) * r^(m-1).
Does NOT import or call any app code. Only inputs: scenarios.json + the market table copied as data.
Compares against engine-out.json (what the app's active engine returned)."""
import json, math, sys
sc = json.load(open('scenarios.json')); eng = json.load(open('engine-out.json'))
# Market table (data copied from src/lib/geo-market-data.ts): name -> (tier, CPA, LTV)
GEO = {'Germany':(1,118,285),'Canada':(1,102,255),'Japan':(1,126,295),'United Kingdom':(1,110,272),'Sweden':(1,98,248),
       'Brazil':(2,64,182),'Mexico':(2,58,168),'Spain':(2,72,194),'Italy':(2,69,188),'Poland':(2,61,176),
       'India':(3,31,108),'Nigeria':(3,27,92),'Peru':(3,34,114),'Vietnam':(3,29,98),'South Africa':(3,36,119)}
def tier_avg(t, k): xs=[v[k] for v in GEO.values() if v[0]==t]; return sum(xs)/len(xs)
REF_CPA, REF_LTV = tier_avg(1,1), tier_avg(1,2)
rows=[]  # (scenario, quantity, expected, app, note)
extra=[] # per-channel payback, outside the original 145 quantities
def cmp(s, q, exp, app, note='', tol=0.005):
    if exp is None or app is None: ok = (exp is None and app is None)
    else: ok = abs(exp-app) <= tol*max(1,abs(exp))
    rows.append((s,q,exp,app,'OK' if ok else 'DIFF',note))
for key in 'ABC':
    s=sc[key]; a=s['assumptions']; e=eng[key]; B=s['budget']
    # --- markets
    if s['geos']:
        cpa=sum(GEO[g][1] for g in s['geos'])/len(s['geos']); ltv=sum(GEO[g][2] for g in s['geos'])/len(s['geos'])
    else:
        w=[s['tiers']['tier1'],s['tiers']['tier2'],s['tiers']['tier3']]; tot=sum(w)
        cpa=sum(w[i]*tier_avg(i+1,1) for i in range(3))/tot; ltv=sum(w[i]*tier_avg(i+1,2) for i in range(3))/tot
    cost_idx, val_idx = cpa/REF_CPA, ltv/REF_LTV
    value = a['playerValue']*val_idx           # lifetime value of one FTD in these markets
    act=[c for c in s['channels'] if c.get('active',True)]
    fixed=[c for c in act if c['model'] in ('FLAT_FEE','RETAINER')]; var=[c for c in act if c not in fixed]
    pool=max(0,B-sum(c['price'] for c in fixed)); alloc_tot=sum(c['alloc'] for c in var)
    T=dict(spend=0,ftd=0,rev=0)
    for c in s['channels']:
        ec=next(x for x in e['channels'] if x['id']==c['id'])
        if not c.get('active',True): spend=ftd=rev=0.0; cpa_c=None
        else:
            m=c['model']
            spend = c['price'] if c in fixed else pool*c['alloc']/alloc_tot*a['spendMultiplier']
            ctr=(c.get('ctr',1)+a['ctrBump'])/100; cr=c.get('cr',2.5)/100
            if m=='CPM':   ftd=spend/(c['price']*cost_idx)*1000*ctr*cr
            elif m=='CPC': ftd=spend/(c['price']*cost_idx)*cr
            elif m=='CPA': ftd=spend/c['price']                        # contract: one FTD costs the CPA typed, in any market, at any budget
            elif m=='REV_SHARE': ftd=spend/(value*c['secondary']/100)  # payout = share of the player's value
            elif m=='HYBRID': ftd=spend/(c['price']*cost_idx+value*c['secondary']/100)
            else: ftd=c['traffic']*cr                                  # flat fee / retainer: bought traffic x CR
            # diminishing returns only where the buyer pays for media (not per outcome) and set a ceiling
            if c.get('sat') and m in ('CPM','CPC','FLAT_FEE','RETAINER'): ftd/= (1+spend/c['sat'])
            rev=ftd*value; cpa_c=spend/ftd if ftd>0 else None
        n=f"{c['name']} [{c['model']}]"
        cmp(key,f"{n} spend",spend,ec['spend']); cmp(key,f"{n} FTDs",ftd,ec['conversions'])
        cmp(key,f"{n} cost per FTD",cpa_c,ec['cpa'] if ec['cpa'] else None); cmp(key,f"{n} lifetime value",rev,ec['revenue'])
        cmp(key,f"{n} ROAS",(rev/spend if spend else 0),ec['roas'])
        T['spend']+=spend; T['ftd']+=ftd; T['rev']+=rev
    t=e['totals']
    cmp(key,'TOTAL spend',T['spend'],t['totalSpend']); cmp(key,'TOTAL FTDs',T['ftd'],t['totalConversions'])
    bcpa=T['spend']/T['ftd']; cmp(key,'Blended cost per FTD',bcpa,t['blendedCpa'])
    cmp(key,'Cohort lifetime value',T['rev'],t['projectedRevenue']); cmp(key,'Lifetime ROAS',T['rev']/T['spend'],t['blendedRoas'])
    # --- revenue waterfall, month 1: this month's FTDs earn the first-month share of their lifetime value
    rm=e['revenueModelMonth']; r=a['retentionRate']
    v_plan=T['rev']/T['ftd']                       # lifetime NGR per FTD of the plan's cohort
    share=lambda m: (1-r)*r**(m-1)
    ngr=T['ftd']*v_plan*share(1); ggr=ngr/(1-a['bonusRate']); bonus=ggr-ngr
    cmp(key,'Registrations',T['ftd']/a['regToFtdCvr'],rm['registrations'])
    cmp(key,'GGR month 1',ggr,rm['ggr']); cmp(key,'Bonus month 1',bonus,rm['bonus']); cmp(key,'NGR month 1',ngr,rm['ngr'])
    cmp(key,'Contribution month 1 (NGR - spend)',ngr-T['spend'],rm['grossContribution'])
    cmp(key,'Net / month (KPI)',ngr-T['spend'],e['economics']['netValuePerMonth'])
    # --- cohort payback: first month in which cumulative NGR per FTD covers the cost per FTD (month-by-month search)
    def payback(value, cost):
        cum=0.0
        for m in range(1, 2000):
            cum+=value*share(m)
            if cum>=cost: return m
        return None
    cmp(key,'Payback month (plan)',payback(v_plan,bcpa),e['customerValue']['paybackMonth'],f'value/FTD={v_plan:.2f}, month-1 NGR/FTD={v_plan*share(1):.2f}, cost per FTD={bcpa:.2f}')
    # the months of the app's own curve must add up to the lifetime value the plan uses for ROAS
    life_from_months=sum(v_plan*share(m) for m in range(1, 2000))
    cmp(key,'Lifetime value per FTD: sum of monthly NGR vs value used for ROAS',life_from_months,rm['ngr']/e['totals']['totalConversions']/(1-r) if e['totals']['totalConversions'] else None,'app column = lifetime implied by the app month-1 NGR per app FTD')
    v12=sum(v_plan*share(m) for m in range(1, 13))
    cmp(key,'12-month value per FTD',v12,e['customerValue']['v12'],f'lifetime value per FTD={v_plan:.2f}')
    assert e['customerValue']['v12'] <= e['totals']['projectedRevenue']/e['totals']['totalConversions'] + 1e-9, 'app: 12-month value above lifetime value'
    for c in s['channels']:
        ec=next(x for x in e['channels'] if x['id']==c['id'])
        if ec['conversions']>0:
            extra.append((key,f"{c['name']} payback month",payback(ec['revenue']/ec['conversions'],ec['cpa']),ec['payback']))
    # --- scenarios: Base = the plan, Bear/Bull = -/+15% on value per FTD
    for nm,l in (('Bear',.85),('Base',1),('Bull',1.15)):
        es=next(x for x in e['scenarios'] if x['scenario']==nm)
        cmp(key,f'{nm} cohort value',T['rev']*l,es['projectedCohortValue']); cmp(key,f'{nm} LTV:CAC',T['rev']*l/T['spend'],es['ltvToCac'])
    print(f"{key}: cost index {cost_idx:.4f}, value index {val_idx:.4f}, value/FTD {value:.2f}")
f=lambda v: '—' if v is None else (f'{v:,.2f}' if abs(v)<1000 else f'{v:,.0f}')
bad=[r for r in rows if r[4]=='DIFF']
print(f"\n{len(rows)} quantities compared, {len(rows)-len(bad)} match (within 0.5%), {len(bad)} differ\n")
with open('comparison.md','w') as out:
    for key in 'ABC':
        out.write(f"\n#### {sc[key]['title']}\n\n| Grandezza | Atteso (calcolo a mano) | App (motore attivo) | Esito |\n|---|---:|---:|---|\n")
        for s,q,x,y,ok,note in rows:
            if s==key: out.write(f"| {q} | {f(x)} | {f(y)} | {ok} |\n")
for s,q,x,y,ok,note in bad: print(f"{s} | {q} | expected {f(x)} | app {f(y)} | {note}")
print("\nPer-channel cohort payback (extra rows):")
for s,q,x,y in extra: print(f"{s} | {q} | expected {x} | app {y} | {'OK' if x==y else 'DIFF'}")
