import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const pages = [
  { name: 'landing', path: '/' },
  { name: 'console', path: '/#/console/overview' },
];

for (const { name, path } of pages) {
  test(`${name} has no WCAG 2.x A/AA violations`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();

    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });
}

test('the skip link is the first keyboard stop on the landing page', async ({ page }) => {
  await page.goto('/');
  const skipLink = page.getByRole('link', { name: /skip to main content/i });
  await expect(skipLink).toBeAttached();
  await page.keyboard.press('Tab');
  await expect(skipLink).toBeFocused();
});

test('hero command buttons copy the install and demo commands', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');

  await page
    .locator('.hero-terminal')
    .getByRole('button', { name: /Copy npm install command/i })
    .click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    'npm install permiscope@latest',
  );

  await page.getByRole('button', { name: /Copy demo command/i }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    'npx permiscope@latest --demo',
  );
});

test('install tabs and copy buttons work with the keyboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');

  const quickstart = page.locator('#start');
  await quickstart.getByRole('tab', { name: 'pnpm' }).click();
  await expect(quickstart.getByRole('tab', { name: 'pnpm' })).toHaveAttribute('aria-selected', 'true');

  await page.keyboard.press('ArrowRight');
  await expect(quickstart.getByRole('tab', { name: 'yarn' })).toHaveAttribute('aria-selected', 'true');

  await quickstart.getByRole('button', { name: /Copy yarn install command/i }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('yarn add permiscope@latest');
});
