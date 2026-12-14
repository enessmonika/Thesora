// Read-only UI validation after the single API concurrency simulation.
// Logs in as the 3 test students in separate browser contexts.
// DOES NOT click the submission button and DOES NOT resubmit anything.
import { chromium } from 'playwright'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const BASE = 'http://127.0.0.1:8000'
const OUT = 'e2e-evidence/hard-problem'
const CREDS_FILE = process.env.THESORA_CREDS_FILE || path.join(os.tmpdir(), 'thesora_hard_student_creds.json')
const creds = JSON.parse(fs.readFileSync(CREDS_FILE, 'utf8'))

const STUDENTS = [
  { number: '2024001001', name: 'Dewi Anggraini', role: 'winner', slug: 'dewi-winner' },
  { number: '2022001003', name: 'Dimas Kurniawan', role: 'loser', slug: 'dimas-loser' },
  { number: '2024001003', name: 'Intan Permata Sari', role: 'loser', slug: 'intan-loser' },
]

const launchOptions = process.env.PW_CHANNEL === 'chromium' ? {} : { channel: 'msedge' }
const browser = await chromium.launch(launchOptions)
const result = {
  base: BASE,
  mode: 'read-only post-simulation UI validation',
  concurrency_submitted_via: 'API E2E (not UI)',
  ui_resubmission_performed: false,
  warning: 'Password dan JWT tidak disimpan di bukti.',
  students: [],
}

async function snapshot(page) {
  const pageText = (await page.locator('main').innerText()).replace(/\s+/g, ' ').trim()
  return {
    url: page.url(),
    page_text: pageText,
    assignment_section_text: (
      await page.locator('section').filter({ hasText: 'Status pendaftaran Anda' }).innerText()
    ).replace(/\s+/g, ' ').trim(),
    lecturer_rows: await page.$$eval('table tbody tr', (trs) =>
      trs.map((tr) => tr.innerText.replace(/\s+/g, ' ').trim()),
    ),
    select_options: await page.$$eval('select option', (opts) =>
      opts.map((o) => ({ text: o.textContent.trim(), disabled: o.disabled })),
    ),
    form_state: {
      p1_disabled: await page.$eval('select >> nth=0', (s) => s.disabled),
      p2_disabled: await page.$eval('select >> nth=1', (s) => s.disabled),
      submit_disabled: await page.$eval('button[type=submit]', (b) => b.disabled),
    },
  }
}

for (const student of STUDENTS) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  const page = await context.newPage()
  const httpErrors = []
  page.on('response', (r) => {
    if (r.status() >= 400) httpErrors.push({ status: r.status(), url: r.url(), method: r.request().method() })
  })

  const entry = {
    student_number: student.number,
    student_name: student.name,
    expected_role: student.role,
    http_errors: httpErrors,
    steps: [],
  }

  try {
    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
    await page.fill('#identifier', student.number)
    await page.fill('#password', creds[student.number])
    await page.getByRole('button', { name: /Masuk/i }).click()
    await page.waitForURL('**/mahasiswa**', { timeout: 30000 })
    entry.steps.push({ step: 'login', ok: true, url: page.url() })

    await page.goto(`${BASE}/mahasiswa/pembimbing`, { waitUntil: 'networkidle' })
    await page.getByRole('heading', { name: 'Dosen Pembimbing', exact: true }).waitFor({ timeout: 30000 })
    await page.locator('table').waitFor({ timeout: 30000 })
    await page.waitForFunction(
      () => {
        const rows = document.querySelectorAll('table tbody tr')
        const text = document.body.innerText
        return rows.length === 4 && !text.includes('Memuat status...')
      },
      null,
      { timeout: 30000 },
    )
    if (student.role === 'winner') {
      await page.waitForFunction(() => document.body.innerText.includes('ditetapkan'), null, { timeout: 30000 })
    } else {
      await page.waitForFunction(() => document.body.innerText.includes('diterima'), null, { timeout: 30000 })
    }

    entry.initial = await snapshot(page)
    const shot = `${OUT}/ui-${student.slug}.png`
    await page.screenshot({ path: shot, fullPage: true })
    entry.screenshot = shot

    await page.reload({ waitUntil: 'networkidle' })
    await page.getByRole('heading', { name: 'Dosen Pembimbing', exact: true }).waitFor({ timeout: 30000 })
    await page.locator('table').waitFor({ timeout: 30000 })
    await page.waitForFunction(() => document.querySelectorAll('table tbody tr').length === 4, null, {
      timeout: 30000,
    })
    entry.after_refresh = await snapshot(page)
    const shotRefresh = `${OUT}/ui-${student.slug}-refresh.png`
    await page.screenshot({ path: shotRefresh, fullPage: true })
    entry.screenshot_refresh = shotRefresh

    entry.checks = {
      quota_A_5_of_5: entry.after_refresh.lecturer_rows.some((r) => /Nurdin/.test(r) && /5\s*\/\s*5/.test(r)),
      quota_B_3_of_5: entry.after_refresh.lecturer_rows.some((r) => /Maya Lestari/.test(r) && /3\s*\/\s*5/.test(r)),
      quota_A_marked_full: entry.after_refresh.lecturer_rows.some((r) => /Nurdin/.test(r) && /Kuota penuh/.test(r)),
      option_A_disabled: entry.after_refresh.select_options.some((o) => /Nurdin/.test(o.text) && o.disabled),
      no_ui_resubmission: true,
      refresh_consistent: JSON.stringify(entry.initial.lecturer_rows) === JSON.stringify(entry.after_refresh.lecturer_rows),
    }
    if (student.role === 'winner') {
      entry.checks.assignment_shows_nurdin_maya = /ditetapkan/.test(entry.after_refresh.assignment_section_text)
        && /Nurdin/.test(entry.after_refresh.assignment_section_text)
        && /Maya Lestari/.test(entry.after_refresh.assignment_section_text)
      entry.checks.form_locked_after_assignment = entry.after_refresh.form_state.submit_disabled
    } else {
      entry.checks.no_assignment_yet = !/ditetapkan/.test(entry.after_refresh.assignment_section_text)
      entry.checks.accepted_submission_visible = /diterima/.test(entry.after_refresh.assignment_section_text)
    }
    entry.steps.push({ step: 'read-only validation + refresh', ok: true })
  } catch (error) {
    entry.error = String(error)
    entry.steps.push({ step: 'failed', ok: false, error: String(error) })
    try {
      await page.screenshot({ path: `${OUT}/ui-${student.slug}-error.png`, fullPage: true })
    } catch {
      // ignore
    }
  } finally {
    await context.close()
  }
  result.students.push(entry)
}

fs.writeFileSync(`${OUT}/ui-student-validation.json`, JSON.stringify(result, null, 2), 'utf8')
console.log(
  JSON.stringify(
    result.students.map((s) => ({
      student_number: s.student_number,
      role: s.expected_role,
      error: s.error || null,
      checks: s.checks,
      http_errors: s.http_errors,
    })),
    null,
    2,
  ),
)
await browser.close()
