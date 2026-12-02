export type AnalyticsEvent =
  'install_copy' | 'demo_copy' | 'prompt_copy' | 'console_open' | 'github_click';

/**
 * Optional, opt-in funnel events. Nothing is sent unless a deployment sets
 * VITE_ANALYTICS_URL; the npm package itself never phones home.
 */
export function track(event: AnalyticsEvent): void {
  // The authenticated live console never phones home, even when the public
  // site build has an analytics endpoint configured.
  if (import.meta.env.VITE_DEMO_MODE === 'false') return;
  const endpoint = import.meta.env.VITE_ANALYTICS_URL;
  if (!endpoint) return;
  void fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event, page: `${location.pathname}${location.hash}` }),
  }).catch(() => undefined);
}
