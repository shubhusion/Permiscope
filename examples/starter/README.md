# Permiscope starter for Claude Code

Copy `examples/starter` into a new project directory, including the hidden `.claude`
directory. Use Node.js 24+ and npm 10+. The starter pins the published Permiscope
version and resolves the project's installed CLI in the Claude Code hook.

From your copy:

```bash
npm install
npm run demo
npm run smoke
mkdir -p .permiscope
cp policy.json .permiscope/policy.json
npm run policy:validate
npm run doctor
```

The smoke check sends two harmless sample requests to the Claude hook in a temporary
directory. It verifies that the sample policy permits `node --version` and that the
default policy still blocks an unlisted command. Neither command runs during this check.

Review the hook and sample policy before opening Claude Code in your copy. The sample
adds only `node --version` to the default command scope. For signed hook records,
supply `PERMISCOPE_AUDIT_SECRET` through your environment and set
`PERMISCOPE_HOOK_REQUIRE_SIGNATURE=true`. Keep secrets outside the project.

If the hook cannot find Permiscope, run `npm install` and start Claude Code from the
project root. If the policy fails validation, check that the file is at
`.permiscope/policy.json` and run `npm run policy:validate` again.

Maintainers update the pinned dependency after a new npm release and rerun
`npm install && npm run smoke`. The main CI workflow also checks the pinned package.

- [Getting started](../../docs/getting-started.md)
- [Policy files](../../docs/policy-files.md)
- [Claude Code hooks](../../docs/hooks.md#claude-code)
