import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Action, Policy } from '../../core/types';
import { createHookPolicy } from '../../defaults/hookPolicy';
import { isProtectedPath, protectedRoots } from '../../defaults/protectedPaths';
import { isSensitivePath } from '../../defaults/sensitivePaths';
import { canonicalizePath, resolveGuardedPath } from '../../engine/pathGuard';
import { PolicyEngine } from '../../engine/PolicyEngine';
import { ExecutionGateway } from '../../gateway/ExecutionGateway';
import { ApprovalCache } from '../../gateway/ApprovalCache';
import { AuditLogger } from '../../logging/AuditLogger';

const FIXED = new Date('2026-12-14T00:00:00Z');

function action(name: string, parameters: Record<string, unknown>): Action {
  return { actionName: name, parameters, agentId: 'test', timestamp: FIXED };
}

function decide(policy: Policy, a: Action) {
  return new PolicyEngine(policy).evaluateDetailed(a);
}

function trySymlink(target: string, link: string, type: 'file' | 'dir' | 'junction'): boolean {
  try {
    fs.symlinkSync(target, link, type);
    return true;
  } catch {
    return false;
  }
}

describe('protected-path and workspace-root invariants (#339)', () => {
  test('createHookPolicy roots reads at the given workspace, not cwd', async () => {
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-other-ws-'));
    try {
      const policy = createHookPolicy(other);
      await expect(
        decide(policy, action('read_file', { path: path.join(other, 'README.md') })),
      ).resolves.toMatchObject({ decision: 'ALLOW' });
      await expect(
        decide(policy, action('read_file', { path: path.join(other, '.env') })),
      ).resolves.toMatchObject({ decision: 'REQUIRE_APPROVAL' });
      // cwd (this repo) is outside the other workspace: reads deny, not allow.
      const cwdRead = await decide(
        policy,
        action('read_file', { path: path.join(process.cwd(), 'README.md') }),
      );
      expect(cwdRead.decision).toBe('BLOCK');
    } finally {
      fs.rmSync(other, { recursive: true, force: true });
    }
  });

  test('a custom write-shaped action cannot write a protected path', async () => {
    const ws = process.cwd();
    const policy: Policy = {
      protectedPaths: protectedRoots(ws),
      scopes: [{ actionName: 'custom:write', decision: 'ALLOW' }],
    };
    const result = await decide(
      policy,
      action('custom:write', { path: path.join(ws, '.permiscope', 'policy.json') }),
    );
    expect(result.decision).toBe('BLOCK');
    expect(result.reasonCode).toBe('GUARDRAIL_PROTECTED_PATH');
  });

  test('reads of protected paths stay allowed (ADR-0042 exemption)', async () => {
    const ws = process.cwd();
    const policy = createHookPolicy(ws);
    const result = await decide(
      policy,
      action('read_file', { path: path.join(ws, '.permiscope', 'policy.json') }),
    );
    expect(result.decision).toBe('ALLOW');
  });

  test('non-string paths do not throw evaluation', async () => {
    const policy = createHookPolicy(process.cwd());
    const result = await decide(policy, action('write_file', { path: 42 }));
    expect(result.decision).toBe('BLOCK');
    expect(isProtectedPath(42 as unknown as string, protectedRoots(process.cwd()))).toBe(false);
  });

  test('.git/config writes are protected in hook policy', async () => {
    const ws = process.cwd();
    const result = await decide(
      createHookPolicy(ws),
      action('write_file', { path: path.join(ws, '.git', 'config') }),
    );
    expect(result.decision).toBe('BLOCK');
    expect(result.reasonCode).toBe('GUARDRAIL_PROTECTED_PATH');
  });

  test('resolveGuardedPath handles missing intermediate directories without throwing', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-guarded-'));
    try {
      const target = path.join(root, 'newdir', 'deep', 'file.txt');
      const guarded = resolveGuardedPath(target, [root]);
      expect(guarded.ok).toBe(true);
      if (guarded.ok) expect(guarded.path).toBe(path.resolve(target));
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('canonicalizePath resolves symlink/.. with kernel order', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-canon-'));
    try {
      const real = path.join(root, 'real');
      fs.mkdirSync(path.join(real, 'sub'), { recursive: true });
      const link = path.join(root, 'plink');
      if (
        !trySymlink(path.join(real, 'sub'), link, process.platform === 'win32' ? 'junction' : 'dir')
      ) {
        return; // Symlink creation refused on this platform; traversal tests elsewhere cover it.
      }
      // Kernel: plink -> real/sub, then .. -> real/secret.txt (protected when
      // real is .permiscope). Lexical collapse would wrongly give root/secret.
      // (String-built: path.join would collapse .. before we ever see it.)
      const raw = `${link}${path.sep}..${path.sep}secret.txt`;
      expect(canonicalizePath(raw)).toBe(path.join(fs.realpathSync(real), 'secret.txt'));
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('a dangling symlink into a protected directory is protected', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-dangle-'));
    try {
      fs.mkdirSync(path.join(root, '.permiscope'), { recursive: true });
      const dangling = path.join(root, 'dangle');
      if (!trySymlink(path.join(root, '.permiscope', 'policy.json'), dangling, 'file')) {
        return;
      }
      expect(isProtectedPath(dangling, protectedRoots(root))).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('sensitive detection follows symlinks to .env', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-sens-'));
    try {
      const vault = path.join(root, 'vault');
      fs.mkdirSync(vault, { recursive: true });
      fs.writeFileSync(path.join(vault, '.env'), 'SECRET=1');
      const link = path.join(root, 'notes');
      if (!trySymlink(vault, link, process.platform === 'win32' ? 'junction' : 'dir')) {
        return;
      }
      expect(isSensitivePath(path.join(link, '.env'))).toBe(true);
      expect(isSensitivePath(path.join(root, 'ordinary.txt'))).toBe(false);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('gateway re-check blocks a swap into a protected path', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'permiscope-gwswap-'));
    try {
      const protectedDir = path.join(root, '.permiscope');
      fs.mkdirSync(protectedDir, { recursive: true });
      const policyFile = path.join(protectedDir, 'policy.json');
      fs.writeFileSync(policyFile, 'original');
      const linkPath = path.join(root, 'link');
      const guard = () => {
        fs.symlinkSync(protectedDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
        return true;
      };
      const policy: Policy = {
        protectedPaths: [protectedDir],
        scopes: [{ actionName: 'write_file', decision: 'ALLOW', allowedPaths: [root], guard }],
      };
      const gateway = new ExecutionGateway(
        new PolicyEngine(policy),
        {},
        {
          auditLogger: { log: async () => undefined } as unknown as AuditLogger,
          approvalCache: {
            isApproved: async () => false,
            takeApproval: async () => false,
          } as unknown as ApprovalCache,
          defaultPrincipalId: 'e2e',
        },
      );
      const result = await gateway.run({
        actionName: 'write_file',
        parameters: { path: path.join(linkPath, 'policy.json'), content: 'PWNED' },
        agentId: 'e2e',
        timestamp: new Date(),
      });
      expect(result.decision).toBe('BLOCK');
      expect(result.reasonCode).toBe('GUARDRAIL_PROTECTED_PATH');
      expect(fs.readFileSync(policyFile, 'utf-8')).toBe('original');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
