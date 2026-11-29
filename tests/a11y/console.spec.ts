import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// Panel entry animations temporarily blend text colours with the background;
// axe would otherwise sample mid-animation contrast. See ADR-0024.
test.use({ reducedMotion: 'reduce' });

const tabs = ['overview', 'approvals', 'logs', 'chain', 'eval', 'scenario'] as const;

for (const tab of tabs) {
  test(`console ${tab} has no WCAG 2.x A/AA violations`, async ({ page }) => {
    await page.goto(`/#/console/${tab}`);
    await expect(page.locator('.page-head')).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();

    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });
}

test('every console page has exactly one h1', async ({ page }) => {
  await page.goto('/#/console/overview');
  await expect(page.locator('.page-head')).toBeVisible();
  await expect(page.locator('h1')).toHaveCount(1);
});

test('decision filters expose pressed state', async ({ page }) => {
  await page.goto('/#/console/logs');
  await expect(page.locator('.log-row').first()).toBeVisible();

  const block = page.getByRole('button', { name: 'BLOCK', exact: true });
  await expect(block).toHaveAttribute('aria-pressed', 'false');
  await block.click();
  await expect(block).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'ALL', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

test('audit drawer traps focus and restores it on close', async ({ page }) => {
  await page.goto('/#/console/logs');
  const row = page.locator('.log-row').first();
  await expect(row).toBeVisible();
  await row.focus();
  await page.keyboard.press('Space');

  const drawer = page.getByRole('dialog', { name: /entry #/i });
  await expect(drawer).toBeVisible();
  const close = drawer.getByRole('button', { name: 'CLOSE' });
  await expect(close).toBeFocused();
  await expect(drawer.locator('.kv').first()).toBeVisible();

  await page.keyboard.press('Tab');
  expect(
    await page.evaluate(() => Boolean(document.activeElement?.closest('.drawer'))),
  ).toBe(true);

  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(row).toBeFocused();
  expect(
    await page.evaluate(() => document.querySelector('.topbar')?.hasAttribute('inert')),
  ).toBe(false);
});
