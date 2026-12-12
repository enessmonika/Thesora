import { test, expect } from '@playwright/test';
import fs from 'fs';

const users = {
  kaprodi: { id: process.env.PW_KAPRODI_ID, pw: process.env.PW_KAPRODI_PW },
  mhsA: { id: process.env.PW_MHS_A_ID, pw: process.env.PW_MHS_A_PW },
  mhsB: { id: process.env.PW_MHS_B_ID, pw: process.env.PW_MHS_B_PW },
  mhsC: { id: process.env.PW_MHS_C_ID, pw: process.env.PW_MHS_C_PW },
};
const P1 = process.env.PW_P1_NAME; // dosen dengan 1 slot tersisa (target race)
const P2 = process.env.PW_P2_NAME; // dosen aman
const P3 = process.env.PW_P3_NAME; // dosen pengganti

const consoleLog = [];
function attachConsoleCapture(page, name) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleLog.push({ page: name, type: 'console', text: msg.text() });
  });
  page.on('pageerror', (err) => consoleLog.push({ page: name, type: 'pageerror', text: String(err) }));
  page.on('response', (res) => {
    if (res.status() >= 400) consoleLog.push({ page: name, type: 'http', status: res.status(), url: res.url().replace(/token=[^&]+/, 'token=<redacted>') });
  });
}

async function snap(page, name) {
  await page.screenshot({ path: `test-results/${name}.png`, fullPage: true });
}
async function login(page, identifier, password) {
  await page.goto('/login');
  await page.getByLabel('NIM / NIP').fill(identifier);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: /Masuk/i }).click();
}
async function loginAs(page, roleKey, urlPart) {
  const u = users[roleKey];
  await login(page, u.id, u.pw);
  await page.waitForURL(`**/${urlPart}**`, { timeout: 20000 });
}
async function createSubmission(page, title) {
  await page.goto('/mahasiswa/ajukan-judul');
  await expect(page.getByRole('heading', { name: /Pengajuan Judul/i })).toBeVisible({ timeout: 15000 });
  await page.getByLabel('Judul Tugas Akhir').fill(title);
  await page.getByLabel('Latar Belakang').fill('Latar belakang uji E2E concurrency Playwright.');
  await page.getByLabel('Rumusan Masalah').fill('Bagaimana hasil penetapan pembimbing saat kuota diperebutkan bersamaan?');
  await page.getByRole('button', { name: /Kirim Pengajuan/i }).click();
  await expect(page.getByText('Pengajuan berhasil dikirim.')).toBeVisible({ timeout: 15000 });
}
async function acceptTitle(page, title) {
  await page.goto('/kaprodi/pengajuan');
  await expect(page.getByRole('heading', { name: 'Peninjauan Pengajuan' })).toBeVisible({ timeout: 15000 });
  const row = page.locator('tr', { hasText: title }).first();
  await expect(row).toBeVisible({ timeout: 15000 });
  await row.getByRole('button', { name: 'Detail' }).click();
  await expect(page.getByRole('dialog', { name: 'Detail pengajuan' })).toBeVisible({ timeout: 10000 });
  await page.getByRole('button', { name: 'Terima Judul' }).click();
  await expect(page.getByText(/Konfirmasi penerimaan judul/i)).toBeVisible({ timeout: 10000 });
  await snap(page, `K-konfirmasi-${title.replace(/[^a-z0-9]+/gi, '-').slice(0, 20)}`);
  await page.getByRole('button', { name: 'Ya, Terima Judul' }).click();
  await expect(page.getByText(/Judul diterima/i).first()).toBeVisible({ timeout: 20000 });
}
async function gotoPembimbing(page) {
  await page.goto('/mahasiswa/pembimbing');
  await expect(page.getByRole('heading', { name: 'Dosen Pembimbing', exact: true })).toBeVisible({ timeout: 15000 });
}
async function selectPair(page, name1, name2) {
  const p1Sel = page.locator('label:has-text("Pembimbing 1") select');
  const p2Sel = page.locator('label:has-text("Pembimbing 2") select');
  await expect(p1Sel).toBeEnabled({ timeout: 15000 });
  const v1 = await p1Sel.locator('option', { hasText: name1 }).first().getAttribute('value');
  const v2 = await p2Sel.locator('option', { hasText: name2 }).first().getAttribute('value');
  await p1Sel.selectOption(v1);
  await p2Sel.selectOption(v2);
}

