# Security Model

This document describes Permiscope's security guarantees, threat model, and limitations.

## Overview

Permiscope is a **mediation layer**, not a sandbox. It intercepts and controls actions at the API level but does not provide process isolation.

## Principal verification

By default identity comes from a host-supplied `principalProvider`. For callers that
carry a JWT, use `verifiedPrincipalProvider` to verify the signature, expiry, issuer
and audience locally (HS256 or RS256), and to extract roles from claims. `exp` is
required and must be a finite number; `nbf` and `iat` are validated as finite numbers
when present. `allowMissingExp: true` is an explicit legacy opt-out for tokens without
`exp` and still rejects malformed claims:

```typescript
import { verifiedPrincipalProvider } from 'permiscope';

const principalProvider = verifiedPrincipalProvider({
  secret: process.env.AGENT_JWT_SECRET,
  issuer: 'https://issuer.example',
  audience: 'permiscope',
  roleClaim: 'roles',
});
```

Policy scopes can then require roles with `roles: ['admin']`. A `principalProvider` must be
configured for this; by default the gateway uses a static principal and the sidecar's bearer
token authenticates the request only, not the caller's identity.

## What is Protected

| Threat                                        | Mitigation                                                                                                             |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **Accidental damage**                         | Policy enforcement blocks dangerous patterns                                                                           |
| **Privilege escalation**                      | Least-privilege scopes limit agent capabilities                                                                        |
| **Unapproved sensitive actions**              | Human-in-the-loop approval workflow                                                                                    |
| **Audit tampering**                           | Hash chain detects edits; HMAC signatures when a secret is configured                                                  |
| **Approval flooding**                         | TTL-based expiration, file locking                                                                                     |
| **ReDoS attacks**                             | Pattern validation at construction; residual risk documented in [limitations](./limitations.md)                        |
| **Path traversal**                            | realpath resolution + mandatory root containment                                                                       |
| **Shell injection**                           | AST tokenization; operators and nested shells blocked; argv execution without a shell                                  |
| **Unlisted interpreters and network clients** | Default executable allowlist plus argument block patterns (ADR-0019)                                                   |
| **Dashboard CSRF**                            | CORS restricted to localhost                                                                                           |
| **Unauthorized approvals**                    | Token-based authentication                                                                                             |
| **Approval spoofing**                         | Caller-supplied `agentId` ignored; identity comes from a configured `principalProvider`, otherwise a static default    |
| **Control-plane env leakage**                 | Governed `run_command` children strip every `PERMISCOPE_*` variable (case-insensitive) while preserving other host env |
| **Hanging approvals**                         | Hard timeout; non-interactive environments fail closed                                                                 |

## What is NOT Protected

> [!CAUTION]
> Permiscope is not a security sandbox.

| Threat                               | Status                                               |
| ------------------------------------ | ---------------------------------------------------- |
| **Direct `fs` import**               | ❌ Not blocked. Agent code must use Permiscope APIs. |
| **Native module execution**          | ❌ Not controlled.                                   |
| **Memory exploits**                  | ❌ Not applicable (TypeScript layer).                |
| **Process spawning outside gateway** | ❌ Not intercepted.                                  |

## Threat Model

### Cooperative Agent (Default)

- Agent uses Permiscope APIs correctly
- Agent may have bugs causing unintended actions
- Permiscope prevents accidents

### Semi-Adversarial Agent

- Agent tries to bypass restrictions via creative parameters
- Permiscope normalizes inputs and applies guardrails
- Edge cases may exist

### Fully Adversarial Agent

- Agent imports `fs` directly or spawns processes
- **Permiscope cannot protect against this**
- Use OS-level sandboxing (e.g., containers, gVisor)

## Fail-Closed Behaviors

Permiscope defaults to **fail-closed** (deny on error):

| Scenario                         | Behavior                                        |
| -------------------------------- | ----------------------------------------------- |
| Unknown action type              | `BLOCK`                                         |
| Validator throws error           | `BLOCK`                                         |
| Required INTENT write fails      | Action blocked before execution                 |
| Hook decision record write fails | Allow/ask becomes deny; existing deny unchanged |
| Dashboard token missing          | Every API request returns 401                   |
| Host audit secret missing        | Dashboard/sidecar refuse to start               |
| Lock acquisition fails           | Operation retried or fails                      |
| Regex pattern unsafe             | Policy rejected at construction (fail closed)   |
| Command outside the allowlist    | `BLOCK` with `GUARDRAIL_COMMAND_NOT_ALLOWED`    |

## Audit Guarantees

| Property             | How                                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------ |
| **Integrity**        | SHA-256 hash chain links entries                                                                             |
| **Authenticity**     | HMAC-SHA256 signature; required for hosts, optional for library callers (ADR-0020)                           |
| **Tamper Detection** | `verifyChain()` method                                                                                       |
| **Atomicity**        | File locking via `proper-lockfile`                                                                           |
| **Hook decisions**   | Separate `DECISION` chain; signed when a key is configured ([ADR-0026](./adr/0026-hook-decision-records.md)) |

## Environment Variables

| Variable                            | Purpose                                          | Required                   |
| ----------------------------------- | ------------------------------------------------ | -------------------------- |
| `PERMISCOPE_AUDIT_SECRET`           | HMAC signing key                                 | Yes (production)           |
| `PERMISCOPE_DASHBOARD_TOKEN`        | Dashboard API auth                               | Yes (production)           |
| `PERMISCOPE_STRICT_LOGGING`         | Make direct audit logger writes throw on failure | Hosts enable it            |
| `PERMISCOPE_HOOK_LOG_DIR`           | Hook decision log directory                      | No                         |
| `PERMISCOPE_HOOK_LOG=off`           | Disable hook decision records                    | No                         |
| `PERMISCOPE_HOOK_REQUIRE_SIGNATURE` | Require a key for hook decision records          | Recommended for compliance |

## Best Practices

1. **Set all environment variables** in production
2. **Run in containers** for isolation
3. **Monitor audit logs** for anomalies
4. **Review policies** regularly
5. **Use REQUIRE_APPROVAL** for destructive actions
6. **Test with shadow mode** before enabling agents
