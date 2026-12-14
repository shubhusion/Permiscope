import * as os from 'os';
import * as path from 'path';
import { PermissionScope, Policy } from '../core/types';
import { defaultPolicy } from './defaultPolicy';
import { protectedRoots } from './protectedPaths';
import { isSensitivePath } from './sensitivePaths';

/**
 * The default policy a **host hook** runs.
 *
 * The library default (`defaultPolicy`) exists for callers that choose every
 * action themselves, so it stays conservative: writes only reach the temp and
 * log directories. A host hook is different — it governs a coding agent whose
 * normal work is editing files in the repository it was opened in. Applying the
 * library default there denies the first edit and makes the install unusable.
 *
 * This policy therefore allows writes inside the workspace, and keeps the
 * governor out of reach through `Policy.protectedPaths`, which the engine
 * enforces before any scope (ADR-0042).
 *
 * Scope ids that are unchanged from `defaultPolicy` keep their ids, so a
 * declarative file can extend them. The scopes that differ are named `:hook`
 * so an `extend` aimed at the library default fails loudly instead of silently
 * meaning something else.
 */
export function createHookPolicy(workspaceRoot: string = process.cwd()): Policy {
  const workspace = path.resolve(workspaceRoot);
  const temp = os.tmpdir();
  const byId = new Map(defaultPolicy.scopes.map((scope) => [scope.id, scope]));

  const commandScope = byId.get('run_command:default');
  const sensitiveRead = byId.get('read_file:sensitive');
  const readable = byId.get('read_file:default');
  const hostCapability = byId.get('host_capability:default');

  if (!commandScope || !sensitiveRead || !readable || !hostCapability) {
    throw new Error('defaultPolicy is missing a scope the hook policy builds on');
  }

  // Rebuild the read scopes against THIS workspace (#339): the library scopes
  // carry allowedPaths pinned to the import-time cwd, which is wrong whenever
  // a host (e.g. OpenCode) passes an explicit project directory.
  const readRoots = [workspace, temp];
  const sensitiveReadForWorkspace: PermissionScope = {
    ...sensitiveRead,
    allowedPaths: readRoots,
  };
  const readableForWorkspace: PermissionScope = { ...readable, allowedPaths: readRoots };

  const scopes: PermissionScope[] = [
    sensitiveReadForWorkspace,
    commandScope,
    {
      // A sensitive file inside the workspace asks; the scope is ordered before
      // the allow scope, and REQUIRE_APPROVAL is sticky in the engine.
      id: 'write_file:sensitive',
      actionName: 'write_file',
      decision: 'REQUIRE_APPROVAL',
      allowedPaths: [workspace, temp],
      when: (action) => isSensitivePath(action.parameters.path),
    },
    {
      id: 'write_file:hook',
      actionName: 'write_file',
      decision: 'ALLOW',
      // The workspace, plus the temp/log roots the library default documents.
      allowedPaths: [workspace, temp, path.join(workspace, 'temp'), path.join(workspace, 'logs')],
    },
    readableForWorkspace,
    {
      // The Claude matcher includes WebFetch, so this action must have a
      // decision. Denying it by absence blocked every fetch; asking is honest.
      id: 'call_api:hook',
      actionName: 'call_api',
      decision: 'REQUIRE_APPROVAL',
    },
    hostCapability,
  ];

  return {
    protectedPaths: protectedRoots(workspace),
    scopes,
  };
}
