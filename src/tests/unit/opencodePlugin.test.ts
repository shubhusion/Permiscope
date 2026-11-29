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

  test('an approval requirement is never upgraded to allow', async () => {
    const policy: Policy = {
      scopes: [{ actionName: 'run_command', decision: 'REQUIRE_APPROVAL' }],
    };
    const verdict = await evaluatePermission(event('bash', ['echo hi']), policy, FIXED);
    expect(verdict?.effect).toBe('ask');
  });

  test('an explicit host deny is left unchanged', async () => {
    expect(await evaluatePermission(event('bash', ['echo hi'], 'deny'))).toBeNull();
  });
});
