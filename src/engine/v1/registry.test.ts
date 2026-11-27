import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as engineApi from '@/engine';
import { getEngine, placeholderEngine, responseCurveEngine, setEngine, subscribeEngine } from '@/engine';
import { inputFor } from './testing';

describe('engine selection', () => {
  beforeEach(() => {
    localStorage.clear();
    setEngine(placeholderEngine);
  });
  afterEach(() => {
    localStorage.clear();
    setEngine(placeholderEngine);
  });

  it('the placeholder is the engine the app runs', () => {
    expect(getEngine()).toBe(placeholderEngine);
    expect(responseCurveEngine.id).toBe('response-curve');
    expect(responseCurveEngine.version).toBe('1.0.0');
    expect(typeof responseCurveEngine.optimise).toBe('function');
    expect(placeholderEngine.optimise).toBeUndefined();
  });

  it('setEngine (code and tests only) switches engines and notifies subscribers', () => {
    let notified = 0;
    const unsubscribe = subscribeEngine(() => {
      notified += 1;
    });
    setEngine(responseCurveEngine);
    expect(getEngine()).toBe(responseCurveEngine);
    expect(notified).toBe(1);
    unsubscribe();
  });

  // The beta engine does not follow the rules decided for CPA deals, so no user action may select it.
  it('nothing in storage selects another engine: the startup switch and its key are gone', () => {
    localStorage.setItem('mediaplan-engine', 'response-curve');
    expect(getEngine()).toBe(placeholderEngine);
    for (const name of ['selectEngineFromStorage', 'setEngineById', 'ENGINE_STORAGE_KEY', 'engines']) {
      expect(name in engineApi, name).toBe(false);
    }
  });

  it('the placeholder leaves the new optional fields undefined', () => {
    const result = placeholderEngine.compute(inputFor({ industry: 'igaming', monthlyBudget: 60_000, markets: ['DE'] }));
    expect(result.ranges).toBeUndefined();
    expect('ranges' in result).toBe(false);
  });
});
