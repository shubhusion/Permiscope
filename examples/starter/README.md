# Permiscope starter for Claude Code

Copy `examples/starter` into a new project directory, including the hidden `.claude`
directory. Use Node.js 24+ and npm 10+. The starter pins the published Permiscope
version and resolves the project's installed CLI in the Claude Code hook.

From your copy, generate a temporary signing secret in the same terminal
before running doctor. Keep the same secret for the session. Save it securely
if you need to verify signed records later. Never commit it.

Bash or Zsh

```bash
export PERMISCOPE_AUDIT_SECRET="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
```

PowerShell

```powershell
$env:PERMISCOPE_AUDIT_SECRET = node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Then run the following commands. The Node command copies the sample policy
on Windows, macOS and Linux.

```bash
npm ci
npm run demo
npm run smoke
node -e "const fs=require('node:fs');fs.mkdirSync('.permiscope',{recursive:true});fs.copyFileSync('policy.json','.permiscope/policy.json')"
npm run policy:validate
npm run doctor
```

In 2.2.2, doctor labels the starter project version as the package version.
Use `npm ls permiscope --depth=0` to check the installed CLI version.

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
