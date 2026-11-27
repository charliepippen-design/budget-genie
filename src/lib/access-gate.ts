// The tool is closed to the public: the live site shows only the splash page (pages/AccessGate).
// It is offered to people who ask for a consultation on the site below.
// To reopen the tool, set ACCESS_GATE_ENABLED to false and deploy.
export const ACCESS_GATE_ENABLED = true;

export const CONSULTATION_SITE_NAME = 'igamingperform.com';
export const CONSULTATION_SITE_URL = 'https://igamingperform.com/';

// Only the real production build is gated. Local development, unit tests and the QA build used by
// the production-build E2E (vite build --mode qa) keep the tool reachable.
export function isAccessGated(mode: string = import.meta.env.MODE): boolean {
  return ACCESS_GATE_ENABLED && mode === 'production';
}
