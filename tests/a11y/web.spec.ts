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

test('quick start command buttons copy the install and demo commands', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');

  await page
    .locator('#start')
    .getByRole('button', { name: /Copy npm install command/i })
    .click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    'npm install permiscope@latest',
  );

  await page.locator('#demo').getByRole('button', { name: /Copy demo command/i }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    'npx permiscope@latest --demo',
  );
});

test('install tabs and copy buttons work with the keyboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');

  const quickstart = page.locator('#start');
  await quickstart.getByRole('tab', { name: 'pnpm' }).click();
  await expect(quickstart.getByRole('tab', { name: 'pnpm' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  await page.keyboard.press('ArrowRight');
  await expect(quickstart.getByRole('tab', { name: 'yarn' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  await quickstart.getByRole('button', { name: /Copy yarn install command/i }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('yarn add permiscope@latest');
});

test('sample approval shows both audit outcomes and can reset', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Try a sample approval' }).click();
  const sample = page.getByRole('region', { name: 'Review a report export' });
  await expect(sample.getByText('Simulation', { exact: true })).toBeVisible();
  const approve = sample.getByRole('button', { name: 'Approve sample' });
  await approve.focus();
  await page.keyboard.press('Enter');
  const result = sample.getByText('The simulated export completed.', { exact: false });
  await expect(result).toBeFocused();
  await expect(sample.getByText('completed', { exact: true })).toBeVisible();
  await expect(sample.getByRole('link', { name: 'Verify a real audit record' })).toHaveAttribute(
    'href', '/docs/approval-starter.html#verify-the-evidence',
  );
  await sample.getByRole('button', { name: 'Reset simulation' }).click();
  await expect(approve).toBeFocused();
  await sample.getByRole('button', { name: 'Reject sample' }).click();
  await expect(sample.getByText('failed_before_execution', { exact: true })).toBeVisible();

  await sample.getByRole('link', { name: 'Explore sample decisions' }).click();
  await expect(page).toHaveURL(/#\/console\/scenario$/);
  await expect(page.getByRole('heading', { name: 'Rogue agent' })).toBeVisible();
});
