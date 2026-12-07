// The tool is open to the public: visitors see the Landing page and can sign up for free.
// To close it again (the live site then shows only the splash page, pages/AccessGate),
// set ACCESS_GATE_ENABLED to true and deploy.
export const ACCESS_GATE_ENABLED = false;

export const CONSULTATION_SITE_NAME = 'igamingperform.com';
export const CONSULTATION_SITE_URL = 'https://igamingperform.com/';

// When the gate is on, only the real production build is gated. Local development, unit tests and the QA build used by
// the production-build E2E (vite build --mode qa) keep the tool reachable.
export function isAccessGated(mode: string = import.meta.env.MODE): boolean {
  return ACCESS_GATE_ENABLED && mode === 'production';
}
