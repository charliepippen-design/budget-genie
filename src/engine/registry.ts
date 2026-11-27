import type { PlanEngine } from './contract';
import { placeholderEngine } from './placeholder-engine';

// The one place that decides which engine computes the plan. The app always runs the placeholder
// engine: nothing a user can do (no setting, no localStorage key) selects another one.
// `setEngine()` stays for code and tests; plugging in a real engine is one call at startup.

let activeEngine: PlanEngine = placeholderEngine;
const listeners = new Set<() => void>();

export function getEngine(): PlanEngine {
  return activeEngine;
}

/** Swaps the engine for the whole app. Screens recompute on the next render. */
export function setEngine(engine: PlanEngine): void {
  activeEngine = engine;
  listeners.forEach((listener) => listener());
}

/** For useSyncExternalStore: notifies subscribers when the engine is swapped. */
export function subscribeEngine(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
