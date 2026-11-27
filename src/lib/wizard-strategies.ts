import { Shield, Zap, TrendingUp, Target, Scale, Lock, DollarSign, Crosshair, Users, Globe, Smartphone, Mail, PieChart } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ChannelData } from '@/lib/media-plan/types';

export interface StrategyDef {
    id: string;
    name: string;
    description: string;
    icon?: LucideIcon;
    distribution: Record<string, number>;
}

// 1. REGULATED MARKETS (Generic / Safe)
export const REGULATED_STRATEGIES: StrategyDef[] = [
    {
        id: 'balanced',
        name: 'Balanced Growth',
        description: 'Equal weight across all channels for steady, diversified acquisition.',
        icon: Scale,
        distribution: { 'Paid Search': 20, 'Paid Social': 20, 'Display/Programmatic': 20, 'Affiliate': 20, 'SEO/Content': 20 }
    },
    {
        id: 'conservative',
        name: 'Conservative / Safe',
        description: 'Prioritizes fixed costs and retainer-based channels to protect baseline.',
        icon: Shield,
        distribution: { 'Paid Search': 10, 'Paid Social': 10, 'Display/Programmatic': 10, 'Affiliate': 10, 'SEO/Content': 60 } // Heavy on generic SEO/Content for safety? Or manual logic override
    },
    {
        id: 'aggressive',
        name: 'Aggressive Scale',
        description: 'Heavy investment in paid media for maximum volume.',
        icon: TrendingUp,
        distribution: { 'Paid Search': 40, 'Paid Social': 30, 'Display/Programmatic': 20, 'Affiliate': 5, 'SEO/Content': 5 }
    },
    {
        id: 'efficiency',
        name: 'Efficiency First',
        description: 'Focus on high-ROAS channels, minimizing experimental spend.',
        icon: Target,
        distribution: { 'Paid Search': 30, 'Affiliate': 50, 'Paid Social': 10, 'Display/Programmatic': 5, 'SEO/Content': 5 }
    }
];

// 2. UNREGULATED MARKETS (Vertical Specific)
export const UNREGULATED_STRATEGIES: Record<string, StrategyDef[]> = {
    'CASINO': [
        {
            id: 'casino_affiliate',
            name: 'Affiliate Dominance',
            description: 'The standard iGaming model. 60%+ budget to CPA partners.',
            icon: Users,
            distribution: { 'Affiliate': 60, 'Paid Search': 20, 'Display/Programmatic': 10, 'SEO/Content': 10 }
        },
        {
            id: 'casino_streamer',
            name: 'Streamer / Influencer',
            description: 'Heavy focus on Twitch/Kick streamers and social proof.',
            icon: Smartphone,
            distribution: { 'Paid Social': 50, 'Affiliate': 20, 'Display/Programmatic': 20, 'SEO/Content': 10 }
        },
        {
            id: 'casino_seo',
            name: 'SEO Long Game',
            description: 'Building own assets to reduce dependency on affiliates.',
            icon: Globe,
            distribution: { 'SEO/Content': 50, 'Affiliate': 20, 'Paid Search': 20, 'Display/Programmatic': 10 }
        }
    ],
    'CRYPTO': [
        {
            id: 'crypto_push',
            name: 'Push & Pop Traffic',
            description: 'High volume, low cost traffic for pre-sales and meme coins.',
            icon: Zap,
            distribution: { 'Display/Programmatic': 60, 'Paid Social': 20, 'Affiliate': 10, 'SEO/Content': 10 }
        },
        {
            id: 'crypto_community',
            name: 'Community & KOLs',
            description: 'Telegram, Twitter (X), and YouTube influencers.',
            icon: Users,
            distribution: { 'Paid Social': 60, 'SEO/Content': 20, 'Display/Programmatic': 20 }
        }
    ],
    'NUTRA': [
        {
            id: 'nutra_native',
            name: 'Native Ads Blitz',
            description: 'Taboola/Outbrain advertorials driving direct sales.',
            icon: Globe,
            distribution: { 'Display/Programmatic': 70, 'Paid Search': 20, 'Affiliate': 10 }
        },
        {
            id: 'nutra_social',
            name: 'Social Direct Response',
            description: 'FB/TikTok ads with aggressive hooks.',
            icon: Smartphone,
            distribution: { 'Paid Social': 80, 'Paid Search': 10, 'SEO/Content': 10 }
        }
    ],
    'ADULT': [
        {
            id: 'adult_tube',
            name: 'Tube Traffic',
            description: 'Banner and pre-roll buys on major networks.',
            icon: PieChart,
            distribution: { 'Display/Programmatic': 80, 'Affiliate': 20 }
        },
        {
            id: 'adult_cam',
            name: 'Cam Network Affiliates',
            description: 'Rev-share focus with major cam networks.',
            icon: Users,
            distribution: { 'Affiliate': 80, 'Display/Programmatic': 20 }
        }
    ]
};

// ========== APPLYING A STRATEGY ==========


const isFixedFee = (c: ChannelData) => c.buyingModel === 'FLAT_FEE' || c.buyingModel === 'RETAINER';

/**
 * The plan's channels after a strategy gave each channel a share (%) of the monthly budget:
 * - a variable channel takes it as its allocation;
 * - a fixed-fee channel (retainer, flat fee) spends its fee whatever its allocation says, so its
 *   fee becomes that share of the budget. Its estimated traffic moves with the fee (same cost per
 *   visit), otherwise a bigger retainer would buy nothing more.
 * Channels the strategy gives no share: variable ones go to 0%, fixed-fee ones keep their fee
 * (a contract is not cancelled by picking a strategy).
 */
export function applyChannelShares(
  channels: ChannelData[],
  shares: Record<string, number | undefined>,
  totalBudget: number
): ChannelData[] {
  return channels.map((c) => {
    const sharePct = shares[c.id];
    if (sharePct === undefined) return isFixedFee(c) ? c : { ...c, allocationPct: 0 };
    if (!isFixedFee(c)) return { ...c, allocationPct: sharePct };

    const oldFee = c.typeConfig.price;
    const fee = Math.round((sharePct / 100) * totalBudget);
    const traffic = c.typeConfig.baselineMetrics.trafficPerUnit;
    return {
      ...c,
      allocationPct: sharePct,
      typeConfig: {
        ...c.typeConfig,
        price: fee,
        baselineMetrics: {
          ...c.typeConfig.baselineMetrics,
          ...(typeof traffic === 'number' && oldFee > 0 ? { trafficPerUnit: (traffic * fee) / oldFee } : {}),
        },
      },
    };
  });
}

/**
 * A Budget Wizard strategy gives each category a share of the monthly budget, split evenly between
 * that category's channels; see applyChannelShares for what a share does to a channel.
 */
export function applyCategoryStrategy(
  channels: ChannelData[],
  distribution: Record<string, number>,
  totalBudget: number
): ChannelData[] {
  const perCategory = new Map<string, number>();
  channels.forEach((c) => perCategory.set(c.category, (perCategory.get(c.category) ?? 0) + 1));
  const shares: Record<string, number | undefined> = {};
  channels.forEach((c) => {
    const categoryShare = distribution[c.category];
    if (categoryShare !== undefined) shares[c.id] = categoryShare / (perCategory.get(c.category) ?? 1);
  });
  return applyChannelShares(channels, shares, totalBudget);
}
