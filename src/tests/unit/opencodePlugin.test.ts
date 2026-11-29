import { Policy } from '../../core/types';
import {
  evaluatePermission,
  mapPermission,
  PermissionEvent,
} from '../../../plugins/opencode/src/permission';

const FIXED = new Date('2026-11-28T00:00:00.000Z');

function event(
  action: string,
  resources: string[],
  effect: PermissionEvent['effect'] = 'allow',
): PermissionEvent {
  return { action, resources, effect };
}

describe('OpenCode permission adapter', () => {
  test('maps shell, file and web actions', () => {
    expect(mapPermission('bash', ['npm test'], FIXED)).toMatchObject({
      actionName: 'run_command',
      parameters: { command: 'npm test' },
    });
    expect(mapPermission('read', ['package.json'], FIXED)).toMatchObject({
      actionName: 'read_file',
      parameters: { path: 'package.json' },
    });
    expect(mapPermission('write', ['src/a.ts'], FIXED)).toMatchObject({
      actionName: 'write_file',
      parameters: { path: 'src/a.ts' },
    });
    expect(mapPermission('webfetch', ['https://example.com'], FIXED)).toMatchObject({
      actionName: 'call_api',
    });
    expect(mapPermission('external_directory', ['C:/outside/*'], FIXED)).toMatchObject({
      actionName: 'external_directory',
      parameters: { path: 'C:/outside' },
    });
    expect(mapPermission('subagent', ['general'], FIXED)).toMatchObject({
      actionName: 'host_capability',
    });
    expect(mapPermission('skill', ['frontend-design'], FIXED)).toMatchObject({
      actionName: 'host_capability',
    });
    expect(mapPermission('unknown', ['x'], FIXED)).toBeNull();
  });

  test('allows an allowlisted command', async () => {
    expect(await evaluatePermission(event('bash', ['npm test']), undefined, FIXED)).toBeNull();
  });

  test('denies a dangerous command', async () => {
    const verdict = await evaluatePermission(event('bash', ['rm -r -f /']), undefined, FIXED);
    expect(verdict?.effect).toBe('deny');
    expect(verdict?.message).toMatch(/GUARDRAIL_COMMAND_NOT_ALLOWED/);
  });

  test('unmapped tools fail closed only when they would have been allowed', async () => {
    expect((await evaluatePermission(event('unknown', ['x']), undefined, FIXED))?.effect).toBe(
      'deny',
    );
    expect(await evaluatePermission(event('unknown', ['x'], 'ask'), undefined, FIXED)).toBeNull();
  });

  test('an approval requirement fails closed under auto-approval', async () => {
    const policy: Policy = {
      scopes: [{ actionName: 'run_command', decision: 'REQUIRE_APPROVAL' }],
    };
    const verdict = await evaluatePermission(event('bash', ['echo hi']), policy, FIXED);
    expect(verdict?.effect).toBe('deny');
    expect(verdict?.message).toMatch(/Rerun without --auto/);
  });

  test('sensitive file reads fail closed under auto-approval', async () => {
    const verdict = await evaluatePermission(event('read', ['.env']), undefined, FIXED);
    expect(verdict?.effect).toBe('deny');
    expect(verdict?.message).toMatch(/APPROVAL_REQUIRED/);
  });

  test('harmless host capabilities are not denied', async () => {
    expect(await evaluatePermission(event('subagent', ['general']), undefined, FIXED)).toBeNull();
    expect(await evaluatePermission(event('glob', ['*.md']), undefined, FIXED)).toBeNull();
  });

  test('external directory access fails closed', async () => {
    const verdict = await evaluatePermission(
      event('external_directory', ['C:/outside/*']),
      undefined,
      FIXED,
    );
    expect(verdict?.effect).toBe('deny');
    expect(verdict?.message).toMatch(/NO_MATCHING_SCOPE|Blocked/);
  });

  test('an explicit host deny is left unchanged', async () => {
    expect(await evaluatePermission(event('bash', ['echo hi'], 'deny'))).toBeNull();
  });
});
