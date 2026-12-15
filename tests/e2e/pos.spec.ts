import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers';

async function gotoApp(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await login(page, '/');
  await expect(page.getByRole('button', { name: 'Onion, ₹30 per kg', exact: true })).toBeVisible({ timeout: 30_000 });
  return errors;
}

async function addKg(page: Page, tileName: string, chip: string) {
  await page.getByRole('button', { name: tileName, exact: true }).click();
  await page.getByRole('button', { name: chip, exact: true }).click();
}

async function checkoutCashExact(page: Page) {
  await page.getByRole('button', { name: 'CASH' }).click();
  await page.getByRole('button', { name: 'Exact' }).click();
  await page.getByRole('button', { name: /CONFIRM CASH/ }).click();
}

test('smoke, search by alias and category filter', async ({ page }) => {
  const errors = await gotoApp(page);
  await page.getByLabel(/Search vegetable/).fill('palak');
  await expect(page.getByRole('button', { name: 'Spinach, ₹20 per bunch', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Onion, ₹30 per kg', exact: true })).toBeHidden();
  await page.getByLabel(/Search vegetable/).fill('');
  await page.getByRole('button', { name: /Leafy Greens/ }).click();
  await expect(page.getByRole('button', { name: 'Spinach, ₹20 per bunch', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Onion, ₹30 per kg', exact: true })).toBeHidden();
  expect(errors).toEqual([]);
});

test('kg flow: tile -> 500g chip -> line total -> cash exact -> toast token', async ({ page }) => {
  await gotoApp(page);
  await addKg(page, 'Onion, ₹30 per kg', '500g');
  await expect(page.getByText('₹15', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await checkoutCashExact(page);
  await expect(page.getByRole('status')).toContainText('Order #101 saved · ₹15 · CASH');
});

test('cash short tendered blocks confirm, exact enables it', async ({ page }) => {
  await gotoApp(page);
  await addKg(page, 'Onion, ₹30 per kg', '500g');
  await page.getByRole('button', { name: 'CASH' }).click();
  await page.getByPlaceholder(/Other amount received/).fill('10');
  await expect(page.getByRole('button', { name: /CONFIRM CASH/ })).toBeDisabled();
  await expect(page.getByText(/Short ₹5/)).toBeVisible();
  await page.getByRole('button', { name: 'Exact' }).click();
  await expect(page.getByRole('button', { name: /CONFIRM CASH/ })).toBeEnabled();
});

test('hold and resume preserves the cart', async ({ page }) => {
  await gotoApp(page);
  await addKg(page, 'Tomato, ₹40 per kg', '250g');
  await page.getByRole('button', { name: /Hold/ }).click();
  await expect(page.getByText(/Order held/)).toBeVisible();
  await page.getByRole('button', { name: /Held 1/ }).click();
  await expect(page.getByText('₹10', { exact: true }).filter({ visible: true }).first()).toBeVisible();
});

test('udhar requires name, partial payment reduces due, full payment clears it', async ({ page }) => {
  await gotoApp(page);
  await addKg(page, 'Cucumber, ₹40 per kg', '500g'); // ₹20 udhar
  await page.getByRole('button', { name: 'UDHAR' }).click();
  await expect(page.getByRole('button', { name: /SAVE UDHAR/ })).toBeDisabled();
  await page.getByPlaceholder(/Customer name/).fill('Ramesh');
  await page.getByRole('button', { name: /SAVE UDHAR/ }).click();
  await expect(page.getByRole('status')).toContainText('UDHAR');
  await page.getByRole('link', { name: 'Summary' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(page.getByText('Ramesh').first()).toBeVisible();
  await page.getByRole('button', { name: /Record payment/ }).first().click();
  await page.getByLabel('Payment amount').fill('10');
  await page.getByRole('button', { name: 'Save payment' }).click();
  await expect(page.getByText('Due ₹10')).toBeVisible();
  await page.getByRole('button', { name: /Record payment/ }).first().click();
  await page.getByRole('button', { name: /Mark fully paid/ }).click();
  await expect(page.getByText(/No pending udhar/)).toBeVisible();
});

test('rupee rounding reconciles cart, bill and dashboard; CSV matches', async ({ page }) => {
  await gotoApp(page);
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Nearest ₹1' }).click();
  await expect(page.getByText('Rounding saved')).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Onion, ₹30 per kg', exact: true })).toBeVisible();
  await addKg(page, 'Onion, ₹30 per kg', '250g'); // ₹7.50 -> ₹8
  await checkoutCashExact(page);
  await expect(page.getByRole('status')).toContainText('Order #101 saved · ₹8 · CASH');
  await page.getByRole('link', { name: 'Summary' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(page.getByText('Total sales').locator('..').getByText('₹8', { exact: true })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Bills CSV/ }).click(),
  ]);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(c as Buffer);
  const csv = Buffer.concat(chunks).toString('utf-8');
  expect(csv).toContain('101');
  expect(csv).toContain('7.5');
  expect(csv).toContain('0.5');
});

test('print emulation shows only the printable bill', async ({ page }) => {
  await gotoApp(page);
  await addKg(page, 'Onion, ₹30 per kg', '500g');
  await checkoutCashExact(page);
  await expect(page.getByRole('status')).toContainText('Order #101');
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#printable-bill')).toBeVisible();
  await expect(page.locator('#printable-bill')).toContainText('Order #101');
  await expect(page.locator('header')).toBeHidden();
});

test('offline: checkout saves locally with network off (desktop)', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'offline suite runs once on desktop');
  await gotoApp(page);
  await context.setOffline(true);
  await addKg(page, 'Onion, ₹30 per kg', '500g');
  await page.getByRole('button', { name: 'CASH' }).click();
  await page.getByRole('button', { name: 'Exact' }).click();
  await page.getByRole('button', { name: /CONFIRM CASH/ }).click();
  await expect(page.getByRole('status')).toContainText('Order #101 saved');
  await context.setOffline(false);
});
