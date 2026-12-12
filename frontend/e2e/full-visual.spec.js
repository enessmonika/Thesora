import { test, expect } from '@playwright/test';
import fs from 'fs';

// ============================================================
// FULL VISUAL E2E - satu rangkaian eksekusi (tanpa retry)
// Data fixture: thesora_pw_visual (12 mahasiswa + 1 kaprodi)
// ============================================================

const creds = {
  kaprodi: { id: process.env.PW_KAPRODI_ID, pw: process.env.PW_KAPRODI_PW },
  A: { id: process.env.PW_MHS_A_ID, pw: process.env.PW_MHS_A_PW }, // VIS001 Andi Pratama
  B: { id: process.env.PW_MHS_B_ID, pw: process.env.PW_MHS_B_PW }, // VIS002 Budi Santoso
  C: { id: process.env.PW_MHS_C_ID, pw: process.env.PW_MHS_C_PW }, // VIS003 Citra Lestari
  R1: { id: process.env.PW_RACE1_ID, pw: process.env.PW_RACE1_PW }, // VIS010 Joko Susilo
  R2: { id: process.env.PW_RACE2_ID, pw: process.env.PW_RACE2_PW }, // VIS011 Kartika Dewi
  R3: { id: process.env.PW_RACE3_ID, pw: process.env.PW_RACE3_PW }, // VIS012 Lukman Hakim
  E: { id: process.env.PW_FIX_ID, pw: process.env.PW_FIX_PW }, // VIS005 Eko Nugroho
};

const P_RACE = process.env.PW_P1_NAME; // Dr. Sinta Wulandari (1 slot tersisa)
const P_SAFE = process.env.PW_P2_NAME; // Dr. Maya Kusuma
const P_ALT = process.env.PW_P3_NAME; // Dr. Nia Rahmawati
const P_ALT2 = process.env.PW_P4_NAME; // Dr. Agus Salim

const state = { contexts: {}, pages: {}, console: [], raceTimings: [] };

