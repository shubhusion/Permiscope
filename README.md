<div align="center">
  <img src="web/public/brand/avatar.png" alt="" width="72" height="72">
  <h1>Permiscope</h1>
  <p><strong>Set limits on AI agent actions. See what was allowed, blocked, or sent for review.</strong></p>
  <p>
    <a href="https://shubhusion.github.io/Permiscope/#sample-approval"><strong>Try the demo</strong></a> ·
    <a href="https://shubhusion.github.io/Permiscope/demo/">Watch the 36-second demo</a> ·
    <a href="https://shubhusion.github.io/Permiscope/demo/receipt.html">View an activity receipt</a> ·
    <a href="https://shubhusion.github.io/Permiscope/docs/">Read the docs</a> ·
    <a href="#choose-your-integration">Choose an integration</a> ·
    <a href="#contributing">Contribute</a>
  </p>
  <p>
    <a href="https://www.npmjs.com/package/permiscope"><img src="https://img.shields.io/npm/v/permiscope?color=254fd0" alt="npm version"></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-254fd0" alt="MIT license"></a>
  </p>
</div>

**Permiscope** is an open-source policy engine for AI agents. Let a coding agent run tests,
ask a reviewer before exporting a report, or block a write outside your workspace.

Use **hooks** to record policy decisions in supported coding tools. Use the **execution gateway**
when you also need evidence of what ran and how it ended. Both support hash-linked logs
and optional HMAC signatures. Permiscope covers actions routed through it and does not
isolate the agent from your operating system.

[![Watch a simulated approval and a Claude Code activity receipt](https://shubhusion.github.io/Permiscope/demo/preview.jpg)](https://shubhusion.github.io/Permiscope/demo/)

## Try it in 60 seconds

```bash
npx permiscope@latest --demo
```

The demo shows an allowed command and a policy block. It requires Node.js 24+ and npm 10+.
To try human approval and verify the resulting audit records, use the
[approval-to-evidence starter](./docs/approval-starter.md).

## Review an agent session

In a [Claude Code smoke test](./docs/hook-coverage.md#claude-code-session), the hook
allowed a Git status check, blocked an unlisted command and requested review of
a file read. The noninteractive host denied the read.
[Inspect the redacted receipt](https://shubhusion.github.io/Permiscope/demo/receipt.html).

With Permiscope 2.2.3 installed locally, run this in the project where the hooks recorded activity.
Check the installed version with `npm ls permiscope`. For a pre-release build, use
`npm ci`, `npm run build` and `node dist/cli/index.js report` in the checkout.

```bash
npx --no-install permiscope report --since 7d --out report.html
```

The self-contained HTML export summarizes commands by default. Review the remaining
paths and metadata before sharing. [How verification works](./docs/hook-decisions.md#report-a-shareable-summary).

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
