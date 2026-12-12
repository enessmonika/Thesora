import { test, expect } from '@playwright/test';

const KAPRODI = { id: process.env.PW_KAPRODI_ID, pw: process.env.PW_KAPRODI_PW };
const MHS_A = { id: process.env.PW_MHS_A_ID, pw: process.env.PW_MHS_A_PW };

async function login(page, identifier, password) {
  await page.goto('/login');
  await page.getByLabel('NIM / NIP').fill(identifier);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: /Masuk/i }).click();
}

test('smoke: mahasiswa login and see dosen pembimbing page', async ({ page }) => {
  test.skip(!MHS_A.id || !MHS_A.pw, 'PW_MHS_A_ID/PW_MHS_A_PW required');
  await login(page, MHS_A.id, MHS_A.pw);
  await page.waitForURL('**/mahasiswa**', { timeout: 15000 });
  await page.goto('/mahasiswa/pembimbing');
  await expect(page.getByRole('heading', { name: 'Dosen Pembimbing', exact: true })).toBeVisible({ timeout: 15000 });
  await page.screenshot({ path: 'test-results/smoke-mahasiswa-pembimbing.png', fullPage: true });
});

test('smoke: kaprodi login and see monitoring page', async ({ page }) => {
  test.skip(!KAPRODI.id || !KAPRODI.pw, 'PW_KAPRODI_ID/PW_KAPRODI_PW required');
  await login(page, KAPRODI.id, KAPRODI.pw);
  await page.waitForURL('**/kaprodi**', { timeout: 15000 });
  await page.goto('/kaprodi/penetapan-pembimbing');
  await expect(page.getByRole('heading', { name: 'Monitoring Pembimbing' })).toBeVisible({ timeout: 15000 });
  await page.screenshot({ path: 'test-results/smoke-kaprodi-monitoring.png', fullPage: true });
});