function pause(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function snap(page, name, ms = 0) {
  if (ms) await pause(ms);
  await page.screenshot({ path: `test-results/${name}.png`, fullPage: true });
}

function attachCapture(page, name) {
  page.on('console', (m) => {
    if (m.type() === 'error') state.console.push({ page: name, type: 'console', text: m.text() });
  });
  page.on('pageerror', (e) => state.console.push({ page: name, type: 'pageerror', text: String(e) }));
  page.on('response', (r) => {
    if (r.status() >= 400) state.console.push({ page: name, type: 'http', status: r.status(), url: r.url().replace(/token=[^&]+/, 'token=<redacted>') });
  });
}

async function newPage(browser, key, viewport = { width: 1366, height: 768 }) {
  const ctx = await browser.newContext({ viewport, recordVideo: { dir: 'test-results/videos', size: viewport } });
  const page = await ctx.newPage();
  attachCapture(page, key);
  state.contexts[key] = ctx;
  state.pages[key] = page;
  return page;
}

async function login(page, id, pw, urlPart) {
  await page.goto('/login');
  await pause(3000);
  await page.getByLabel('NIM / NIP').fill(id);
  await pause(2000);
  await page.locator('#password').fill(pw);
  await pause(2000);
  await page.getByRole('button', { name: /Masuk/i }).click();
  await page.waitForURL(`**/${urlPart}**`, { timeout: 25000 });
  await pause(2500);
}

async function pick(page, selectIndex, lecturerName) {
  const sel = page.locator('label:has-text("Pembimbing ' + selectIndex + '") select');
  await expect(sel).toBeEnabled({ timeout: 15000 });
  const val = await sel.locator('option', { hasText: lecturerName }).first().getAttribute('value');
  await sel.selectOption(val);
  await pause(1500);
  return sel;
}

async function submitPair(page, name1, name2, tag = 'pair') {
  await pick(page, 1, name1);
  await pick(page, 2, name2);
  await snap(page, tag);
}

async function gotoPembimbing(page) {
  await page.goto('/mahasiswa/pembimbing');
  await expect(page.getByRole('heading', { name: 'Dosen Pembimbing', exact: true })).toBeVisible({ timeout: 20000 });
  await pause(3000);
}

test.describe.configure({ mode: 'default', timeout: 300_000 });
test.describe('FULL VISUAL E2E THESORA', () => {
  test.skip(!creds.kaprodi.id || !creds.A.id || !creds.R1.id || !P_RACE || !P_SAFE || !P_ALT, 'env creds required');

  test('T1 - Login empat akun (A, B, C, Kaprodi) via UI', async ({ browser }) => {
    for (const [key, urlPart] of [['A', 'mahasiswa'], ['B', 'mahasiswa'], ['C', 'mahasiswa'], ['kaprodi', 'kaprodi']]) {
      const page = await newPage(browser, key);
      await login(page, creds[key].id, creds[key].pw, urlPart);
      await snap(page, `T1-${key}-dashboard`, 2500);
    }
  });

  test('T2 - Mahasiswa A: ajukan judul, pilih dua dosen saat pending, kirim, refresh', async () => {
    const page = state.pages.A;
    const title = 'Sistem Monitoring Bimbingan TA - Visual E2E';
    await page.goto('/mahasiswa/ajukan-judul');
    await expect(page.getByRole('heading', { name: 'Pengajuan Judul' })).toBeVisible({ timeout: 20000 });
    await pause(2500);
    await snap(page, 'T2-01-form-judul');
    await page.getByLabel('Judul Tugas Akhir').fill(title);
    await pause(2000);
    await page.getByLabel('Latar Belakang').fill('Latar belakang pengujian visual E2E Playwright untuk alur otomatis pembimbing.');
    await page.getByLabel('Rumusan Masalah').fill('Bagaimana memastikan alur pengajuan, pemilihan, dan penetapan otomatis konsisten?');
    await pause(2000);
    await snap(page, 'T2-02-form-terisi');
    await page.getByRole('button', { name: 'Kirim Pengajuan' }).click();
    await expect(page.getByText('Pengajuan berhasil dikirim.')).toBeVisible({ timeout: 20000 });
    await snap(page, 'T2-03-judul-terkirim', 2500);

    await gotoPembimbing(page);
    await snap(page, 'T2-04-daftar-dosen-kuota');
    await submitPair(page, P_SAFE, P_ALT, 'T2-05-dua-dosen-dipilih');
    await snap(page, 'T2-05-dua-dosen-dipilih');
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/supervisor-registrations') && r.request().method() === 'POST', { timeout: 30000 }),
      page.getByRole('button', { name: 'Kirim Pendaftaran' }).click(),
    ]);
    console.log('T2_SUBMIT_STATUS=' + resp.status());
    await pause(2500);
    await snap(page, 'T2-06-notifikasi-pilihan');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Dosen Pembimbing', exact: true })).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/menunggu peninjauan|menunggu proses otomatis/i).first()).toBeVisible({ timeout: 20000 });
    await snap(page, 'T2-07-refresh-konsisten', 2500);
  });

  test('T3 - Kaprodi setujui judul A, auto-process, A melihat hasil', async () => {
    const k = state.pages.kaprodi;
    await k.goto('/kaprodi/pengajuan');
    await expect(k.getByRole('heading', { name: 'Peninjauan Pengajuan' })).toBeVisible({ timeout: 20000 });
    await pause(2500);
    await snap(k, 'T3-01-peninjauan-pengajuan');
    const row = k.locator('tr', { hasText: 'Visual E2E' }).first();
    await expect(row).toBeVisible({ timeout: 20000 });
    await row.getByRole('button', { name: 'Detail' }).click();
    await expect(k.getByRole('dialog', { name: 'Detail pengajuan' })).toBeVisible({ timeout: 15000 });
    await pause(2000);
    await snap(k, 'T3-02-modal-detail');
    await k.getByRole('button', { name: 'Terima Judul' }).click();
    await expect(k.getByText('Konfirmasi penerimaan judul')).toBeVisible({ timeout: 10000 });
    await snap(k, 'T3-03-modal-konfirmasi', 2500);
    await k.getByRole('button', { name: 'Ya, Terima Judul' }).click();
    await expect(k.getByText(/Judul diterima/).first()).toBeVisible({ timeout: 25000 });
    await snap(k, 'T3-04-hasil-penerimaan', 4000);

    const a = state.pages.A;
    await gotoPembimbing(a);
    await a.reload();
    await expect(a.getByText(/ditetapkan/i).first()).toBeVisible({ timeout: 25000 });
    await expect(a.getByText(P_SAFE).first()).toBeVisible({ timeout: 15000 });
    await expect(a.getByText(P_ALT).first()).toBeVisible({ timeout: 15000 });
    await expect(a.getByText(/NIP-L03|NIP-L05/).first()).toBeVisible({ timeout: 15000 });
    await snap(a, 'T3-05-A-hasil-penetapan', 5000);
    await a.reload();
    await expect(a.getByText(/ditetapkan/i).first()).toBeVisible({ timeout: 20000 });
    await snap(a, 'T3-06-A-refresh-tetap', 2500);
  });

  test('T4 - Concurrency 3 mahasiswa rebut 1 kuota via UI (Promise.all + timing)', async ({ browser }) => {
    const keys = ['R1', 'R2', 'R3'];
    for (const key of keys) {
      const page = await newPage(browser, key);
      await login(page, creds[key].id, creds[key].pw, 'mahasiswa');
      await gotoPembimbing(page);
      await submitPair(page, P_RACE, P_SAFE, 'T4-'+key+'-dua-dosen-dipilih');
      await snap(page, `T4-${key}-siap`);
    }

    const timings = [];
    for (const key of keys) {
      const page = state.pages[key];
      page.on('request', (req) => {
        if (req.url().includes('/supervisor-registrations') && req.method() === 'POST') timings.push({ name: key, event: 'request', t: Date.now() });
      });
      page.on('response', (res) => {
        if (res.url().includes('/supervisor-registrations') && res.request().method() === 'POST') timings.push({ name: key, event: 'response', t: Date.now(), status: res.status() });
      });
    }

    const fire = (key) => {
      const page = state.pages[key];
      const wait = page.waitForResponse((r) => r.url().includes('/supervisor-registrations') && r.request().method() === 'POST', { timeout: 40000 }).catch(() => null);
      return Promise.all([wait, page.getByRole('button', { name: 'Kirim Pendaftaran' }).click()]);
    };
    const results = await Promise.all(keys.map(fire));
    const statuses = {};
    keys.forEach((key, i) => { statuses[key] = results[i][0] ? results[i][0].status() : 'no-response'; });
    console.log('T4_STATUSES=' + JSON.stringify(statuses));
    console.log('T4_TIMINGS=' + JSON.stringify(timings));
    state.raceTimings = timings;

    const sorted = [...timings].sort((a, b) => a.t - b.t);
    const firstResponse = sorted.find((x) => x.event === 'response');
    const overlapping = sorted.filter((x) => x.event === 'request' && firstResponse && x.t <= firstResponse.t).length;
    console.log('T4_OVERLAPPING_REQUESTS=' + overlapping);
    fs.writeFileSync('test-results/T4-race-timings.json', JSON.stringify({ statuses, timings, overlapping }, null, 2));

    const st = Object.values(statuses);
    expect(st.filter((s) => s === 200 || s === 201).length).toBeLessThanOrEqual(1);
    expect(st.some((s) => s === 200 || s === 201)).toBeTruthy();
    expect(overlapping).toBeGreaterThanOrEqual(2);

    for (const key of keys) {
      await snap(state.pages[key], `T4-${key}-hasil`, 2500);
    }
    // UI harus menampilkan pesan jelas bagi yang gagal dan tetap bisa mencoba lagi.
    let loser = null;
    for (const key of keys) {
      const notice = state.pages[key].locator('[role="status"]').first();
      const txt = (await notice.count()) ? await notice.innerText() : '';
      if (/sibuk|penuh|gagal|tidak dapat|ditolak/i.test(txt)) { loser = key; break; }
    }
    expect(loser, 'harus ada mahasiswa gagal dengan pesan jelas').not.toBeNull();
    await expect(state.pages[loser].locator('[role="status"]').first()).toContainText(/sibuk|penuh|gagal|tidak dapat|ditolak/i);
    await expect(state.pages[loser].getByRole('button', { name: 'Kirim Pendaftaran' })).toBeEnabled();
    await snap(state.pages[loser], `T4-${loser}-pesan-dan-bisa-coba-lagi`, 2500);
  });

  test('T5 - Penggantian dosen oleh mahasiswa perlu_perbaikan', async ({ browser }) => {
    const page = await newPage(browser, 'E');
    await login(page, creds.E.id, creds.E.pw, 'mahasiswa');
    await gotoPembimbing(page);
    await expect(page.getByText(/perlu diperbaiki/i).first()).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(/kuota dosen sudah penuh/i).first()).toBeVisible({ timeout: 20000 });
    await snap(page, 'T5-01-perlu-perbaikan-alasan');

    // Monitoring Kaprodi menampilkan kasus ini sebelum diganti.
    const k = state.pages.kaprodi;
    await k.goto('/kaprodi/penetapan-pembimbing');
    await expect(k.getByRole('heading', { name: 'Monitoring Pembimbing' })).toBeVisible({ timeout: 20000 });
    await pause(2500);
    await snap(k, 'T5-02-monitoring-perlu-pengganti');
    await expect(k.getByText('Eko Nugroho').first()).toBeVisible({ timeout: 15000 });

    // Alternatif dosen tersedia di daftar tabel + select.
    await expect(page.getByText(P_ALT2).first()).toBeVisible({ timeout: 15000 });
    await submitPair(page, P_ALT2, P_ALT, 'T5-03-pengganti-dipilih');
    await snap(page, 'T5-03-pengganti-dipilih');
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/supervisor-registrations') && r.request().method() === 'POST', { timeout: 30000 }),
      page.getByRole('button', { name: 'Kirim Pendaftaran' }).click(),
    ]);
    console.log('T5_RESUBMIT_STATUS=' + resp.status());
    expect([200, 201]).toContain(resp.status());
    await expect(page.getByText(/ditetapkan|disetujui otomatis/i).first()).toBeVisible({ timeout: 20000 });
    await snap(page, 'T5-04-hasil-penetapan', 4000);
    await page.reload();
    await expect(page.getByText(/ditetapkan/i).first()).toBeVisible({ timeout: 20000 });
    await snap(page, 'T5-05-refresh-konsisten', 2500);

    await k.goto('/kaprodi/penetapan-pembimbing');
    await k.getByRole('button', { name: /Ditetapkan otomatis/i }).click();
    await expect(k.getByText('Eko Nugroho').first()).toBeVisible({ timeout: 15000 });
    await snap(k, 'T5-06-monitoring-ditetapkan', 2500);
  });

  test('T6 - Monitoring Kaprodi: kategori menunggu, ditetapkan, perlu pengganti', async () => {
    const k = state.pages.kaprodi;
    await k.goto('/kaprodi/penetapan-pembimbing');
    await expect(k.getByRole('heading', { name: 'Monitoring Pembimbing' })).toBeVisible({ timeout: 20000 });
    await pause(2500);
    await snap(k, 'T6-01-monitoring-default');

    await k.getByRole('button', { name: /Menunggu proses/i }).click();
    await pause(2500);
    await snap(k, 'T6-02-monitoring-menunggu');

    await k.getByRole('button', { name: /Ditetapkan otomatis/i }).click();
    await pause(2500);
    await snap(k, 'T6-03-monitoring-ditetapkan');
    await expect(k.getByText('Andi Pratama').first()).toBeVisible({ timeout: 15000 });

    await k.getByRole('button', { name: /Perlu dosen pengganti/i }).click();
    await pause(2500);
    await snap(k, 'T6-04-monitoring-perlu-pengganti');

    // Tidak ada tombol persetujuan pembimbing manual.
    await expect(k.getByRole('button', { name: /Setujui|Approve|Kembalikan|Return/i })).toHaveCount(0);
    await snap(k, 'T6-05-tanpa-tombol-manual', 2500);
  });

  test('T7 - Responsive desktop 1366x768 dan mobile 390x844', async ({ browser }) => {
    // Desktop: screenshot halaman kunci pada context yang sudah berjalan.
    await snap(state.pages.A, 'T7-01-desktop-pembimbing-A', 0);
    await snap(state.pages.kaprodi, 'T7-02-desktop-monitoring', 0);

    // Mobile mahasiswa
    const m = await newPage(browser, 'mobileMhs', { width: 390, height: 844 });
    await m.goto('/login');
    await pause(2500);
    await snap(m, 'T7-03-mobile-login');
    await m.getByLabel('NIM / NIP').fill(creds.B.id);
    await m.locator('#password').fill(creds.B.pw);
    await pause(2000);
    await m.getByRole('button', { name: /Masuk/i }).click();
    await m.waitForURL('**/mahasiswa**', { timeout: 25000 });
    await pause(2500);
    await snap(m, 'T7-04-mobile-dashboard');
    await m.goto('/mahasiswa/ajukan-judul');
    await pause(2500);
    await snap(m, 'T7-05-mobile-pengajuan');
    await m.goto('/mahasiswa/pembimbing');
    await expect(m.getByRole('heading', { name: 'Dosen Pembimbing', exact: true })).toBeVisible({ timeout: 20000 });
    await pause(2500);
    await snap(m, 'T7-06-mobile-pembimbing');
    await m.getByRole('button', { name: 'Buka notifikasi' }).first().click().catch(() => {});
    await pause(2500);
    await snap(m, 'T7-07-mobile-notifikasi');

    // Mobile kaprodi
    const mk = await newPage(browser, 'mobileKaprodi', { width: 390, height: 844 });
    await mk.goto('/login');
    await pause(2500);
    await mk.getByLabel('NIM / NIP').fill(creds.kaprodi.id);
    await mk.locator('#password').fill(creds.kaprodi.pw);
    await mk.getByRole('button', { name: /Masuk/i }).click();
    await mk.waitForURL('**/kaprodi**', { timeout: 25000 });
    await pause(2500);
    await mk.goto('/kaprodi/penetapan-pembimbing');
    await expect(mk.getByRole('heading', { name: 'Monitoring Pembimbing' })).toBeVisible({ timeout: 20000 });
    await pause(2500);
    await snap(mk, 'T7-08-mobile-kaprodi-monitoring');
  });

  test('T8 - Pemeriksaan akhir UI: console errors dan ringkasan', async () => {
    fs.writeFileSync('test-results/T8-console-log.json', JSON.stringify(state.console, null, 2));
    fs.writeFileSync('test-results/T8-race-timings.json', JSON.stringify(state.raceTimings, null, 2));
    const unexpected = state.console.filter((e) => {
      const t = e.url || e.text || '';
      if (/academic-card-images/.test(t)) return false;
      if (e.type === 'http' && [409, 503].includes(e.status)) return false;
      if (e.type === 'console' && /Failed to load resource/.test(t)) return false;
      return true;
    });
    console.log('T8_UNEXPECTED_CONSOLE=' + JSON.stringify(unexpected));
    expect(unexpected).toEqual([]);
  });

  test.afterAll(async () => {
    for (const ctx of Object.values(state.contexts)) await ctx.close().catch(() => {});
  });
});

