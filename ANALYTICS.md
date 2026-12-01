# Analytics (Umami Cloud)

Permiscope uses [Umami Cloud](https://umami.is/) for privacy-friendly analytics. No self-hosting required.

## Setup

1. Create a [Umami Cloud](https://umami.cloud/) account
2. Add a website for `shubhusion.github.io/Permiscope`
3. Copy the `Website ID` from the Umami dashboard
4. Replace `YOUR_UMAMI_WEBSITE_ID` in `web/index.html`:
   ```html
   <script defer data-website-id="YOUR_WEBSITE_ID" src="https://analytics.umami.is/script.js"></script>
   ```

## Events Tracked

The landing page tracks these opt-in events via `track()` in `web/src/analytics.ts`:

| Event | Trigger |
|-------|---------|
| `install_copy` | Copy install command |
| `demo_copy` | Copy demo command |
| `prompt_copy` | Copy agent setup prompt |
| `console_open` | Open demo console |
| `github_click` | Click GitHub link |

Events are only sent when `VITE_ANALYTICS_URL` is set in the deployment environment. Nothing is sent by default.