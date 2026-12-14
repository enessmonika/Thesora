import { chromium } from 'playwright'
import fs from 'node:fs'

const BASE = 'http://127.0.0.1:8000'
const OUT = 'e2e-evidence/quota-website'

function launchOptions() {
  return process.env.PW_CHANNEL === 'chromium' ? {} : { channel: 'msedge' }
}

const browser = await chromium.launch(launchOptions())
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await context.newPage()
const httpErrors = []
page.on('response', (r) => {
  if (r.status() >= 400) httpErrors.push({ status: r.status(), url: r.url() })
})

const result = { base: BASE, student: '2022001003 (Dimas Kurniawan)', httpErrors, steps: [] }

await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
await page.fill('#identifier', '2022001003')
await page.fill('#password', '20031204')
await page.getByRole('button', { name: /Masuk/i }).click()
await page.waitForURL('**/mahasiswa**', { timeout: 30000 })
result.steps.push({ step: 'login', ok: true, url: page.url() })

await page.goto(`${BASE}/mahasiswa/pembimbing`, { waitUntil: 'networkidle' })
await page.getByRole('heading', { name: 'Dosen Pembimbing', exact: true }).waitFor({ timeout: 30000 })
await page.locator('table').waitFor({ timeout: 30000 })

result.rows = await page.$$eval('table tbody tr', (trs) => trs.map((tr) => tr.innerText.replace(/\s+/g, ' ').trim()))
result.selectOptions = await page.$$eval('select option', (opts) => opts.map((o) => ({ text: o.textContent.trim(), disabled: o.disabled })))
result.formState = {
  p1_disabled: await page.$eval('select >> nth=0', (s) => s.disabled),
  p2_disabled: await page.$eval('select >> nth=1', (s) => s.disabled),
  submit_disabled: await page.$eval('button[type=submit]', (b) => b.disabled),
  note: 'Form nonaktif karena Dimas belum memiliki judul yang diterima; tidak ada submit/data diubah.',
}
result.pairRule = {
  a_full_option_disabled: result.selectOptions.some((o) => /Nurdin/.test(o.text) && o.disabled),
  b_full_option_disabled: result.selectOptions.some((o) => /Maya Lestari/.test(o.text) && o.disabled),
  c_available_option_enabled: result.selectOptions.some((o) => /Siti Rahmawati/.test(o.text) && !o.disabled),
  d_available_option_enabled: result.selectOptions.some((o) => /Andi Pratama/.test(o.text) && !o.disabled),
  ui_rule_same_lecturer_disabled: 'option P2 disabled jika sama dengan P1 (DosenPembimbingPage.jsx)',
}
result.pageText = (await page.locator('main').innerText()).replace(/\s+/g, ' ').trim()

await page.screenshot({ path: `${OUT}/mahasiswa-daftar-dosen.png`, fullPage: true })
result.screenshot = `${OUT}/mahasiswa-daftar-dosen.png`

fs.writeFileSync(`${OUT}/mahasiswa-page-evidence.json`, JSON.stringify(result, null, 2), 'utf8')
console.log(JSON.stringify({ url: page.url(), rows: result.rows, selectOptions: result.selectOptions, httpErrors }, null, 2))
await browser.close()
