import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';

import AccessGate from './AccessGate';
import { ACCESS_GATE_ENABLED, CONSULTATION_SITE_URL, isAccessGated } from '@/lib/access-gate';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('access gate', () => {
  it('is off: the tool is open to the public in every build, production included', () => {
    expect(ACCESS_GATE_ENABLED).toBe(false);
    for (const mode of ['production', 'development', 'test', 'qa']) {
      expect(isAccessGated(mode)).toBe(false);
    }
  });

  // The splash stays in the repo so the tool can be closed again with one flag.
  it('shows the splash with one link, to the consultation site, and no way into the tool', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => {
      root.render(<AccessGate />);
    });

    expect(container.querySelector('h1')?.textContent).toBe('Available on request');
    const links = container.querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe(CONSULTATION_SITE_URL);
    expect(container.querySelectorAll('button')).toHaveLength(0);

    await act(async () => {
      root.unmount();
    });
  });
});