test.describe.serial('RACE + REPLACEMENT E2E (real UI, isolated DB)', () => {
  test.skip(!users.kaprodi.id || !users.mhsA.id || !users.mhsB.id || !users.mhsC.id || !P1 || !P2 || !P3, 'env creds required');

  const pages = {};
  const contexts = {};
  const submissions = {};

  test('Persiapan: A/B/C buat pengajuan judul, Kaprodi terima ketiganya (via UI)', async ({ browser }) => {
    for (const [key, role] of [['A', 'mhsA'], ['B', 'mhsB'], ['C', 'mhsC']]) {
      contexts[key] = await browser.newContext({ viewport: { width: 1366, height: 768 }, recordVideo: { dir: 'test-results/videos', size: { width: 1366, height: 768 } } });
      pages[key] = await contexts[key].newPage();
      attachConsoleCapture(pages[key], `mhs${key}`);
      await loginAs(pages[key], role, 'mahasiswa');
      const title = `Judul ${key} - Race Concurrency`;
      submissions[key] = title;
      await createSubmission(pages[key], title);
      await snap(pages[key], `RACE-${key}-judul-terkirim`);
    }

    contexts.K = await browser.newContext({ viewport: { width: 1366, height: 768 }, recordVideo: { dir: 'test-results/videos', size: { width: 1366, height: 768 } } });
    pages.K = await contexts.K.newPage();
    attachConsoleCapture(pages.K, 'kaprodi');
    await loginAs(pages.K, 'kaprodi', 'kaprodi');
    for (const key of ['A', 'B', 'C']) {
      await acceptTitle(pages.K, submissions[key]);
    }
    await snap(pages.K, 'RACE-K-setelah-terima-3-judul');
  });

  test('Concurrency UI: 3 mahasiswa submit bersamaan rebut 1 slot (Promise.all + timing)', async () => {
    const names = ['A', 'B', 'C'];
    for (const key of names) {
      await gotoPembimbing(pages[key]);
      await selectPair(pages[key], P1, P2);
      await snap(pages[key], `RACE-${key}-siap`);
    }

    const timings = [];
    for (const key of names) {
      const page = pages[key];
      page.on('request', (req) => {
        if (req.url().includes('/supervisor-registrations') && req.method() === 'POST') timings.push({ name: key, event: 'request', t: Date.now() });
      });
      page.on('response', (res) => {
        if (res.url().includes('/supervisor-registrations') && res.request().method() === 'POST') timings.push({ name: key, event: 'response', t: Date.now(), status: res.status() });
      });
    }

    const clickAndWait = (key) => {
      const page = pages[key];
      const wait = page.waitForResponse((r) => r.url().includes('/supervisor-registrations') && r.request().method() === 'POST', { timeout: 30000 }).catch(() => null);
      return Promise.all([wait, page.getByRole('button', { name: /Kirim Pendaftaran/i }).click()]);
    };
    const results = await Promise.all(names.map((key) => clickAndWait(key)));
    const statuses = {};
    names.forEach((key, i) => { statuses[key] = results[i][0] ? results[i][0].status() : 'no-response'; });
    console.log('RACE3_STATUSES=' + JSON.stringify(statuses));
    console.log('RACE3_TIMINGS=' + JSON.stringify(timings));

    // Bukti overlap: minimal dua request berstatus 'request' sebelum response pertama.
    const sorted = [...timings].sort((a, b) => a.t - b.t);
    const firstResponse = sorted.find((x) => x.event === 'response');
    const requestsBeforeFirstResponse = sorted.filter((x) => x.event === 'request' && firstResponse && x.t <= firstResponse.t).length;
    console.log('RACE3_REQUESTS_BEFORE_FIRST_RESPONSE=' + requestsBeforeFirstResponse);
    expect(requestsBeforeFirstResponse).toBeGreaterThanOrEqual(2);

    for (const key of names) await snap(pages[key], `RACE3-${key}-hasil`);
    fs.writeFileSync('test-results/race3-timings.json', JSON.stringify({ statuses, timings, requestsBeforeFirstResponse }, null, 2));

    // minimal satu sukses, minimal satu gagal
    const st = Object.values(statuses);
    expect(st.some((s) => s === 200 || s === 201)).toBeTruthy();
    expect(st.some((s) => s === 409 || s === 503)).toBeTruthy();
  });

  test('Penggantian dosen: yang gagal melihat pesan, memilih alternatif, kirim ulang, refresh konsisten', async () => {
    // pilih mahasiswa yang gagal (bukan 2xx)
    const failedKey = ['A', 'B', 'C'].find((k) => {
      const page = pages[k];
      return page;
    });
    // tentukan dari isi halaman: cari yang masih menampilkan notice error
    let loser = null;
    for (const key of ['A', 'B', 'C']) {
      const notice = pages[key].locator('[role="status"]');
      const txt = (await notice.count()) ? await notice.first().innerText() : '';
      if (/sibuk|penuh|gagal|tidak dapat|ditolak/i.test(txt)) { loser = key; break; }
    }
    expect(loser, 'harus ada mahasiswa yang gagal').not.toBeNull();
    console.log('RACE3_LOSER=' + loser + ' failedKey=' + failedKey);

    const page = pages[loser];
    // Pesan kegagalan tampil (503 lock contention atau 409 kuota penuh)
    await expect(page.locator('[role="status"]').first()).toContainText(/sibuk|penuh|gagal|tidak dapat|ditolak/i, { timeout: 10000 });
    await snap(page, `REPLACE-${loser}-pesan-gagal`);

    // Muat ulang agar daftar kuota terbaru, lalu pilih alternatif
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Dosen Pembimbing', exact: true })).toBeVisible({ timeout: 15000 });
    await snap(page, `REPLACE-${loser}-setelah-refresh-kegagalan`);

    await selectPair(page, P3, P2);
    await snap(page, `REPLACE-${loser}-alternatif-dipilih`);
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/supervisor-registrations') && r.request().method() === 'POST', { timeout: 30000 }),
      page.getByRole('button', { name: /Kirim Pendaftaran/i }).click(),
    ]);
    console.log('REPLACE_STATUS=' + resp.status());
    expect([200, 201]).toContain(resp.status());
    await expect(page.getByText(/disetujui otomatis|ditetapkan/i).first()).toBeVisible({ timeout: 15000 });
    await snap(page, `REPLACE-${loser}-berhasil`);

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Dosen Pembimbing', exact: true })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/ditetapkan/i).first()).toBeVisible({ timeout: 15000 });
    await snap(page, `REPLACE-${loser}-refresh-tetap-ditetapkan`);

    // Kaprodi monitoring: hasil otomatis terlihat
    await pages.K.goto('/kaprodi/penetapan-pembimbing');
    await expect(pages.K.getByRole('heading', { name: 'Monitoring Pembimbing' })).toBeVisible({ timeout: 15000 });
    await pages.K.getByRole('button', { name: /Ditetapkan otomatis/i }).click();
    await expect(pages.K.getByText(/Race Concurrency/i).first()).toBeVisible({ timeout: 15000 });
    await snap(pages.K, 'REPLACE-K-monitoring-ditetapkan');

    // Tidak ada tombol approve/return manual di UI
    await expect(pages.K.getByRole('button', { name: /Setujui|Approve|Kembalikan|Return/i })).toHaveCount(0);
  });

  test.afterAll(async () => {
    fs.writeFileSync('test-results/console-log.json', JSON.stringify(consoleLog, null, 2));
    for (const ctx of Object.values(contexts)) await ctx.close().catch(() => {});
  });
});

