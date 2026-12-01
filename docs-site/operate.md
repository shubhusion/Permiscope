# Operate

## Security Configuration

| Variable | Importance | Description |
|----------|-----------|-------------|
| `PERMISCOPE_AUDIT_SECRET` | Critical | HMAC-SHA256 signing secret |
| `PERMISCOPE_DASHBOARD_TOKEN` | High | Bearer token for dashboard API |
| `PERMISCOPE_SIDECAR_TOKEN` | High | Bearer token for sidecar |
| `PERMISCOPE_STRICT_LOGGING` | Medium | Block actions when audit log cannot be written |

## Dashboard

The governance console provides approvals, audit stream, chain verification, and eval scoreboard.

```bash
npm run dev:dashboard   # http://localhost:3000
npm run dev:web         # http://localhost:5173
```

## Limitations

Permiscope is cooperative governance, **not a sandbox**:

- Cannot stop direct `fs` calls or processes spawned outside the gateway
- Does not detect prompt injection
- Not an OAuth provider
- Single-machine by default; multi-host audit is a roadmap item

## Troubleshooting

- `permiscope doctor` — checks Node, policy, signing, host wiring
- `permiscope doctor --report` — redacted diagnostics bundle for bug reports
- `permiscope verify` — verifies audit chain integrity
