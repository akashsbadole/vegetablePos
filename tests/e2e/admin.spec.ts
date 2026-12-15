import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers';

async function gotoPos(page: Page) {
  await login(page, '/');
  await expect(page.getByRole('button', { name: 'Onion, ₹30 per kg', exact: true })).toBeVisible({ timeout: 30_000 });
}

test('shell navigation reaches dashboard, products and settings', async ({ page }) => {
  await gotoPos(page);
  await page.getByRole('link', { name: /Dashboard/ }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(page.getByText('Total sales')).toBeVisible();
  await page.getByRole('link', { name: /Products/ }).click();
  await expect(page.getByRole('heading', { name: 'Products' })).toBeVisible();
  await page.getByRole('link', { name: /Settings/ }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await page.getByRole('link', { name: /Counter/ }).click();
  await expect(page.getByRole('button', { name: 'Onion, ₹30 per kg', exact: true })).toBeVisible();
});

test('products: search by SKU, deactivate hides from counter', async ({ page }) => {
  await login(page, '/products');
  await page.getByLabel(/Search products/).fill('ONION-500G');
  await expect(page.getByText('ONION-500G')).toBeVisible();
  await page.getByRole('button', { name: 'Deactivate Onion 500g' }).click();
  await expect(page.getByText('deactivated')).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Onion, 500g pack/ })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Onion, ₹30 per kg', exact: true })).toBeVisible();
});

test('csv import: preview creates, updates price, skips bad rows; re-import idempotent', async ({ page }) => {
  await login(page, '/products');
  await expect(page.getByRole('heading', { name: 'Products' })).toBeVisible();
  const csv = [
    'name,sku,category,unit,price,stock',
    'Test Tomato,TEST-TOMATO,Daily Staples,kg,44,2',
    'Onion,ONION,Daily Staples,kg,31,',
    'Bad Row,BAD-ROW,Nope,kg,10,',
    'No Price,NO-PRICE,Roots,kg,,',
  ].join('\n');
  await page.getByLabel(/Import products CSV file/).setInputFiles({ name: 'products.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByRole('dialog', { name: 'CSV import preview' })).toBeVisible();
  await expect(page.getByText(/1 new · 1 update/)).toBeVisible();
  await expect(page.getByText(/2 row\(s\) skipped/)).toBeVisible();
  await page.getByRole('button', { name: 'Confirm import' }).click();
  await expect(page.getByText(/Import done: 1 created, 1 updated/)).toBeVisible();

  // counter reflects the update + new product (search finds it)
  await page.goto('/');
  await page.getByLabel(/Search vegetable/).fill('TEST-TOMATO');
  await expect(page.getByRole('button', { name: /Test Tomato/ })).toBeVisible();
  await page.getByLabel(/Search vegetable/).fill('onion');
  await expect(page.getByRole('button', { name: 'Onion, ₹31 per kg', exact: true })).toBeVisible();

  // importing the same file again creates nothing
  await page.goto('/products');
  await page.getByLabel(/Import products CSV file/).setInputFiles({ name: 'products.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.getByText(/0 new · 2 updates/)).toBeVisible();
  await page.getByRole('button', { name: /Close import preview/ }).click();
});

test('tracked stock decrements at checkout and low-stock shows on products', async ({ page }) => {
  await login(page, '/products');
  await page.getByLabel(/Search products/).fill('TEST-STOCK');
  const csv = 'name,sku,category,unit,price,stock\nStock Tomato,TEST-STOCK,Daily Staples,kg,40,0.4\n';
  await page.getByLabel(/Import products CSV file/).setInputFiles({ name: 'stock.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.getByRole('button', { name: 'Confirm import' }).click();
  await expect(page.getByText(/Import done: 1 created/)).toBeVisible();

  await page.goto('/');
  await page.getByRole('button', { name: /Stock Tomato, ₹40 per kg/ }).click();
  await page.getByRole('button', { name: '500g', exact: true }).click();
  await page.getByRole('button', { name: 'CASH' }).click();
  await page.getByRole('button', { name: 'Exact' }).click();
  await page.getByRole('button', { name: /CONFIRM CASH/ }).click();
  await expect(page.getByRole('status')).toContainText('Order #101');

  await page.goto('/products?filter=low');
  await page.getByLabel(/Search products/).fill('TEST-STOCK');
  await expect(page.getByText('-100 g')).toBeVisible(); // 400g opening - 500g sold
});

test('dashboard reflects counter sales in KPIs, chart and recent activity', async ({ page }) => {
  await gotoPos(page);
  await page.getByRole('button', { name: 'Onion, ₹30 per kg', exact: true }).click();
  await page.getByRole('button', { name: '500g', exact: true }).click();
  await page.getByRole('button', { name: 'CASH' }).click();
  await page.getByRole('button', { name: 'Exact' }).click();
  await page.getByRole('button', { name: /CONFIRM CASH/ }).click();
  await expect(page.getByRole('status')).toContainText('Order #101');

  await page.goto('/dashboard');
  await expect(page.getByText('Total sales').locator('..').getByText('₹15', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: /Sales by day/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /Payment split/ })).toBeVisible();
  await page.getByRole('button', { name: /Bill #101/ }).click();
  await expect(page.getByTestId('bill-detail')).toContainText('TOTAL: ₹15');
});

test('settings save persists across reload', async ({ page }) => {
  await login(page, '/settings');
  await page.getByLabel(/Shop name/).fill('Test Sabzi Bhandar');
  await page.getByRole('button', { name: 'Save shop settings' }).click();
  await expect(page.getByText('Shop settings saved')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(/Shop name/)).toHaveValue('Test Sabzi Bhandar');
});

test('staff can use counter but cannot open owner-only products/settings', async ({ page }) => {
  await login(page, '/', 'staff@local', 'staff1234');
  await expect(page.getByRole('button', { name: 'Onion, ₹30 per kg', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Products/ })).toBeHidden();
  await expect(page.getByRole('link', { name: /Settings/ })).toBeHidden();
  await page.goto('/products');
  await expect(page.getByRole('button', { name: 'Onion, ₹30 per kg', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByPlaceholder(/owner@yourshop/)).toBeVisible();
});
