import { test, expect } from '@playwright/test';

test('agent host tabs are keyboard navigable and copy only the selected prompt', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/#agent');

  const claude = page.getByRole('tab', { name: 'Claude Code' });
  await claude.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Cursor' })).toHaveAttribute('aria-selected', 'true');

  await page.getByRole('tab', { name: 'Codex' }).click();
  await expect(page.locator('.prompt-block .code-head')).toContainText('.codex/hooks.json');
  await expect(page.locator('.prompt-preview pre')).toBeHidden();
  await page.getByText('Preview prompt', { exact: true }).click();
  await expect(page.locator('.prompt-preview pre')).toBeVisible();
  await page.getByRole('button', { name: /Copy codex agent setup prompt/ }).click();

  const verify = page.locator('.setup-verification');
  await expect(verify).toContainText('doctor --host=codex');
  await expect(verify).toContainText('Permiscope entry found');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('Codex (.codex/hooks.json):');
  expect(copied).toContain('--no-install permiscope hook codex');
  expect(copied).not.toContain('@latest hook');
  expect(copied).not.toContain('Claude Code (');
  expect(copied).not.toContain('Cursor (');
  expect(copied).not.toContain('OpenCode V2 (');
});

test('quickstart language tabs switch to highlighted snippets', async ({ page }) => {
  await page.goto('/#start');

  await page.getByRole('tab', { name: 'Python' }).click();
  await expect(page.locator('.code-tab-panel pre.shiki')).toBeVisible();
  await expect(page.locator('.code-tab-panel')).toContainText('from permiscope import Permiscope');
  await expect(page.getByText('python -m pip install permiscope', { exact: true })).toBeVisible();
  await expect(page.getByRole('tablist', { name: 'Package manager' })).toHaveCount(0);

  await page.getByRole('tab', { name: 'HTTP' }).click();
  await expect(page.locator('.code-tab-panel')).toContainText('/v1/execute');
  await expect(page.getByRole('tablist', { name: 'Package manager' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Configure the sidecar' })).toHaveAttribute(
    'href',
    '/docs/integrations.html#language-agnostic-sidecar',
  );

  await page.getByRole('tab', { name: 'MCP' }).click();
  await expect(page.locator('.code-tab-panel')).toContainText('McpGovernor');
  await expect(page.getByRole('tablist', { name: 'Package manager' })).toBeVisible();
});

test('a failed copy is visible instead of silently ignored', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error('denied')) },
    });
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: () => false,
    });
  });
  await page.goto('/#start');

  await page.locator('.quickstart .copy-btn').first().click();
  await expect(page.locator('.quickstart .copy-btn').first()).toContainText('Copy failed');
});

test('package manager choice persists across reloads', async ({ page }) => {
  await page.goto('/#start');

  await page.getByRole('tab', { name: 'pnpm' }).first().click();
  await page.reload();
  await expect(page.getByRole('tab', { name: 'pnpm' }).first()).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.locator('.quickstart .cmd-panel code')).toHaveText(
    'pnpm add --save-dev --save-exact permiscope@latest',
  );
});

test('OpenCode setup checks for V2 before editing configuration', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/#agent');
  const verification = page.locator('.setup-verification');
  await expect(verification.getByText('opencode --version', { exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: 'OpenCode V2' }).click();
  await expect(verification.getByText('opencode --version', { exact: true })).toBeVisible();
  await expect(verification).toContainText('OpenCode 1.x cannot load this plugin.');
  await page.getByRole('button', { name: /Copy opencode agent setup prompt/i }).click();
  const prompt = await page.evaluate(() => navigator.clipboard.readText());
  expect(prompt).toContain('Before editing any files, run opencode --version');
  expect(prompt).toContain('If it reports 1.x, stop');
});
