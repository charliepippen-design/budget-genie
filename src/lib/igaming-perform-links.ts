// Links from this app to iGaming Perform, the consultancy behind it. Every link carries the same
// utm_source and utm_medium, and a utm_campaign that names where in the app the link sits.

export const IGAMING_PERFORM_NAME = 'iGaming Perform';
export const IGAMING_PERFORM_ORIGIN = 'https://igamingperform.com';

/** `path` starts with "/"; `placement` becomes utm_campaign (for example "landing_header"). */
export function igamingPerformUrl(path: string, placement: string): string {
  const url = new URL(path, IGAMING_PERFORM_ORIGIN);
  url.searchParams.set('utm_source', 'mediaplannerpro');
  url.searchParams.set('utm_medium', 'app');
  url.searchParams.set('utm_campaign', placement);
  return url.toString();
}
