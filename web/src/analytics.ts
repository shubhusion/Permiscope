export type AnalyticsEvent =
  | 'install_copy'
  | 'demo_copy'
  | 'prompt_copy'
  | 'console_open'
  | 'github_click'
  | 'page_view'
  | 'scroll_25'
  | 'scroll_50'
  | 'scroll_75'
  | 'scroll_100'
  | 'time_30s'
  | 'time_60s'
  | 'time_180s'
  | 'click_cta';

/**
 * Umami Cloud payload shape for the /api/send endpoint.
 * See: https://docs.umami.is/docs/api/sending-stats
 */
interface UmamiPayload {
  payload: {
    hostname: string;
    language?: string;
    referrer?: string;
    screen?: string;
    title?: string;
    url: string;
    website: string;
    name: string;
    data?: Record<string, unknown>;
  };
  type: 'event';
}

/**
 * Tracked engagement milestones keyed by event name.
 * Stored in sessionStorage so each milestone fires once per session.
 */
const sessionKey = (event: AnalyticsEvent) => `permiscope:analytics:${event}`;

/**
 * Optional, opt-in funnel events. Nothing is sent unless a deployment sets
 * VITE_ANALYTICS_URL; the npm package itself never phones home.
 *
 * When VITE_ANALYTICS_URL is set, events are sent to Umami Cloud (or your
 * own endpoint) in the format expected by Umami Cloud's /api/send API.
 *
 * Example .env configuration:
 *   VITE_ANALYTICS_URL=https://gateway.umami.is/api/send
 *   VITE_UMAMI_WEBSITE_ID=your-website-id-from-umami-dashboard
 *
 * Call initAnalytics() once on page load to start tracking page views,
 * scroll depth, and time-on-page milestones automatically.
 */
export function track(event: AnalyticsEvent): void {
  // The authenticated live console never phones home, even when the public
  // site build has an analytics endpoint configured.
  if (import.meta.env.VITE_DEMO_MODE === 'false') return;
  const endpoint = import.meta.env.VITE_ANALYTICS_URL;
  if (!endpoint) return;

  // Get browser env values for the Umami payload
  const hostname = location.hostname;
  const language = navigator.language;
  const referrer = document.referrer;
  const screen = `${window.screen.width}x${window.screen.height}`;
  const title = document.title;
  const url = `${location.pathname}${location.hash}`;

  // Map Permiscope events to Umami event names
  const eventNames: Record<AnalyticsEvent, string> = {
    install_copy: 'install_command_copied',
    demo_copy: 'demo_command_copied',
    prompt_copy: 'prompt_copied',
    console_open: 'console_opened',
    github_click: 'github_link_clicked',
    page_view: 'page_view',
    scroll_25: 'scroll_depth_25',
    scroll_50: 'scroll_depth_50',
    scroll_75: 'scroll_depth_75',
    scroll_100: 'scroll_depth_100',
    time_30s: 'time_on_page_30s',
    time_60s: 'time_on_page_60s',
    time_180s: 'time_on_page_180s',
    click_cta: 'cta_clicked',
  };

  const umamiPayload: UmamiPayload = {
    payload: {
      hostname,
      language,
      referrer,
      screen,
      title,
      url,
      website: import.meta.env.VITE_UMAMI_WEBSITE_ID || '',
      name: eventNames[event],
      data: { event },
    },
    type: 'event',
  };

  void fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'Permiscope/1.0',
    },
    body: JSON.stringify(umamiPayload),
  }).catch(() => undefined);
}

/**
 * Fire a one-per-session milestone event.
 * Useful for scroll depth and time-on-page milestones that should only
 * fire once per visitor session.
 */
export function trackOnce(event: AnalyticsEvent): void {
  if (typeof sessionStorage === 'undefined') {
    track(event);
    return;
  }
  if (sessionStorage.getItem(sessionKey(event)) !== null) return;
  sessionStorage.setItem(sessionKey(event), '1');
  track(event);
}

/**
 * Initialize automatic engagement tracking on page load.
 * Call this once from your app root (e.g. main.tsx or App.tsx).
 * It tracks page_view immediately, then scroll depth and time-on-page
 * milestones as the visitor interacts.
 */
export function initAnalytics(): void {
  if (import.meta.env.VITE_DEMO_MODE === 'false') return;
  const endpoint = import.meta.env.VITE_ANALYTICS_URL;
  if (!endpoint) return;

  // Page view on load
  track('page_view');

  // Scroll depth milestones (fire once per session)
  const onScroll = () => {
    const scrollTop =
      window.scrollY || document.documentElement.scrollTop || 0;
    const scrollHeight =
      document.documentElement.scrollHeight -
      document.documentElement.clientHeight;
    if (scrollHeight <= 0) return;
    const pct = Math.round((scrollTop / scrollHeight) * 100);
    if (pct >= 100) trackOnce('scroll_100');
    else if (pct >= 75) trackOnce('scroll_75');
    else if (pct >= 50) trackOnce('scroll_50');
    else if (pct >= 25) trackOnce('scroll_25');
  };

  let rafId: number | null = null;
  const throttledScroll = () => {
    if (rafId !== null) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      onScroll();
    });
  };
  window.addEventListener('scroll', throttledScroll, { passive: true });

  // Time-on-page milestones (fire once per session)
  const startTime = Date.now();
  const checkTime = () => {
    const elapsed = Date.now() - startTime;
    if (elapsed >= 180 * 1000) trackOnce('time_180s');
    else if (elapsed >= 60 * 1000) trackOnce('time_60s');
    else if (elapsed >= 30 * 1000) trackOnce('time_30s');
    else setTimeout(checkTime, 5000);
  };
  setTimeout(checkTime, 5000);

  // Track anchor link clicks as CTA clicks
  document.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const link = target.closest('a[href]');
    if (!link) return;
    const href = link.getAttribute('href') || '';
    // Only count external CTA links (not internal navigation)
    if (href.startsWith('http') || href.startsWith('mailto:')) {
      track('click_cta');
    }
  });
}
