# 48. Protected-path invariant completed: any write-shaped action, gateway re-check, kernel-order canonicalization

- Status: Accepted
- Date: 2026-12-14
- Relates to: [ADR-0042](./0042-host-hook-default-policy.md), issue #339 (audit remediation)

## Context

ADR-0042 made `Policy.protectedPaths` a hard invariant, but the 2026-12-14 audit found the
enforcement narrower than the claim ("a governed action must never write, whatever a scope
allows"):

- Only the exact action name `write_file` was checked; a custom write-shaped action carrying
  `parameters.path` skipped it.
- The gateway re-resolved and re-checked containment before opening a file, but never
  re-checked protected paths — an in-workspace symlink swapped in after evaluation redirected
  the write into `.permiscope/` (probe-verified overwrite of the policy file).
- Canonicalization used `existsSync` ancestor walks, so dangling symlinks popped off the
  candidate and resolved to their parent (inside the workspace); and `path.resolve` collapsed
  `..` lexically *before* symlink resolution, which differs from kernel order for
  `link/../secret`.
- `.git/config` was writable (allowlisted `git status`/`diff` can then execute planted
  `core.fsmonitor`/textconv helpers), as was the gateway's default audit log at
  `./logs/audit.log`; the library `defaultPolicy` carried no protected set at all.
- `createHookPolicy(ws)` reused read scopes whose roots were pinned to the import-time cwd.
- Sensitive-name matching ran on the raw string, so a symlink to `.env` was not sensitive.

## Decision

- The engine checks `protectedPaths` for every action carrying a string `parameters.path`,
  except known read-only actions (`read_file`, `host_capability`) — reading the configuration
  remains allowed per ADR-0042. Non-string paths never throw.
- `ExecutionGateway.guardCanonicalPath` re-checks the invariant on the canonical path
  immediately before execution (`GUARDRAIL_PROTECTED_PATH`).
- One component-wise canonicalizer (`canonicalizePath` in `pathGuard`) serves containment,
  protected checks and sensitive matching: symlinks (including dangling) resolved via
  `lstat`/`readlink` during the walk, `..` applied only after the preceding symlink resolves,
  missing tails appended lexically; symlink loops fail closed (null → not contained).
  `resolveGuardedPath` no longer throws on missing intermediate directories.
- Protected set gains `.git/config`, `.git/hooks`, `logs/audit.log(.head)` and
  `opencode.jsonc`. `defaultPolicy` now carries `protectedPaths` (import-time cwd roots), so
  the invariant holds for library/sidecar callers too; its write scope still refuses workspace
  writes via containment.
- `createHookPolicy` rebuilds read scopes against the given workspace root instead of reusing
  import-time-cwd scopes.
- Sensitive matching canonicalizes first and gains markers (`id_ed25519`, `id_ecdsa`,
  `id_dsa`, `.npmrc`, `.netrc`, `credentials`, `private-key`/`private_key`).

## Consequences

- Renaming a write action no longer escapes the invariant; the gateway closes the
  evaluation-to-open swap for protected targets (a swap of an already-canonical path after
  resolution remains the documented residual risk, as before).
- `run_command` remains outside the path invariant by design (it has no `parameters.path`);
  command-mediated writes are handled by allowlists/block patterns (ADR-0047), and arbitrary
  code execution inside an allowed command is the cooperative-governance residual (ADR-0001).
- Custom actions carrying `parameters.path` into protected roots block outright unless they
  use an exempt read-only name (`read_file`, `host_capability`); custom readers should use
  those names or a parameter other than `path`.

## Alternatives

- **Check only `write_file` (status quo)** — rejected: rename escape.
- **Block reads of protected paths too** — rejected again (ADR-0042): inspection is not
  escalation, and sensitive reads already ask.
- **Extend protection to `run_command` argument screening** — rejected for now: command
  screening is pattern-based (ADR-0047); a path-aware command analyser is a larger design.
