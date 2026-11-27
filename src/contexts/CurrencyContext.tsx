/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useEffect } from 'react';

export type CurrencyCode = 'EUR' | 'USD' | 'GBP' | 'CHF' | 'CAD' | 'AUD' | 'JPY' | 'CNY';

export interface CurrencyInfo {
  code: CurrencyCode;
  symbol: string;
  name: string;
  locale: string;
  symbolPosition: 'before' | 'after';
  flag: string;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyInfo> = {
  EUR: { code: 'EUR', symbol: '€', name: 'Euro', locale: 'de-DE', symbolPosition: 'after', flag: '🇪🇺' },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar', locale: 'en-US', symbolPosition: 'before', flag: '🇺🇸' },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound', locale: 'en-GB', symbolPosition: 'before', flag: '🇬🇧' },
  CHF: { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc', locale: 'de-CH', symbolPosition: 'after', flag: '🇨🇭' },
  CAD: { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', locale: 'en-CA', symbolPosition: 'before', flag: '🇨🇦' },
  AUD: { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', locale: 'en-AU', symbolPosition: 'before', flag: '🇦🇺' },
  JPY: { code: 'JPY', symbol: '¥', name: 'Japanese Yen', locale: 'ja-JP', symbolPosition: 'before', flag: '🇯🇵' },
  CNY: { code: 'CNY', symbol: '¥', name: 'Chinese Yuan', locale: 'zh-CN', symbolPosition: 'before', flag: '🇨🇳' },
};

/** Sign first, then symbol, then magnitude: "-€12.3K", never "€-12.3K". */
export function formatMoney(value: number, code: CurrencyCode, compact = false): string {
  const info = CURRENCIES[code];
  // Safety check just in case
  if (!info) return `${value}`;

  if (compact && Math.abs(value) >= 1000) {
    const abs = Math.abs(value);
    const formatted = abs >= 1000000 ? `${(abs / 1000000).toFixed(1)}M` : `${(abs / 1000).toFixed(1)}K`;
    return `${value < 0 ? '-' : ''}${info.symbol}${formatted}`;
  }

  // One number style across the app (en-US grouping), whatever the currency,
  // so "€40,000" never sits next to "40.000 €" on the same screen.
  const formatter = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
    style: 'currency',
    currency: code,
  });

  return formatter.format(value);
}

/** The currency every stored amount is in. Other currencies are shown through a conversion rate. */
export const BASE_CURRENCY: CurrencyCode = 'EUR';
/** The currencies the selector offers. */
export const SELECTABLE_CURRENCIES: CurrencyCode[] = ['EUR', 'USD'];
/** Default conversion rate: how many USD one EUR buys. The user can change it next to the selector. */
export const DEFAULT_EUR_TO_USD = 1.08;

const CURRENCY_KEY = 'app_currency';
const RATE_KEY = 'app_currency_rate_eur_usd';

/** A usable conversion rate: a positive, finite number; anything else is the default. */
export function cleanConversionRate(value: unknown): number {
  const rate = typeof value === 'string' ? parseFloat(value) : value;
  return typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_EUR_TO_USD;
}

/** Units of `code` per unit of the base currency: 1 for the base, the EUR->USD rate for USD. */
export function displayRate(code: CurrencyCode, eurToUsd: number): number {
  return code === 'USD' ? cleanConversionRate(eurToUsd) : 1;
}

/** The saved selection, for code outside React (exports, share links). Unknown currencies fall back to the base. */
export function readStoredCurrency(): { code: CurrencyCode; eurToUsd: number; rate: number } {
  let code: CurrencyCode = BASE_CURRENCY;
  let eurToUsd = DEFAULT_EUR_TO_USD;
  try {
    const saved = localStorage.getItem(CURRENCY_KEY) as CurrencyCode | null;
    if (saved && SELECTABLE_CURRENCIES.includes(saved)) code = saved;
    eurToUsd = cleanConversionRate(localStorage.getItem(RATE_KEY));
  } catch {
    // Storage can be blocked: keep the defaults.
  }
  return { code, eurToUsd, rate: displayRate(code, eurToUsd) };
}

interface CurrencyContextType {
  code: CurrencyCode;
  symbol: string;
  info: CurrencyInfo;
  /** Formats an amount stored in the base currency, converted to the selected currency. */
  format: (value: number, compact?: boolean) => string;
  setCode: (code: CurrencyCode) => void;
  /** EUR -> USD rate set by the user (default 1.08). */
  eurToUsd: number;
  setEurToUsd: (rate: number) => void;
  /** Selected-currency units per base-currency unit (1 while the base currency is selected). */
  rate: number;
  /** Base-currency amount -> the number to show (or prefill an input with) in the selected currency. */
  toDisplay: (value: number) => number;
  /** Amount typed in the selected currency -> the base-currency amount to store. */
  fromDisplay: (value: number) => number;
  /** `toDisplay` rounded to cents, for prefilling inputs; the stored value itself while the base currency is selected. */
  toInput: (value: number) => number;
}

const CurrencyContext = createContext<CurrencyContextType | undefined>(undefined);

export const CurrencyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [code, setCodeState] = useState<CurrencyCode>(BASE_CURRENCY);
  const [eurToUsd, setEurToUsdState] = useState<number>(DEFAULT_EUR_TO_USD);

  // Load from local storage on mount
  useEffect(() => {
    const saved = readStoredCurrency();
    setCodeState(saved.code);
    setEurToUsdState(saved.eurToUsd);
  }, []);

  const setCode = (c: CurrencyCode) => {
    const next = SELECTABLE_CURRENCIES.includes(c) ? c : BASE_CURRENCY;
    setCodeState(next);
    localStorage.setItem(CURRENCY_KEY, next);
  };

  const setEurToUsd = (value: number) => {
    const next = cleanConversionRate(value);
    setEurToUsdState(next);
    localStorage.setItem(RATE_KEY, String(next));
  };

  const rate = displayRate(code, eurToUsd);
  const toDisplay = (value: number) => value * rate;
  const fromDisplay = (value: number) => value / rate;
  const toInput = (value: number) => (rate === 1 ? value : Math.round(value * rate * 100) / 100);
  const format = (value: number, compact = false) => formatMoney(value * rate, code, compact);

  const info = CURRENCIES[code] || CURRENCIES['EUR'];
  const symbol = info.symbol;

  return (
    <CurrencyContext.Provider
      value={{ code, symbol, info, format, setCode, eurToUsd, setEurToUsd, rate, toDisplay, fromDisplay, toInput }}
    >
      {children}
    </CurrencyContext.Provider>
  );
};

export const useCurrency = () => {
  const context = useContext(CurrencyContext);
  if (!context) throw new Error('useCurrency must be used within a CurrencyProvider');
  return context;
};

