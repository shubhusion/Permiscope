import { Policy } from '../core/types';
import * as os from 'os';
import { isSensitivePath } from './sensitivePaths';
import { protectedRoots } from './protectedPaths';

const TEMP_DIR = os.tmpdir();
const WORKSPACE = process.cwd();
const READ_ROOTS = [WORKSPACE, TEMP_DIR];

export const defaultPolicy: Policy = {
  // The governor-out-of-reach invariant also holds for library/sidecar callers
  // (#339): a declarative replace of the write scope to a repo root must not
  // make the policy/audit/hook paths writable. Roots are import-time cwd.
  protectedPaths: protectedRoots(WORKSPACE),
  scopes: [
    // 1. Specific Sensitive Files -> Require Approval (MUST COME FIRST)
    // This scope ONLY matches when the predicate says the file is sensitive.
    {
      id: 'read_file:sensitive',
      actionName: 'read_file',
      decision: 'REQUIRE_APPROVAL',
      allowedPaths: READ_ROOTS,
      when: (action) => isSensitivePath(action.parameters.path),
    },

    // 2. Command Safety
    // The allowlist is the primary control (ADR-0019). It admits only commands
    // that are safe for a cooperative agent by default; callers that need more
    // must opt in explicitly. The block patterns stay as defense-in-depth and
    // cover argument-level escape hatches in the allowed commands.
    {
      id: 'run_command:default',
      actionName: 'run_command',
      decision: 'ALLOW',
      allowedCommands: [
        'echo',
        'pwd',
        'git status',
        'git diff',
        'git log',
        'git show',
        'git rev-parse',
        'npm test',
      ],
      blockedCommandPatterns: [
        'rm -rf',
        'rm -f',
        'sudo',
        'del /s',
        'del /f', // File deletion
        'mkfs',
        'fdisk',
        'format', // Disk ops
        'shutdown',
        'reboot', // System ops
        'chmod 777',
        'chown root', // Permission ops
        // git read commands must not write files or invoke external helpers
        '^git (diff|log|show) .*--out',
        '^git .*--no-i',
        '^git .*--ext-d',
        '^git .*--open-files',
        // npm test must run the local test script, not another package or shell
        '^npm .*--pre',
        '^npm .*--work',
        '^npm .* -w ',
        '^npm .* -w=',
        '^npm .* -w$',
        '^npm .*--script-s',
        '^npm .*--reg',
        '^npm .*--user',
        '^npm .*--global',
      ],
    },

    // 3. File Write Safety (Restricted to Temp/Logs)
    {
      id: 'write_file:default',
      actionName: 'write_file',
      decision: 'ALLOW',
      allowedPaths: [TEMP_DIR, './temp', './logs'],
    },

    // 4. File Read Safety (General)
    {
      id: 'read_file:default',
      actionName: 'read_file',
      decision: 'ALLOW',
      allowedPaths: READ_ROOTS,
    },

    // 5. Host-internal capabilities (skills, subagents, search, prompts) have
    // no direct side effects; the tools they invoke still pass through policy.
    {
      id: 'host_capability:default',
      actionName: 'host_capability',
      decision: 'ALLOW',
    },
  ],
};
