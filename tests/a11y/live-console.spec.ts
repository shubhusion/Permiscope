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
