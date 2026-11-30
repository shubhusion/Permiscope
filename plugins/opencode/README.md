# permiscope-opencode-plugin

OpenCode V2 plugin that applies [Permiscope](https://github.com/shubhusion/Permiscope) policy
to tool permissions. It uses the shared evaluator and never upgrades an approval request to
an allow.

> This package is prepared for the unreleased v2.2.0 line. Publishing requires explicit
> approval; until then, build it with `npm run build:opencode` from the repository and copy
> this directory into `.opencode/plugins/permiscope` in your project.

## Install

```bash
npm install permiscope@latest permiscope-opencode-plugin@latest
```

`opencode.json`:

```json
{
  "plugins": [
    {
      "package": "permiscope-opencode-plugin",
      "options": {
        "approvalMode": "deny",
        "policyFile": ".permiscope/policy.json"
      }
    }
  ]
}
```

`approvalMode` may be `deny` (default), `ask` or `passthrough`. See
[ADR-0028](../../docs/adr/0028-approval-modes.md). Do not use `ask` or `passthrough` with
`opencode run --auto`: the host auto-approves `ask`, so sensitive reads can proceed without a
human. Keep `deny` for unattended sessions.

## Build

```bash
npm install
npm run build
npm run build:opencode
npm run typecheck:plugins
```

The build bundles only this plugin's own files. All Permiscope functions come from the public
`permiscope` package, so no repository paths are needed at runtime.
