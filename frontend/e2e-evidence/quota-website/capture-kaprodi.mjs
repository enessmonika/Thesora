import { chromium } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const BASE = 'http://127.0.0.1:8000'
const OUT = 'e2e-evidence/quota-website'
const PW_FILE = path.join(os.tmpdir(), 'thesora_kaprodi_pw.txt')

const password = fs.readFileSync(PW_FILE, 'utf8').replace(/\r?\n$/, '')
const launchOptions = process.env.PW_CHANNEL === 'chromium' ? {} : { channel: 'msedge' }

const browser = await chromium.launch(launchOptions)
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await context.newPage()
const httpErrors = []
page.on('response', (r) => {
  if (r.status() >= 400) httpErrors.push({ status: r.status(), url: r.url() })
})

const result = { base: BASE, kaprodi: '198501012026011001', httpErrors, steps: [] }

try {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.fill('#identifier', '198501012026011001')
  await page.fill('#password', password)
  await page.getByRole('button', { name: /Masuk/i }).click()
  await page.waitForURL('**/kaprodi**', { timeout: 30000 })
  result.steps.push({ step: 'login', ok: true, url: page.url() })

  // --- Monitoring Pembimbing: tab Ditetapkan otomatis (9 penugasan) ---
  await page.goto(`${BASE}/kaprodi/penetapan-pembimbing`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: 'Monitoring Pembimbing', exact: true }).waitFor({ timeout: 30000 })
  await page.getByRole('button', { name: /Ditetapkan otomatis/i }).click()
  await page.waitForFunction(() => document.querySelectorAll('table tbody tr').length === 9, null, { timeout: 30000 })

  result.monitoring = {
    cards: await page.$$eval('main button', (btns) =>
      btns
        .map((b) => b.innerText.replace(/\s+/g, ' ').trim())
        .filter((t) => /Perlu dosen pengganti|Ditetapkan otomatis|Menunggu proses/i.test(t)),
    ),
    rows: await page.$$eval('table tbody tr', (trs) => trs.map((tr) => tr.innerText.replace(/\s+/g, ' ').trim())),
  }
  await page.screenshot({ path: `${OUT}/kaprodi-monitoring-pembimbing.png`, fullPage: true })
  result.screenshots = { monitoring: `${OUT}/kaprodi-monitoring-pembimbing.png` }

  // --- Data Dosen: tabel kuota 4 dosen ---
  await page.goto(`${BASE}/kaprodi/dosen`, { waitUntil: 'networkidle' })
  await page.getByRole('heading', { name: 'Data Dosen', exact: true }).waitFor({ timeout: 30000 })
  await page.waitForFunction(() => {
    const rows = document.querySelectorAll('table tbody tr')
    return rows.length === 4 && !document.body.innerText.includes('Memuat data')
  }, null, { timeout: 30000 })

  result.dataDosen = {
    headers: await page.$$eval('table thead th', (ths) => ths.map((th) => th.innerText.replace(/\s+/g, ' ').trim())),
    rows: await page.$$eval('table tbody tr', (trs) => trs.map((tr) => tr.innerText.replace(/\s+/g, ' ').trim())),
  }
  await page.screenshot({ path: `${OUT}/kaprodi-data-dosen-kuota.png`, fullPage: true })
  result.screenshots.dataDosen = `${OUT}/kaprodi-data-dosen-kuota.png`

  fs.writeFileSync(`${OUT}/kaprodi-page-evidence.json`, JSON.stringify(result, null, 2), 'utf8')
  console.log(JSON.stringify({ monitoring: result.monitoring, dataDosen: result.dataDosen, httpErrors }, null, 2))
} finally {
  await browser.close()
  if (fs.existsSync(PW_FILE)) fs.unlinkSync(PW_FILE)
}
