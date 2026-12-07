import { useEffect } from 'react';
import { useAuth } from '@clerk/clerk-react';
import { usePaymentStatus } from '@/hooks/use-payment-status';
import { useMediaPlanStore } from '@/hooks/use-media-plan-store';
import { SHOW_BILLING_UI } from '@/lib/feature-flags';

export function SubscriptionAccessSync() {
  const { isLoaded, isSignedIn } = useAuth();
  const { hasActivePayment, isSuperUser, effectiveTier } = usePaymentStatus();
  const subscriptionTier = useMediaPlanStore((state) => state.subscriptionTier);
  const setSubscriptionTier = useMediaPlanStore((state) => state.setSubscriptionTier);
  const userStatus = useMediaPlanStore((state) => state.userStatus);
  const setUserStatus = useMediaPlanStore((state) => state.setUserStatus);

  // 'demo' is what locks exports, premium markets and What-if figures. While the planner is free
  // (SHOW_BILLING_UI off) every signed-in user is 'active'; otherwise only paid and superuser accounts.
  useEffect(() => {
    if (!isLoaded) return;
    const unlocked = isSignedIn && (hasActivePayment || !SHOW_BILLING_UI);
    const next = unlocked ? 'active' : 'demo';
    if (userStatus !== next) setUserStatus(next);
  }, [hasActivePayment, isLoaded, isSignedIn, setUserStatus, userStatus]);

  useEffect(() => {
    if (!isLoaded) {
      return;
    }

    if (!isSignedIn) {
      if (subscriptionTier !== 'free') {
        setSubscriptionTier('free');
      }
      return;
    }

    if (isSuperUser) {
      if (subscriptionTier !== 'enterprise') {
        setSubscriptionTier('enterprise');
      }
      return;
    }

    if (hasActivePayment) {
      if (subscriptionTier !== effectiveTier) {
        setSubscriptionTier(effectiveTier);
      }
      return;
    }

    if (subscriptionTier !== 'free') {
      setSubscriptionTier('free');
    }
  }, [
    effectiveTier,
    hasActivePayment,
    isLoaded,
    isSignedIn,
    isSuperUser,
    setSubscriptionTier,
    subscriptionTier,
  ]);

  return null;
}
