// Build-time UI flags. Defaults are OFF; set the env var to the string "true" to enable.

/** NOWPayments crypto checkout. The code stays in place but is hidden from the UI unless enabled. */
export const SHOW_CRYPTO_CHECKOUT = import.meta.env.VITE_ENABLE_CRYPTO_CHECKOUT === 'true';

/**
 * The planner is a free public showpiece: every signed-in user gets the whole planner (exports,
 * all markets, What-if) and nothing in the interface sells a paid plan. The billing code, the
 * /pricing route and the Stripe API files stay in the repo, unlinked. Set to true to show the
 * pricing links, upgrade prompts and checkout buttons again.
 */
export const SHOW_BILLING_UI = false;
