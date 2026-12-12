import { test, expect } from '@playwright/test';

const MHS = { id: process.env.PW_MHS_B_ID, pw: process.env.PW_MHS_B_PW };
const KAP = { id: process.env.PW_KAPRODI_ID, pw: process.env.PW_KAPRODI_PW };

const httpErrors = [];
const consoleErrors = [];

function capture(page) {
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  page.on('response', (r) => { if (r.status() >= 400) httpErrors.push({ status: r.status(), url: r.url() }); });
}

async function login(page, id, pw, urlPart) {
  await page.goto('/login');
  await page.getByLabel('NIM / NIP').fill(id);
  await page.locator('#password').fill(pw);
  await page.getByRole('button', { name: /Masuk/i }).click();
  await page.waitForURL(`**/${urlPart}**`, { timeout: 25000 });
}

test.describe('Single-server integration (FastAPI menyajikan SPA + API satu origin)', () => {
  test.skip(!MHS.id || !KAP.id, 'env creds required');

  test('Login mahasiswa, dashboard, halaman pembimbing, refresh/direct URL', async ({ page }) => {
    capture(page);
    await login(page, MHS.id, MHS.pw, 'mahasiswa');
    await expect(page.getByRole('heading', { name: 'Dashboard' }).first()).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: 'test-results/S1-mahasiswa-dashboard.png', fullPage: true });

    // Navigasi lewat sidebar (React Router, bukan hard reload)
    await page.getByRole('link', { name: 'Dosen Pembimbing', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Dosen Pembimbing', exact: true })).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: 'test-results/S2-mahasiswa-pembimbing.png', fullPage: true });

    // Refresh pada URL dalam (SPA fallback server)
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Dosen Pembimbing', exact: true })).toBeVisible({ timeout: 20000 });

    // Direct URL (buka langsung, bukan hasil navigasi)
    await page.goto('/mahasiswa/ajukan-judul');
    await expect(page.getByRole('heading', { name: 'Pengajuan Judul' })).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: 'test-results/S3-mahasiswa-pengajuan-direct.png', fullPage: true });

    // API same-origin merespons dengan token sesi nyata (tanpa menampilkan token)
    const token = await page.evaluate(() => sessionStorage.getItem('thesora.auth.token'));
    const me = await page.request.get('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } });
    expect(me.status()).toBe(200);
  });

  test('Login Kaprodi, peninjauan judul, monitoring pembimbing, refresh', async ({ page }) => {
    capture(page);
    await login(page, KAP.id, KAP.pw, 'kaprodi');
    await page.screenshot({ path: 'test-results/S4-kaprodi-dashboard.png', fullPage: true });

    await page.getByRole('link', { name: 'Peninjauan Pengajuan' }).click();
    await expect(page.getByRole('heading', { name: 'Peninjauan Pengajuan' })).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: 'test-results/S5-kaprodi-peninjauan.png', fullPage: true });

    // Buka detail (read-only) lalu tutup
    const detailButton = page.getByRole('button', { name: 'Detail' }).first();
    if (await detailButton.count()) {
      await detailButton.click();
      await expect(page.getByRole('dialog', { name: 'Detail pengajuan' })).toBeVisible({ timeout: 15000 });
      await page.screenshot({ path: 'test-results/S6-kaprodi-detail-modal.png', fullPage: true });
      await page.getByRole('button', { name: 'Tutup' }).click();
    }

    await page.getByRole('link', { name: 'Monitoring Pembimbing' }).click();
    await expect(page.getByRole('heading', { name: 'Monitoring Pembimbing' })).toBeVisible({ timeout: 20000 });
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Monitoring Pembimbing' })).toBeVisible({ timeout: 20000 });
    await page.screenshot({ path: 'test-results/S7-kaprodi-monitoring-refresh.png', fullPage: true });
  });

  test('Route guard & API/asset checks pada satu origin', async ({ page, request }) => {
    capture(page);
    // Belum login -> diarahkan ke /login
    await page.goto('/mahasiswa/pembimbing');
    await page.waitForURL('**/login**', { timeout: 20000 });

    // API publik/health
    const health = await request.get('/health');
    expect(health.status()).toBe(200);
    const apiRoot = await request.get('/api');
    expect(apiRoot.status()).toBe(200);
    const unknown = await request.get('/api/this-endpoint-does-not-exist');
    expect(unknown.status()).toBe(404);
    expect(unknown.headers()['content-type']).toContain('application/json');

    // Docs tetap tersedia
    const docs = await request.get('/docs');
    expect(docs.status()).toBe(200);
  });

  test.afterAll(async () => {
    const apiNoise = /\/api\/(mahasiswa\/(supervisor-selection|supervisor-assignment)|academic-card-images)/;
    const badAssets = httpErrors.filter((e) => /\/assets\//.test(e.url) && e.status === 404);
    const serverErrors = httpErrors.filter((e) => e.status >= 500);
    const unexpectedApi404 = httpErrors.filter((e) => e.status === 404 && e.url.includes('/api/') && !apiNoise.test(e.url));
    console.log('HTTP_ERRORS=' + JSON.stringify(httpErrors));
    console.log('CONSOLE_ERRORS=' + JSON.stringify(consoleErrors));
    expect(badAssets).toEqual([]);
    expect(serverErrors).toEqual([]);
    expect(unexpectedApi404).toEqual([]);
  });
});
