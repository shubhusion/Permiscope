export type AnalyticsEvent =
  'install_copy' | 'demo_copy' | 'prompt_copy' | 'console_open' | 'github_click';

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
 * Optional, opt-in funnel events. Nothing is sent unless a deployment sets
 * VITE_ANALYTICS_URL; the npm package itself never phones home.
 * 
 * When VITE_ANALYTICS_URL is set, events are sent to Umami Cloud (or your
 * own endpoint) in the format expected by Umami Cloud's /api/send API.
 * 
 * Example .env configuration:
 *   VITE_ANALYTICS_URL=https://gateway.umami.is/api/send
 *   VITE_UMAMI_WEBSITE_ID=your-website-id-from-umami-dashboard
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
