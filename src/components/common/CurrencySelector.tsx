import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useEffect, useState } from 'react';
import { useCurrency, CurrencyCode, CURRENCIES, SELECTABLE_CURRENCIES } from '@/contexts/CurrencyContext';
import { useTheme } from '@/hooks/use-theme';
import { cn } from '@/lib/utils';

interface CurrencySelectorProps {
  compact?: boolean;
}

export function CurrencySelector({ compact = false }: CurrencySelectorProps) {
  const { code, setCode, info: currentInfo, eurToUsd, setEurToUsd } = useCurrency();
  const [rateDraft, setRateDraft] = useState(String(eurToUsd));
  useEffect(() => {
    setRateDraft(String(eurToUsd));
  }, [eurToUsd]);
  const commitRate = () => {
    const next = parseFloat(rateDraft);
    if (Number.isFinite(next) && next > 0) setEurToUsd(next);
    else setRateDraft(String(eurToUsd));
  };
  const { theme } = useTheme();
  const isDark = theme === 'dark' || theme === 'contrast';

  return (
    <div className="flex items-center gap-2">
    <Select value={code} onValueChange={(v) => setCode(v as CurrencyCode)}>
      <SelectTrigger
        className={cn(
          'h-9 rounded-full border px-3 text-sm font-medium transition-colors',
          compact ? 'w-[112px]' : 'w-[152px]',
          isDark
            ? 'border-slate-700 bg-slate-900/60 text-slate-100 focus:ring-slate-600'
            : 'border-slate-300 bg-white text-slate-900 focus:ring-slate-400'
        )}
      >
        <SelectValue>
          <div className="flex items-center gap-1.5">
            <span>{currentInfo.flag}</span>
            <span className="font-medium">{currentInfo.code}</span>
          </div>
        </SelectValue>
      </SelectTrigger>
      <SelectContent
        className={cn(
          'border-2',
          isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-300 bg-white'
        )}
      >
        {SELECTABLE_CURRENCIES.map((c) => CURRENCIES[c]).map((currency) => (
          <SelectItem
            key={currency.code}
            value={currency.code}
            className={cn(
              'cursor-pointer font-medium',
              isDark ? 'focus:bg-slate-800' : 'focus:bg-slate-100'
            )}
          >
            <div className="flex items-center gap-2">
              <span>{currency.flag}</span>
              <span className="font-medium">{currency.code}</span>
              {!compact && (
                <span className={cn('text-xs', isDark ? 'text-slate-400' : 'text-slate-600')}>
                  - {currency.name}
                </span>
              )}
            </div>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
      <label
        className={cn('flex items-center gap-1 text-xs', isDark ? 'text-slate-400' : 'text-slate-600')}
        title="Conversion rate: how many USD one EUR is worth. Amounts are stored in EUR and shown in USD at this rate when USD is selected. Ratios such as ROAS, LTV:CAC and payback do not change."
      >
        <span className="whitespace-nowrap">Conversion rate{compact ? '' : ' (1 EUR in USD)'}</span>
        <input
          type="number"
          min={0.01}
          step={0.01}
          aria-label="Conversion rate, EUR to USD"
          data-testid="currency-conversion-rate"
          value={rateDraft}
          onChange={(e) => setRateDraft(e.target.value)}
          onBlur={commitRate}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          className={cn(
            'h-9 w-16 rounded-md border px-2 font-mono text-xs',
            isDark ? 'border-slate-700 bg-slate-900/60 text-slate-100' : 'border-slate-300 bg-white text-slate-900'
          )}
        />
      </label>
    </div>
  );
}
