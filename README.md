<div align="center">
  <img src="web/public/brand/avatar.png" alt="" width="72" height="72">
  <h1>Permiscope</h1>
  <p><strong>Decide what your AI agent can do.</strong></p>
  <p>
    <a href="https://shubhusion.github.io/Permiscope/#/console/scenario"><strong>Try the demo</strong></a> ·
    <a href="https://shubhusion.github.io/Permiscope/docs/">Read the docs</a> ·
    <a href="#choose-your-integration">Choose an integration</a> ·
    <a href="#contributing">Contribute</a>
  </p>
  <p>
    <a href="https://www.npmjs.com/package/permiscope"><img src="https://img.shields.io/npm/v/permiscope?color=254fd0" alt="npm version"></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-254fd0" alt="MIT license"></a>
  </p>
</div>

Permiscope gives you a policy checkpoint for AI agent actions. It can allow routine
work, pause sensitive requests for human approval, and block actions outside policy.
The gateway records decisions and execution results in a hash-linked audit log, with
optional HMAC signatures.

| Example request | Policy decision |
| --- | --- |
| Run the test suite | **Allow** |
| Export a report | **Require approval** |
| Write outside the permitted directory | **Block** |

## Try it in 60 seconds

```bash
npx permiscope@latest --demo
```

The demo shows an allowed command and a policy block. It requires Node.js 24+ and npm 10+.
To try human approval and verify the resulting audit records, use the
[approval-to-evidence starter](./docs/approval-starter.md).

After a coding agent has run under a hook, summarise what it was allowed, blocked and asked
about — and verify the chain behind it — with one command:
Until 2.2.3 is published, run this from a checkout after `npm ci` and `npm run build`.

```bash
node dist/cli/index.js report --since 7d --out report.html
# 184 actions · 3 blocked · 2 approval requests · chain verified ✓
```

The HTML is self-contained and redacted by default (`run_command (git)`, never the logged
command text), so it can be attached to a PR or incident review. See
[Hook decision records](./docs/hook-decisions.md#report-a-shareable-summary).

## Choose your integration

| Your setup | Start here |
| --- | --- |
| Claude Code, Cursor, Codex, or OpenCode | [Hooks and plugins](./docs/hooks.md) · [Host coverage matrix](./docs/hook-coverage.md) |
| Node.js or TypeScript agent | [TypeScript adapter](./docs/getting-started.md) · [Structured outcomes](./docs/integrations.md#read-structured-typescript-execution-outcomes) |
| Python, HTTP, or MCP | [Integration guide](./docs/integrations.md) |

## Trust boundary

Permiscope governs actions routed through its gateway or supported integrations.
Use OS-level isolation when you need a sandbox. See the
[trust boundary ADR](./docs/adr/0001-cooperative-governance-boundary.md) and
[known limitations](./docs/limitations.md).

### Security configuration

See [hosting and credentials](./docs/hosting.md) for deployment and
[security configuration](./docs/security-model.md) for signing and authentication.

## Contributing

New to open source? Start with a [good first issue](https://github.com/shubhusion/Permiscope/labels/good%20first%20issue)
or follow the [contribution guide](./CONTRIBUTING.md). Report vulnerabilities privately
through [GitHub Security](https://github.com/shubhusion/Permiscope/security/advisories/new).

[Changelog](./CHANGELOG.md) · [Roadmap](./ROADMAP.md) · [API reference](https://shubhusion.github.io/Permiscope/api/) · [Audit verification](./docs/audit-logging.md#integrity-verification) · [MIT License](./LICENSE)
