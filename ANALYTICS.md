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

The following opt-in events are tracked via `track()` in `web/src/analytics.ts`:

| Event | Trigger |
|-------|---------|
| `install_copy` | Copy install command |
| `demo_copy` | Copy demo command |
| `prompt_copy` | Copy agent setup prompt |
| `console_open` | Open demo console |
| `github_click` | Click GitHub link |

Events are only sent when `VITE_ANALYTICS_URL` is set in the deployment environment. Nothing is sent by default.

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