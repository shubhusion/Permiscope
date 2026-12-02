import { expect, test } from '@playwright/test';
import { liveBaseURL } from '../../playwright.config';

test('live dashboard keeps requests same-origin even with analytics configured', async ({
  page,
}) => {
  const token = 'browser-test-token';
  const origin = new URL(liveBaseURL).origin;
  const thirdPartyRequests: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.origin !== origin) thirdPartyRequests.push(url.href);
  });

  await page.goto(liveBaseURL);
  await page
    .getByRole('link', { name: /open (the )?(demo )?console/i })
    .first()
    .click();
  await page.getByLabel('Dashboard bearer token').fill(token);
  await expect(page.getByText('CHAIN VALID', { exact: true })).toBeVisible();
  expect(thirdPartyRequests).toEqual([]);
});

test('the live overview excludes sample evaluations and distinguishes unavailable data', async ({
  page,
}) => {
  await page.goto(liveBaseURL + '/#/console/overview');
  await expect(page.getByText('Governance data unavailable.')).toBeVisible();
  await page.getByLabel('Dashboard bearer token').fill('browser-test-token');
  await expect(page.getByRole('heading', { name: 'Audit chain' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /adversarial eval/i })).toHaveCount(0);

  await page.getByRole('button', { name: 'EVAL' }).click();
  await expect(page.getByText(/Fixture data, not live dashboard state/)).toBeVisible();
});

test('approval outcomes stay with the request when the server refreshes the queue', async ({
  page,
}) => {
  const ids = ['applied', 'declined', 'expired', 'conflict'];
  const remaining = new Set(ids);
  const submissions: string[] = [];
  let releaseFirst!: () => void;
  const firstResponse = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  await page.route('**/api/approvals', (route) =>
    route.fulfill({
      json: [...remaining].reverse().map((id) => ({
        id,
        agentId: 'review-test',
        actionName: 'read_file',
        params: { path: `${id}.txt` },
        status: 'PENDING',
        timestamp: new Date().toISOString(),
        expiresAt: new Date(Date.now() + (ids.indexOf(id) + 1) * 60000).toISOString(),
      })),
    }),
  );
  await page.route('**/api/approvals/*', async (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1)!;
    submissions.push(id);
    if (id === 'applied') await firstResponse;
    remaining.delete(id);
    await route.fulfill({
      status: id === 'expired' ? 410 : id === 'conflict' ? 409 : 200,
      json: {},
    });
  });

  await page.goto(liveBaseURL + '/#/console/approvals');
  await page.getByLabel('Dashboard bearer token').fill('browser-test-token');
  const card = (id: string) => page.locator('article.approval').filter({ hasText: `${id}.txt` });
  await expect(page.locator('article.approval').first()).toContainText('applied.txt');
  await expect(card('applied').locator('pre')).toBeHidden();

  await card('applied').getByRole('button', { name: 'Approve' }).click();
  await expect(card('applied').getByText('Submitting decision…')).toBeVisible();
  await expect(card('applied').getByRole('button', { name: 'Reject' })).toBeDisabled();
  releaseFirst();
  await expect(card('applied').getByRole('status')).toHaveText('Approved');
  await card('declined').getByRole('button', { name: 'Reject' }).click();
  await expect(card('declined').getByRole('status')).toHaveText('Rejected');
  await card('expired').getByRole('button', { name: 'Approve' }).click();
  await expect(card('expired').getByRole('status')).toContainText('expired before');
  await card('conflict').getByRole('button', { name: 'Approve' }).click();
  await expect(card('conflict').getByRole('status')).toContainText('already reviewed');
  expect(submissions).toEqual(ids);
});
