import React, { useState, useCallback, useMemo, lazy, Suspense } from 'react';
import { motion } from 'framer-motion';
// FIX: Use the requested relative import for the store
// FIX: Use the requested relative import for the store
import { useProjectStore } from '../../store/useProjectStore';
import {
  ChannelWithMetrics,
  useChannelsWithMetrics,
  useGeoMarketProfile,
  usePlanResult,
} from '@/hooks/use-media-plan-store'; // Keep types/helpers valid
import { deriveValuePerConversion } from '@/lib/value-derivation';
import { parseRateInput } from '@/lib/igaming-revenue-model';

// FIX: Use relative imports for UI components as requested
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Slider } from '../../components/ui/slider';
import { Label } from '../../components/ui/label';
import { Badge } from '../../components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '../../components/ui/tooltip';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '../../components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';

import {
  Plus,
  Trash2,
  Settings,
  RotateCcw,
  Layers,
  Wand2,
  Tag,
  Folder,
  BadgeDollarSign,
  Percent,
  Info,
} from 'lucide-react';
import { CATEGORY_INFO } from '@/lib/mediaplan-data';
import { useToast } from '@/hooks/use-toast';
import { useCurrency } from '@/contexts/CurrencyContext';
import { cn, sanitizeChannelName } from '@/lib/utils';
import { BRAND_NAME } from '@/lib/brand';
import { useTheme } from '@/hooks/use-theme';
import { useVerticalConfig } from '@/hooks/use-vertical-config';
import { ConfirmDialog, type ConfirmRequest } from '@/components/common/ConfirmDialog';
import { ChannelEditor } from './ChannelEditor';
import { OptimizationControls } from './OptimizationControls';
import { ChannelCategory } from '@/lib/mediaplan-data';
import { BuyingModel, BUYING_MODEL_INFO, inferChannelFamily } from '@/types/channel';
import {
  defaultModelForCategory,
  modelChoicesForCategory,
  parsePriceInput,
  sanitizePriceInput,
} from '@/lib/add-channel-form';
import type { GlobalMultipliers } from '@/hooks/use-media-plan-store';

const BudgetWizard = lazy(() =>
  import('./BudgetWizard').then((m) => ({ default: m.BudgetWizard }))
);

const GLOBAL_MULTIPLIERS_FALLBACK: GlobalMultipliers = {
  spendMultiplier: 1,
  defaultCpmOverride: null,
  ctrBump: 0,
  cpaTarget: null,
  roasTarget: null,
  playerValue: 150,
  retentionRate: 0.55,
  regToFtdCvr: 0.2,
  turnoverRate: 1,
  margin: 0.06,
  bonusRate: 0.25,
};

/** Editable value per conversion; commits on Enter or when the field loses focus. */
function ValuePerConversionInput({ value, onCommit }: { value: number; onCommit: (next: number) => boolean }) {
  const shown = (Math.round(value * 100) / 100).toString();
  const [draft, setDraft] = useState(shown);
  React.useEffect(() => {
    setDraft(shown);
  }, [shown]);
  const commit = () => {
    const next = parseFloat(draft);
    if (!Number.isFinite(next) || next <= 0 || next === parseFloat(shown) || !onCommit(next)) setDraft(shown);
  };
  return (
    <Input
      type="number"
      min="0"
      step="1"
      aria-label="Lifetime NGR per FTD"
      data-testid="lifetime-ngr-per-ftd"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      className="mt-1 h-8 w-40 font-mono text-sm"
    />
  );
}

