# Self-hosted Analytics (Umami)

Permiscope uses [Umami](https://umami.is/) for privacy-friendly, self-hosted analytics. No data is sent to third parties.

## Deploy Umami

```bash
cd deploy/umami
docker compose up -d
```

Umami will be available at `http://localhost:3000`. Default credentials: `admin` / `umami`.

## Configure tracking

Add your Umami website ID to `web/index.html`:

```html
<script defer data-domain="YOUR_DOMAIN" src="https://YOUR_UMAMI_DOMAIN/umami.js"></script>
```

Replace `YOUR_DOMAIN` with your site's domain and `https://YOUR_UMAMI_DOMAIN` with your Umami instance URL.

## Events tracked

The landing page tracks these opt-in events via `track()` in `web/src/analytics.ts`:

| Event | Trigger |
|-------|---------|
| `install_copy` | Copy install command |
| `demo_copy` | Copy demo command |
| `prompt_copy` | Copy agent setup prompt |
| `console_open` | Open demo console |
| `github_click` | Click GitHub link |

Events are only sent when `VITE_ANALYTICS_URL` is set in the deployment environment. Nothing is sent by default.