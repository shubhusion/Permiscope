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