// ------------------------------------------------------------------
// SUB-COMPONENT: GlobalMultipliers
// ------------------------------------------------------------------
const GlobalMultipliers: React.FC = () => {
  // We can use the same store hook here
  const {
    globalMultipliers = GLOBAL_MULTIPLIERS_FALLBACK,
    setGlobalMultipliers,
    setValuePerConversion,
    totalBudget,
  } = useProjectStore();
  const { revenueModelMonth, channels: resultChannels } = usePlanResult();
  const geoProfile = useGeoMarketProfile();
  // Display only: how the value above becomes the value per FTD the plan's figures use.
  const valueSteps = deriveValuePerConversion(globalMultipliers.playerValue, resultChannels, geoProfile);
  const vc = useVerticalConfig();
  const { symbol, format, toInput, fromDisplay } = useCurrency();
  const { toast } = useToast();
  const { theme } = useTheme();
  const isDark = theme === 'dark' || theme === 'contrast';
  const isIgaming = vc.vertical === 'igaming';

  const revenueModelOutputs = isIgaming ? revenueModelMonth : null;

  return (
    <div className="space-y-4">
      {/* Spend Multiplier */}
      <div className="space-y-2">
        <div className="flex justify-between items-center text-xs">
          <div className="flex items-center gap-1">
            <Label className={cn(isDark ? 'text-slate-400' : 'text-slate-600')}>
              Spend Multiplier
            </Label>
            <Tooltip>
              <TooltipTrigger asChild>
                <button type="button" aria-label="Spend Multiplier info">
                  <Info className="w-3 h-3 text-muted-foreground" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="top" className="max-w-[160px]">
                Scales all channel budgets proportionally. Use this to model what happens if your
                total spend increases or decreases without changing your allocation mix.
              </TooltipContent>
            </Tooltip>
          </div>
          <span className={cn('font-mono', isDark ? 'text-slate-200' : 'text-slate-800')}>
            {globalMultipliers.spendMultiplier.toFixed(2)}x
          </span>
        </div>
        <Slider
          value={[globalMultipliers.spendMultiplier]}
          onValueChange={([v]) => setGlobalMultipliers({ spendMultiplier: v })}
          onValueCommit={([v]) => {
            const newBudget = totalBudget * v;
            toast({
              title: 'Budget Scaled',
              description: `Effective budget is now ${format(newBudget)}`,
            });
          }}
          min={0.8}
          max={2}
          step={0.05}
          className="mt-1"
        />
      </div>

      {/* Targets */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label
            className={cn(
              'text-xs uppercase tracking-wider',
              isDark ? 'text-slate-500' : 'text-slate-600'
            )}
          >
            CPA Target
          </Label>
          <div className="relative">
            <span
              className={cn(
                'absolute left-2 top-2.5 text-sm',
                isDark ? 'text-slate-500' : 'text-slate-600'
              )}
            >
              {symbol}
            </span>
            <Input
              type="number"
              value={globalMultipliers.cpaTarget ? toInput(globalMultipliers.cpaTarget) : ''}
              onChange={(e) =>
                setGlobalMultipliers({
                  cpaTarget: parseFloat(e.target.value) > 0 ? fromDisplay(parseFloat(e.target.value)) : null,
                })
              }
              placeholder="None"
              className={cn(
                'h-10 pl-7 text-sm',
                isDark
                  ? 'bg-[#141414] border-slate-700 text-slate-200'
                  : 'bg-white border-slate-300 text-slate-900'
              )}
            />
          </div>
        </div>
        <div className="space-y-1">
          <Label
            className={cn(
              'text-xs uppercase tracking-wider',
              isDark ? 'text-slate-500' : 'text-slate-600'
            )}
          >
            ROAS Target
          </Label>
          <div className="relative">
            <span
              className={cn(
                'absolute left-2 top-2.5 text-sm',
                isDark ? 'text-slate-500' : 'text-slate-600'
              )}
            >
              x
            </span>
            <Input
              type="number"
              value={globalMultipliers.roasTarget || ''}
              onChange={(e) =>
                setGlobalMultipliers({
                  roasTarget: parseFloat(e.target.value) > 0 ? parseFloat(e.target.value) : null,
                })
              }
              placeholder="None"
              className={cn(
                'h-10 pl-7 text-sm',
                isDark
                  ? 'bg-[#141414] border-slate-700 text-slate-200'
                  : 'bg-white border-slate-300 text-slate-900'
              )}
            />
          </div>
        </div>
      </div>

      {isIgaming && revenueModelOutputs ? (
        <div className="rounded-xl border border-border/60 p-4 space-y-4 bg-background/40">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <BadgeDollarSign className="w-4 h-4 text-emerald-400" />
              <Label
                className={cn(
                  'text-sm font-semibold',
                  isDark ? 'text-slate-200' : 'text-slate-900'
                )}
              >
                Revenue Model
              </Label>
            </div>
            <p className={cn('text-xs', isDark ? 'text-slate-400' : 'text-slate-600')}>
              A new depositor's lifetime NGR is earned month by month along the retention rate. The
              figures below are this month's FTDs in their first month.
            </p>
            <p
              id="rate-input-hint"
              className={cn('text-xs', isDark ? 'text-slate-400' : 'text-slate-600')}
            >
              Enter rates as decimals between 0 and 1: 0.55 means 55%.
            </p>
          </div>

          <div className="rounded-lg border border-border/50 bg-muted/20 p-3">
            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
              Lifetime NGR per FTD
            </p>
            <ValuePerConversionInput
              value={toInput(valueSteps ? valueSteps.channelMixValue : globalMultipliers.playerValue)}
              onCommit={(typed) => {
                const next = fromDisplay(typed);
                return valueSteps ? setValuePerConversion(next) : (setGlobalMultipliers({ playerValue: next }), true);
              }}
            />
            <p className={cn('mt-1 text-xs', isDark ? 'text-slate-400' : 'text-slate-600')}>
              Net gaming revenue (after bonuses) one first-time depositor brings in over their whole
              life. It is a lifetime total, not a monthly figure: with a retention rate of{' '}
              {(globalMultipliers.retentionRate * 100).toFixed(0)}%, {' '}
              {((1 - Math.min(0.99, Math.max(0, globalMultipliers.retentionRate))) * 100).toFixed(0)}% of it is
              earned in the first month. It is the average of the channels' values, weighted by their
              FTDs: change it and every channel's value is rescaled in proportion.
            </p>
            {valueSteps ? (
              <p
                className={cn('mt-2 font-mono text-xs', isDark ? 'text-slate-300' : 'text-slate-700')}
                data-testid="lifetime-ngr-derivation"
              >
                Channel values weighted by FTDs {format(valueSteps.channelMixValue)} (
                {valueSteps.channelsWithOwnValue} of {valueSteps.channelCount} channels use their own value
                {valueSteps.channelsWithOwnValue < valueSteps.channelCount
                  ? `, the others the fallback ${format(valueSteps.baseValue)}`
                  : ''}
                ) × market factor {valueSteps.marketFactor.toFixed(3)} (market reference LTV{' '}
                {format(valueSteps.marketLtv)} ÷ Tier 1 {format(valueSteps.referenceLtv)}) ={' '}
                {format(valueSteps.planValue)} per FTD used by the plan
              </p>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label
                className={cn(
                  'text-xs uppercase tracking-wider',
                  isDark ? 'text-slate-500' : 'text-slate-600'
                )}
              >
                Reg to FTD CVR
              </Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                max="1"
                aria-describedby="rate-input-hint"
                value={globalMultipliers.regToFtdCvr}
                onChange={(e) => setGlobalMultipliers({ regToFtdCvr: parseRateInput(e.target.value) })}
                className={cn(
                  'h-10 text-sm',
                  isDark
                    ? 'bg-[#141414] border-slate-700 text-slate-200'
                    : 'bg-white border-slate-300 text-slate-900'
                )}
              />
            </div>
            <div className="space-y-1">
              <Label
                className={cn(
                  'text-xs uppercase tracking-wider',
                  isDark ? 'text-slate-500' : 'text-slate-600'
                )}
              >
                Monthly Retention Rate
              </Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                max="1"
                aria-describedby="rate-input-hint"
                value={globalMultipliers.retentionRate}
                onChange={(e) => setGlobalMultipliers({ retentionRate: parseRateInput(e.target.value) })}
                className={cn(
                  'h-10 text-sm',
                  isDark
                    ? 'bg-[#141414] border-slate-700 text-slate-200'
                    : 'bg-white border-slate-300 text-slate-900'
                )}
              />
            </div>
            <div className="space-y-1 col-span-2">
              <Label
                className={cn(
                  'text-xs uppercase tracking-wider',
                  isDark ? 'text-slate-500' : 'text-slate-600'
                )}
              >
                Bonus Rate
              </Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                max="1"
                aria-describedby="rate-input-hint"
                value={globalMultipliers.bonusRate}
                onChange={(e) => setGlobalMultipliers({ bonusRate: parseRateInput(e.target.value) })}
                className={cn(
                  'h-10 text-sm',
                  isDark
                    ? 'bg-[#141414] border-slate-700 text-slate-200'
                    : 'bg-white border-slate-300 text-slate-900'
                )}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-border/50 p-3 bg-muted/20">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">GGR (month 1)</p>
              <p className="mt-1 font-mono text-sm">{format(revenueModelOutputs.ggr)}</p>
            </div>
            <div className="rounded-lg border border-border/50 p-3 bg-muted/20">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Bonus (month 1)</p>
              <p className="mt-1 font-mono text-sm">{format(revenueModelOutputs.bonus)}</p>
            </div>
            <div className="rounded-lg border border-border/50 p-3 bg-muted/20">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">NGR (month 1)</p>
              <p className="mt-1 font-mono text-sm">{format(revenueModelOutputs.ngr)}</p>
            </div>
            <div className="rounded-lg border border-border/50 p-3 bg-muted/20">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Gross Contribution (month 1)
              </p>
              <p className="mt-1 font-mono text-sm">
                {format(revenueModelOutputs.grossContribution)}
              </p>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

// ------------------------------------------------------------------
// SUB-COMPONENT: ChannelItem
// ------------------------------------------------------------------
const ChannelItem: React.FC<{ channel: ChannelWithMetrics }> = ({ channel }) => {
  const { deleteChannel } = useProjectStore();
  const { toast } = useToast();
  const { theme } = useTheme();
  const isDark = theme === 'dark' || theme === 'contrast';

  const handleDelete = () => {
    deleteChannel(channel.id);
    toast({ title: 'Channel Deleted', description: `${channel.name} has been removed.` });
  };

  const isWarning = channel.aboveCpaTarget || channel.belowRoasTarget;
  const isApproachingThreshold = !isWarning && channel.metrics.roas < 2;
  const dotClass = isWarning
    ? 'bg-red-500'
    : isApproachingThreshold
      ? 'bg-amber-500'
      : 'bg-green-500';
  const dotTooltip = isWarning
    ? 'Below target — review allocation'
    : isApproachingThreshold
      ? 'Approaching target threshold'
      : 'Performing above target';

  return (
    <div
      className={cn(
        'group flex items-center justify-between p-3 rounded-lg border transition-all mb-2',
        isDark
          ? 'border-slate-800 bg-slate-900/50 hover:border-slate-600'
          : 'border-slate-200 bg-white hover:border-slate-300',
        isWarning && 'border-red-900/50 bg-red-900/10'
      )}
    >
      {/* LEFT: Data Column (Never obscured) */}
      <div className="flex items-center gap-3 min-w-0 overflow-hidden">
        {/* Status Dot */}
        <Tooltip>
          <TooltipTrigger asChild>
            <div
              className={cn(
                'w-2.5 h-2.5 rounded-full shrink-0',
                channel.isActive ? dotClass : 'bg-slate-600'
              )}
            />
          </TooltipTrigger>
          <TooltipContent side="top" className="max-w-[160px]">
            {dotTooltip}
          </TooltipContent>
        </Tooltip>

        <div className="flex flex-col min-w-0">
          <span
            className={cn(
              'text-sm font-medium truncate',
              isWarning ? 'text-red-500' : isDark ? 'text-slate-200' : 'text-slate-900'
            )}
          >
            {channel.name}
          </span>
          <div
            className={cn(
              'flex items-center gap-2 text-xs',
              isDark ? 'text-slate-500' : 'text-slate-600'
            )}
          >
            <span
              className={cn(
                'uppercase tracking-wider font-bold text-[10px] px-1.5 rounded',
                isDark ? 'bg-slate-800' : 'bg-slate-100'
              )}
            >
              {BUYING_MODEL_INFO[channel.buyingModel]?.name ?? channel.buyingModel}
            </span>
            <span className={cn('truncate', isDark ? 'text-slate-400' : 'text-slate-600')}>
              {channel.allocationPct.toFixed(1)}% Alloc
            </span>
          </div>
        </div>
      </div>

      {/* RIGHT: Action Icons (Visible on group-hover) */}
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity pl-2">
        <ChannelEditor
          channel={channel}
          trigger={
            <button
              className={cn(
                'p-1.5 rounded-md transition-colors',
                isDark
                  ? 'text-slate-400 hover:text-white hover:bg-slate-700'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              )}
              title="Configure"
              onClick={(e) => e.stopPropagation()}
            >
              <Settings className="w-4 h-4" />
            </button>
          }
        />

        <button
          onClick={(e) => {
            e.stopPropagation();
            handleDelete();
          }}
          className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-red-400/10 rounded-md transition-colors"
          title="Delete"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

// ------------------------------------------------------------------
// MAIN COMPONENT: SettingsConsole
// ------------------------------------------------------------------
export const SettingsConsole: React.FC = () => {
  const { symbol, fromDisplay } = useCurrency();
  const { channels, addChannel, resetAll, totalBudget, globalMultipliers } = useProjectStore();
  const channelsWithMetrics = useChannelsWithMetrics();
  const { toast } = useToast();
  const { theme } = useTheme();
  const isDark = theme === 'dark' || theme === 'contrast';

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [newName, setNewName] = useState('');
  const [newCat, setNewCat] = useState<ChannelCategory>('Display/Programmatic');
  const [newModel, setNewModel] = useState<BuyingModel>('CPM');
  const [newPriceRaw, setNewPriceRaw] = useState('5');
  const [priceError, setPriceError] = useState<string | null>(null);

  const modelChoices = useMemo(() => modelChoicesForCategory(newCat), [newCat]);

  const handleCategoryChange = useCallback((value: string) => {
    const category = value as ChannelCategory;
    setNewCat(category);
    setNewModel(defaultModelForCategory(category));
  }, []);

  const handlePriceChange = useCallback((raw: string) => {
    setNewPriceRaw(sanitizePriceInput(raw));
    setPriceError(null);
  }, []);

  const handlePriceBlur = useCallback(() => {
    setPriceError(parsePriceInput(newPriceRaw).error);
  }, [newPriceRaw]);

  const priceMeta = useMemo(() => {
    switch (newModel) {
      case 'CPM':
        return { label: 'CPM Price', prefix: symbol, suffix: 'per 1K' };
      case 'CPA':
        return { label: 'Target CPA', prefix: symbol, suffix: 'per conversion' };
      case 'REV_SHARE':
        return { label: 'RevShare %', prefix: '', suffix: '%' };
      case 'FLAT_FEE':
        return { label: 'Flat Fee', prefix: symbol, suffix: 'total' };
      case 'CPC':
        return { label: 'CPC Price', prefix: symbol, suffix: 'per click' };
      case 'RETAINER':
        return { label: 'Monthly Retainer', prefix: symbol, suffix: 'per month' };
      default:
        return { label: 'Price', prefix: symbol, suffix: '' };
    }
  }, [newModel, symbol]);

  const handleCreateChannel = useCallback(() => {
    // Sanitize channel name to prevent XSS and enforce constraints
    const sanitizedName = sanitizeChannelName(newName);
    if (!sanitizedName) {
      toast({
        title: 'Invalid Name',
        description: 'Channel name is invalid or empty (after sanitization)',
        variant: 'destructive',
      });
      return;
    }

    const parsedPrice = parsePriceInput(newPriceRaw);
    if (parsedPrice.error !== null) {
      setPriceError(parsedPrice.error);
      toast({ title: parsedPrice.error, variant: 'destructive' });
      return;
    }
    // Typed in the selected currency (every buying model's price is an amount of money).
    const newPrice = fromDisplay(parsedPrice.value);

    const family = inferChannelFamily(sanitizedName);
    addChannel({
      name: sanitizedName,
      category: newCat,
      family,
      buyingModel: newModel,
      typeConfig: {
        family,
        buyingModel: newModel,
        price: newPrice,
        baselineMetrics: { ctr: 1.0, conversionRate: 1.5, aov: 100 },
      },
    });
    setNewName('');
    setIsAddOpen(false);
    toast({
      title: 'Channel Added',
      description: `Channel created: ${sanitizedName}`,
    });
  }, [addChannel, fromDisplay, newCat, newModel, newName, newPriceRaw, toast]);

  const channelItems = useMemo(
    () => channelsWithMetrics.map((channel) => <ChannelItem key={channel.id} channel={channel} />),
    [channelsWithMetrics]
  );

  return (
    // ROOT CONTAINER: Deep Blue Background
    <div
      className={cn(
        'h-full w-full flex flex-col overflow-hidden transition-colors duration-300',
        isDark ? 'bg-[#141414] text-slate-100' : 'bg-slate-50 text-slate-900'
      )}
    >
      {/* <div className="text-yellow-500 font-mono">DEBUG MODE: Settings Console</div> */}
      <ConfirmDialog request={confirmRequest} onClose={() => setConfirmRequest(null)} />
      <div
        className={cn(
          'p-4 border-b space-y-4 flex-shrink-0 z-10 transition-colors duration-300',
          isDark ? 'border-slate-800 bg-[#141414]' : 'border-slate-200 bg-white'
        )}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings className={cn('w-5 h-5', isDark ? 'text-indigo-500' : 'text-indigo-600')} />
            <h2
              className={cn(
                'font-bold text-base tracking-tight',
                isDark ? 'text-white' : 'text-slate-900'
              )}
            >
              {BRAND_NAME}
            </h2>
          </div>

          <div className="flex items-center gap-1">
            <Suspense fallback={null}>
              <BudgetWizard
                trigger={
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 text-indigo-400 hover:text-indigo-300 hover:bg-indigo-500/10"
                    title="Auto-Distribute"
                  >
                    <Wand2 className="w-5 h-5" />
                  </Button>
                }
              />
            </Suspense>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                setConfirmRequest({
                  title: 'Reset the entire plan?',
                  description: 'This clears budget and channel settings. Ctrl+Z can undo it.',
                  confirmLabel: 'Reset plan',
                  onConfirm: () => {
                    resetAll();
                    toast({
                      title: 'Plan Reset',
                      description: 'Use Undo (Ctrl+Z) to restore if needed.',
                    });
                  },
                })
              }
              className={cn(
                'text-sm h-9 px-3',
                isDark
                  ? 'text-slate-500 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              )}
            >
              <RotateCcw className="w-4 h-4 mr-1.5" /> Reset
            </Button>
          </div>
        </div>

        {/* Render Global Multipliers safely in a Card */}
        <div
          className={cn(
            'p-4 rounded-xl border shadow-sm mb-2 transition-colors duration-300',
            isDark ? 'bg-[#1c1c1c] border-slate-800' : 'bg-white border-slate-200'
          )}
        >
          <GlobalMultipliers />
          <div className="mt-3">
            <OptimizationControls />
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
        <div className="flex items-center justify-between mb-2 px-1">
          <div className="flex items-center gap-2">
            <Layers className={cn('w-3.5 h-3.5', isDark ? 'text-slate-500' : 'text-slate-600')} />
            <span
              className={cn(
                'text-xs font-semibold uppercase tracking-wider',
                isDark ? 'text-slate-500' : 'text-slate-600'
              )}
            >
              Active Channels
            </span>
          </div>
          <span className="bg-indigo-500/10 text-indigo-400 text-[10px] px-2 py-0.5 rounded-full font-mono border border-indigo-500/20">
            {channels.length}
          </span>
        </div>

        <div className="space-y-3 pb-10">
          {/* <div className="text-slate-500 text-xs">Debugging List...</div> */}
          {channelItems}
        </div>

        <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
          <DialogTrigger asChild>
            <Button
              variant="outline"
              className={cn(
                'w-full border-2 border-dashed bg-transparent h-12 rounded-xl transition-all',
                isDark
                  ? 'border-slate-800 text-slate-500 hover:text-indigo-400 hover:border-indigo-500/50 hover:bg-indigo-500/5'
                  : 'border-slate-300 text-slate-600 hover:text-indigo-600 hover:border-indigo-400/70 hover:bg-indigo-500/5'
              )}
            >
              <Plus className="w-4 h-4 mr-2" />
              Add Channel
            </Button>
          </DialogTrigger>
          <DialogContent
            overlayClassName="backdrop-blur-md bg-slate-950/80"
            className="bg-slate-900 border border-slate-700 shadow-2xl rounded-xl p-6"
          >
            <DialogHeader>
              <DialogTitle className="text-slate-100">Add New Channel</DialogTitle>
              <DialogDescription className="text-slate-400">
                Configure category, buying model, and pricing defaults.
              </DialogDescription>
            </DialogHeader>
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-4 py-4"
            >
              <div className="space-y-2 col-span-full">
                <Label className="text-slate-300">Name</Label>
                <div className="relative">
                  <Tag className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Channel Name"
                    className="pl-9 bg-slate-800 shadow-inner border-slate-700 transition-all focus:ring-2 focus:ring-cyan-500/50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="text-slate-300">Category</Label>
                  <Select value={newCat} onValueChange={handleCategoryChange}>
                    <SelectTrigger className="bg-slate-800 shadow-inner border-slate-700 transition-all focus:ring-2 focus:ring-cyan-500/50">
                      <Folder className="w-4 h-4 text-slate-500 mr-2" />
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-900 border-slate-700 text-slate-200">
                      {Object.entries(CATEGORY_INFO).map(([key, info]) => (
                        <SelectItem key={key} value={key}>
                          {info.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="text-slate-300">Buying Model</Label>
                  <Select value={newModel} onValueChange={(v) => setNewModel(v as BuyingModel)}>
                    <SelectTrigger className="bg-slate-800 shadow-inner border-slate-700 transition-all focus:ring-2 focus:ring-cyan-500/50">
                      <BadgeDollarSign className="w-4 h-4 text-slate-500 mr-2" />
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-900 border-slate-700 text-slate-200">
                      {modelChoices.map((model) => (
                        <SelectItem key={model} value={model}>
                          {BUYING_MODEL_INFO[model]?.name || model}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-slate-300">{priceMeta.label}</Label>
                <div className="relative">
                  {priceMeta.prefix ? (
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">
                      {priceMeta.prefix}
                    </span>
                  ) : (
                    <Percent className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  )}
                  <Input
                    type="text"
                    inputMode="decimal"
                    value={newPriceRaw}
                    onChange={(e) => handlePriceChange(e.target.value)}
                    onBlur={handlePriceBlur}
                    aria-invalid={priceError ? true : undefined}
                    className={cn(
                      'bg-slate-800 shadow-inner border-slate-700 transition-all focus:ring-2 focus:ring-cyan-500/50',
                      'pr-16',
                      priceMeta.prefix ? 'pl-7' : 'pl-9'
                    )}
                  />
                  {priceMeta.suffix ? (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500">
                      {priceMeta.suffix}
                    </span>
                  ) : null}
                </div>
                {priceError ? (
                  <p role="alert" className="text-xs text-red-400">
                    {priceError}
                  </p>
                ) : null}
              </div>
            </motion.div>
            <DialogFooter>
              <Button
                onClick={handleCreateChannel}
                className="bg-cyan-600 hover:bg-cyan-500 text-white shadow-[0_0_15px_rgba(8,145,178,0.4)] transition-all font-semibold"
              >
                Create Channel
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
};
