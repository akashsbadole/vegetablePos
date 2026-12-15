import { expect, type Page } from '@playwright/test';

/** Sign in (demo owner by default) landing on `path`. Contexts are fresh per test, so each test logs in once. */
export async function login(page: Page, path = '/', email = 'owner@local', password = 'owner1234') {
  await page.goto(path);
  const emailInput = page.getByPlaceholder(/owner@yourshop/);
  if (await emailInput.isVisible().catch(() => false)) {
    await emailInput.fill(email);
    await page.getByLabel(/Password/).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL(new RegExp(path === '/' ? '/$' : path.replace(/\//g, '\\/')));
  }
  await expect(page.getByRole('button', { name: 'Sign out' }).first()).toBeVisible({ timeout: 15_000 });
}
