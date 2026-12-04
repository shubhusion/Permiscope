# Analytics (Umami Cloud)

Permiscope uses [Umami Cloud](https://umami.is/) for privacy-friendly analytics. No self-hosting required.

## Setup

1. Create a [Umami Cloud](https://umami.cloud/) account
2. Add a website for your Permiscope instance (e.g., `shubhusion.github.io/Permiscope` or your custom domain)
3. Copy the `Website ID` from the Umami dashboard
4. Set the following environment variables:

```bash
# Required: Umami Cloud API endpoint (defaults to gateway.umami.is if not set)
VITE_ANALYTICS_URL=https://gateway.umami.is/api/send

# Optional: Your Umami Cloud website ID
VITE_UMAMI_WEBSITE_ID=your-website-id-from-umami-dashboard
```

## Events Tracked

The following opt-in events are tracked via `track()` and `initAnalytics()` in `web/src/analytics.ts`:

### User Action Events

| Event | Trigger |
|-------|---------|
| `install_copy` | Copy install command |
| `demo_copy` | Copy demo command |
| `prompt_copy` | Copy agent setup prompt |
| `console_open` | Open demo console |
| `github_click` | Click GitHub link |
| `click_cta` | Click an external CTA link |

### Engagement Events (auto-tracked via `initAnalytics()`)

| Event | Trigger |
|-------|---------|
| `page_view` | Page loads |
| `scroll_25` | Visitor scrolls 25% down the page |
| `scroll_50` | Visitor scrolls 50% down the page |
| `scroll_75` | Visitor scrolls 75% down the page |
| `scroll_100` | Visitor scrolls to the bottom of the page |
| `time_30s` | Visitor stays on page 30 seconds |
| `time_60s` | Visitor stays on page 60 seconds |
| `time_180s` | Visitor stays on page 180 seconds |

Engagement events fire once per session (stored in `sessionStorage`) to avoid duplicate counts.

Events are only sent when `VITE_ANALYTICS_URL` is set in the deployment environment. Nothing is sent by default.

## Usage

### Manual event tracking

```tsx
import { track } from 'web/src/analytics';

track('install_copy');
track('click_cta');
```

### Automatic engagement tracking

Call `initAnalytics()` once on page load to track page views, scroll depth, and time-on-page:

```tsx
import { initAnalytics } from 'web/src/analytics';

initAnalytics();
```

## Payload Format

Events are sent to Umami Cloud's `/api/send` endpoint with the following payload structure:

```json
{
  "payload": {
    "hostname": "example.com",
    "language": "en-US",
    "referrer": "",
    "screen": "1920x1080",
    "title": "Dashboard",
    "url": "/",
    "website": "your-website-id",
    "name": "install_command_copied",
    "data": {
      "event": "install_copy"
    }
  },
  "type": "event"
}
```

A valid `User-Agent` header is required for Umami Cloud to accept the request.

## Development Setup

For local development, you can set the environment variables in a `.env` file at the root of the `web` directory:

```
VITE_ANALYTICS_URL=https://gateway.umami.is/api/send
VITE_UMAMI_WEBSITE_ID=
```

Note: The `VITE_DEMO_MODE` environment variable controls whether events are sent. When set to `'false'`, no events are dispatched.