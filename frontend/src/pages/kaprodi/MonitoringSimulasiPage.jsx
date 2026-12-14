import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import api from '../../services/api.js'

const POLL_INTERVAL_MS = 3000

const SUBMISSION_STATUS = {
  menunggu_peninjauan: { label: 'Menunggu peninjauan', tone: 'amber' },
  diterima: { label: 'Diterima', tone: 'blue' },
  ditetapkan: { label: 'Ditetapkan', tone: 'emerald' },
  ditolak: { label: 'Ditolak', tone: 'red' },
}

const SELECTION_STATUS = {
  menunggu_peninjauan: { label: 'Menunggu proses', tone: 'amber' },
  disetujui: { label: 'Ditetapkan otomatis', tone: 'emerald' },
  perlu_perbaikan: { label: 'Perlu dosen pengganti', tone: 'red' },
}

const TONE_CLASS = {
  amber: 'border-amber-200 bg-amber-50 text-amber-800',
  blue: 'border-blue-200 bg-blue-50 text-blue-700',
  emerald: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  red: 'border-red-200 bg-red-50 text-red-700',
  neutral: 'border-brand-200 bg-brand-50 text-brand-700',
}

function badge(tone, text) {
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold ${TONE_CLASS[tone] || TONE_CLASS.neutral}`}>{text}</span>
}

function fmtDate(value) {
  if (!value) return '-'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString('id-ID')
}

function apiMessage(error, fallback = 'Terjadi kesalahan. Silakan coba lagi.') {
  if (!error?.response) return 'Server tidak dapat dihubungi. Periksa koneksi dan coba lagi.'
  const detail = error.response?.data?.detail
  if (typeof detail === 'string' && detail.trim()) return detail
  return fallback
}

function unifiedStatus(row) {
  if (row.selection?.status === 'disetujui' || row.submission?.status === 'ditetapkan') return { label: 'PEMBIMBING DITETAPKAN', tone: 'emerald' }
  if (row.selection?.status === 'perlu_perbaikan' || row.submission?.status === 'ditolak') return { label: 'DITOLAK', tone: 'red' }
  if (row.selection?.status === 'disetujui') return { label: 'DISETUJUI', tone: 'blue' }
  if (row.submission?.status === 'diterima') return { label: 'DISETUJUI', tone: 'blue' }
  if (row.submission?.status === 'menunggu_peninjauan' || row.selection?.status === 'menunggu_peninjauan') return { label: 'MENUNGGU PERSETUJUAN', tone: 'amber' }
  return { label: 'BELUM ADA PEMBIMBING', tone: 'neutral' }
}

function quotaRemaining(lecturer) {
  if (!lecturer) return '-'
  const nested = lecturer.quota || {}
  if (typeof nested.remaining_quota === 'number') return nested.remaining_quota
  if (typeof lecturer.remaining_quota === 'number') return lecturer.remaining_quota
  const max = Number(nested.max_quota ?? lecturer.max_quota ?? 0)
  const used = Number(nested.used_quota ?? lecturer.used_quota ?? 0)
  const reserved = Number(nested.reserved_quota ?? lecturer.reserved_quota ?? 0)
  return Math.max(max - used - reserved, 0)
}

export default function MonitoringSimulasiPage() {
  const [selections, setSelections] = useState([])
  const [lecturers, setLecturers] = useState([])
  const [submissions, setSubmissions] = useState([])
  const [notifications, setNotifications] = useState([])
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [lastUpdated, setLastUpdated] = useState(null)
  const [paused, setPaused] = useState(false)
  const [statusFilter, setStatusFilter] = useState('semua')
  const mounted = useRef(true)

  const loadAll = useCallback(async () => {
    try {
      const [selectionRes, lecturerRes, submissionRes, notificationRes, studentRes] = await Promise.all([
        api.get('/api/kaprodi/supervisor-selection-requests'),
        api.get('/api/kaprodi/lecturers'),
        api.get('/api/kaprodi/thesis-submissions'),
        api.get('/api/kaprodi/notifications'),
        api.get('/api/kaprodi/students'),
      ])
      if (!mounted.current) return
      setSelections(Array.isArray(selectionRes.data) ? selectionRes.data : [])
      setLecturers(Array.isArray(lecturerRes.data) ? lecturerRes.data : [])
      setSubmissions(Array.isArray(submissionRes.data) ? submissionRes.data : [])
      setNotifications(Array.isArray(notificationRes.data) ? notificationRes.data : [])
      setStudents(Array.isArray(studentRes.data) ? studentRes.data : [])
      setLastUpdated(new Date())
      setError('')
    } catch (err) {
      if (mounted.current) setError(apiMessage(err, 'Gagal memuat data monitoring.'))
    } finally {
      if (mounted.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    loadAll()
    return () => {
      mounted.current = false
    }
  }, [loadAll])

  useEffect(() => {
    if (paused) return undefined
    const timer = setInterval(loadAll, POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [paused, loadAll])

  const selectionBySubmission = useMemo(() => {
    const map = new Map()
    selections.forEach((item) => map.set(item.submission_id, item))
    return map
  }, [selections])

  const statusCounts = useMemo(() => {
    const counts = { menunggu_peninjauan: 0, diterima: 0, ditetapkan: 0, ditolak: 0 }
    submissions.forEach((item) => {
      if (counts[item.status] !== undefined) counts[item.status] += 1
    })
    return counts
  }, [submissions])

  const selectionCounts = useMemo(() => {
    const counts = { menunggu_peninjauan: 0, disetujui: 0, perlu_perbaikan: 0 }
    selections.forEach((item) => {
      if (counts[item.status] !== undefined) counts[item.status] += 1
    })
    return counts
  }, [selections])

  const rows = useMemo(() => {
    return submissions
      .map((submission) => {
        const selection = selectionBySubmission.get(submission.id) || null
        return {
          submission,
          selection,
          studentName: submission.full_name || selection?.student?.full_name || '-',
          studentNumber: submission.student_number || selection?.student?.student_number || '-',
          supervisor1: selection?.supervisor_1 || null,
          supervisor2: selection?.supervisor_2 || null,
          selectionStatus: selection?.status || null,
          reason: selection?.review_notes || submission.notes || '',
          time: selection?.requested_at || submission.submitted_at,
        }
      })
      .sort((a, b) => new Date(b.time || 0) - new Date(a.time || 0))
  }, [submissions, selectionBySubmission])

  const filteredRows = useMemo(() => {
    if (statusFilter === 'semua') return rows
    return rows.filter((row) => row.submission.status === statusFilter)
  }, [rows, statusFilter])

  const notSubmittedYet = useMemo(() => {
    const submittedNumbers = new Set(
      submissions.map((item) => item.student_number).filter(Boolean),
    )
    return students
      .filter((student) => student.student_number && !submittedNumbers.has(student.student_number))
      .sort((a, b) => a.student_number.localeCompare(b.student_number))
  }, [students, submissions])

  return (
    <div className="min-w-0 space-y-6 overflow-x-hidden">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight text-brand-900 sm:text-3xl">Monitoring Simulasi</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-brand-600">
            Data langsung dari backend dan database Thesora. Halaman memperbarui otomatis setiap {POLL_INTERVAL_MS / 1000} detik
            (polling API asli), tanpa angka statistik buatan.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-brand-600">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${paused ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>
            <span className={`h-2 w-2 rounded-full ${paused ? 'bg-amber-500' : 'bg-emerald-500'}`} />
            {paused ? 'Polling dijeda' : 'Polling aktif'}
          </span>
          <span>Diperbarui: {lastUpdated ? fmtDate(lastUpdated) : '-'}</span>
          <button type="button" onClick={() => setPaused((prev) => !prev)} className="rounded-lg border border-brand-200 px-3 py-2 font-semibold text-brand-700 hover:bg-brand-50">
            {paused ? 'Lanjutkan' : 'Jeda'}
          </button>
          <button type="button" onClick={loadAll} className="rounded-lg border border-brand-200 px-3 py-2 font-semibold text-brand-700 hover:bg-brand-50">
            Muat ulang
          </button>
        </div>
      </header>

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</div> : null}

      <section className="grid gap-3 rounded-2xl border border-brand-100 bg-white p-5 shadow-soft sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Total pengajuan', value: submissions.length, tone: 'text-brand-900' },
          { label: 'Judul disetujui', value: statusCounts.diterima + statusCounts.ditetapkan, tone: 'text-blue-700' },
          { label: 'Judul ditolak', value: statusCounts.ditolak, tone: 'text-red-700' },
          { label: 'Assignment berhasil', value: statusCounts.ditetapkan, tone: 'text-emerald-700' },
          { label: 'Assignment ditolak (perlu pengganti)', value: selectionCounts.perlu_perbaikan, tone: 'text-red-700' },
          { label: 'Menunggu penetapan', value: statusCounts.diterima, tone: 'text-amber-700' },
          { label: 'Pendaftaran menunggu proses', value: selectionCounts.menunggu_peninjauan, tone: 'text-amber-700' },
          { label: 'Total notifikasi', value: notifications.length, tone: 'text-brand-900' },
        ].map((item) => (
          <div key={item.label} className="rounded-xl border border-brand-100 bg-[#FCFAF6] px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">{item.label}</p>
            <p className={`mt-1 font-serif text-xl font-semibold ${item.tone}`}>{loading ? '-' : item.value}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { key: 'menunggu_peninjauan', label: 'Menunggu peninjauan', tone: 'amber' },
          { key: 'diterima', label: 'Diterima', tone: 'blue' },
          { key: 'ditetapkan', label: 'Ditetapkan', tone: 'emerald' },
          { key: 'ditolak', label: 'Ditolak', tone: 'red' },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === item.key ? 'semua' : item.key))}
            className={`rounded-xl border p-4 text-left shadow-soft ${statusFilter === item.key ? TONE_CLASS[item.tone] : 'border-brand-100 bg-white'}`}
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">{item.label}</p>
            <p className="mt-2 font-serif text-2xl font-semibold text-brand-900">{loading ? '-' : statusCounts[item.key]}</p>
          </button>
        ))}
      </div>

      <section className="rounded-2xl border border-brand-100 bg-white shadow-soft">
        <div className="flex flex-col gap-3 border-b border-brand-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h2 className="font-serif text-lg font-semibold text-brand-900">Aktivitas Pengajuan & Pembimbing</h2>
            <p className="mt-1 text-sm text-brand-500">Status judul: diterima / ditetapkan / ditolak. Status pembimbing: menunggu proses / disetujui / perlu perbaikan.</p>
          </div>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-xl border border-brand-200 bg-[#FCFAF6] px-3 py-2.5 text-sm outline-none focus:border-brand-500">
            <option value="semua">Semua status judul</option>
            <option value="menunggu_peninjauan">Menunggu peninjauan</option>
            <option value="diterima">Diterima</option>
            <option value="ditetapkan">Ditetapkan</option>
            <option value="ditolak">Ditolak</option>
          </select>
        </div>

        <div className="overflow-x-auto px-5 py-5 sm:px-6">
          {loading ? (
            <p className="py-8 text-center text-sm text-brand-500">Memuat data...</p>
          ) : filteredRows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-brand-200 bg-[#FCFAF6] px-4 py-8 text-center text-sm text-brand-500">Belum ada data pada filter ini.</p>
          ) : (
            <table className="min-w-[1180px] w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-brand-200 text-[11px] uppercase tracking-[0.12em] text-brand-500">
                  <th className="px-3 py-3">Mahasiswa</th>
                  <th className="px-3 py-3">Judul</th>
                  <th className="px-3 py-3">Dosen</th>
                  <th className="px-3 py-3">Waktu</th>
                  <th className="px-3 py-3">Status Judul</th>
                  <th className="px-3 py-3">Status Pembimbing</th>
                  <th className="px-3 py-3">Status Terpadu</th>
                  <th className="px-3 py-3">Alasan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-100">
                {filteredRows.map((row) => {
                  const submissionStatus = SUBMISSION_STATUS[row.submission.status] || { label: row.submission.status || '-', tone: 'neutral' }
                  const selectionStatus = row.selectionStatus
                    ? SELECTION_STATUS[row.selectionStatus] || { label: row.selectionStatus, tone: 'neutral' }
                    : null
                  return (
                    <tr key={row.submission.id} className="align-top">
                      <td className="px-3 py-4">
                        <p className="font-medium text-brand-900">{row.studentName}</p>
                        <p className="text-xs text-brand-500">{row.studentNumber}</p>
                      </td>
                      <td className="max-w-[280px] px-3 py-4">
                        <p className="font-medium leading-6 text-brand-900">{row.submission.title}</p>
                        {row.submission.study_program ? <p className="text-xs text-brand-500">{row.submission.study_program}</p> : null}
                      </td>
                      <td className="px-3 py-4">
                        <p className="font-medium text-brand-900">{row.supervisor1?.full_name || '-'}</p>
                        <p className="text-xs text-brand-500">sisa kuota: {row.supervisor1 ? quotaRemaining(row.supervisor1) : '-'}</p>
                        <p className="mt-1 font-medium text-brand-900">{row.supervisor2?.full_name || '-'}</p>
                        <p className="text-xs text-brand-500">sisa kuota: {row.supervisor2 ? quotaRemaining(row.supervisor2) : '-'}</p>
                      </td>
                      <td className="whitespace-nowrap px-3 py-4 text-xs text-brand-600">{fmtDate(row.time)}</td>
                      <td className="px-3 py-4">{badge(submissionStatus.tone, submissionStatus.label)}</td>
                      <td className="px-3 py-4">{selectionStatus ? badge(selectionStatus.tone, selectionStatus.label) : <span className="text-xs text-brand-400">-</span>}</td>
                      <td className="px-3 py-4">{(() => { const u = unifiedStatus(row); return badge(u.tone, u.label) })()}</td>
                      <td className="max-w-[260px] px-3 py-4 text-xs leading-5 text-brand-600">{row.reason || '-'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-brand-100 bg-white shadow-soft">
        <div className="border-b border-brand-100 px-5 py-4 sm:px-6">
          <h2 className="font-serif text-lg font-semibold text-brand-900">Mahasiswa Belum Mengajukan Judul ({loading ? '-' : notSubmittedYet.length})</h2>
          <p className="mt-1 text-sm text-brand-500">Dihitung langsung dari data mahasiswa dan pengajuan pada API yang sama dengan daftar generate-pengajuan; diperbarui oleh polling halaman.</p>
        </div>
        <div className="overflow-x-auto px-5 py-5 sm:px-6">
          {loading ? (
            <p className="py-8 text-center text-sm text-brand-500">Memuat data...</p>
          ) : notSubmittedYet.length === 0 ? (
            <p className="rounded-xl border border-dashed border-brand-200 bg-[#FCFAF6] px-4 py-6 text-center text-sm text-brand-500">Seluruh mahasiswa sudah memiliki pengajuan.</p>
          ) : (
            <table className="min-w-[720px] w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-brand-200 text-[11px] uppercase tracking-[0.12em] text-brand-500">
                  <th className="px-3 py-3">No</th>
                  <th className="px-3 py-3">NIM</th>
                  <th className="px-3 py-3">Nama</th>
                  <th className="px-3 py-3">Program Studi</th>
                  <th className="px-3 py-3">Status Pengajuan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-100">
                {notSubmittedYet.map((student, index) => (
                  <tr key={student.id || student.student_number}>
                    <td className="px-3 py-3 text-brand-600">{index + 1}</td>
                    <td className="px-3 py-3 text-brand-700">{student.student_number || '-'}</td>
                    <td className="px-3 py-3 font-medium text-brand-900">{student.full_name || '-'}</td>
                    <td className="px-3 py-3 text-brand-700">{student.study_program || '-'}</td>
                    <td className="px-3 py-3">{badge('neutral', 'BELUM MENGAJUKAN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-brand-100 bg-white shadow-soft">
        <div className="border-b border-brand-100 px-5 py-4 sm:px-6">
          <h2 className="font-serif text-lg font-semibold text-brand-900">Kuota Dosen (langsung dari database)</h2>
          <p className="mt-1 text-sm text-brand-500">Ditetapkan otomatis / perlu dosen pengganti: {selectionCounts.disetujui} / {selectionCounts.perlu_perbaikan} / menunggu: {selectionCounts.menunggu_peninjauan}.</p>
        </div>
        <div className="overflow-x-auto px-5 py-5 sm:px-6">
          <table className="min-w-[720px] w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-brand-200 text-[11px] uppercase tracking-[0.12em] text-brand-500">
                <th className="px-3 py-3">Dosen</th>
                <th className="px-3 py-3">Maks</th>
                <th className="px-3 py-3">Terpakai</th>
                <th className="px-3 py-3">Reservasi</th>
                <th className="px-3 py-3">Sisa</th>
                <th className="px-3 py-3">Okupansi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-100">
              {lecturers.map((lecturer) => {
                const quota = lecturer.quota || {}
                const max = Number(quota.max_quota ?? 0)
                const used = Number(quota.used_quota ?? 0)
                const reserved = Number(quota.reserved_quota ?? 0)
                const remaining = quotaRemaining(lecturer)
                const percent = max > 0 ? Math.min(100, Math.round(((used + reserved) / max) * 100)) : 0
                const full = remaining <= 0
                return (
                  <tr key={lecturer.id}>
                    <td className="px-3 py-3">
                      <p className="font-medium text-brand-900">{lecturer.full_name}</p>
                      <p className="text-xs text-brand-500">{lecturer.lecturer_number || '-'}</p>
                    </td>
                    <td className="px-3 py-3 text-brand-700">{max}</td>
                    <td className="px-3 py-3 text-brand-700">{used}</td>
                    <td className="px-3 py-3 text-brand-700">{reserved}</td>
                    <td className="px-3 py-3">
                      <span className={`font-semibold ${full ? 'text-red-700' : 'text-emerald-700'}`}>{remaining}</span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="h-2 w-40 overflow-hidden rounded-full bg-brand-100">
                        <div className={`h-full ${full ? 'bg-red-500' : 'bg-emerald-500'}`} style={{ width: `${percent}%` }} />
                      </div>
                      <p className="mt-1 text-[11px] text-brand-500">{percent}% terpakai+reservasi</p>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-brand-100 bg-white shadow-soft">
        <div className="border-b border-brand-100 px-5 py-4 sm:px-6">
          <h2 className="font-serif text-lg font-semibold text-brand-900">Riwayat Notifikasi Backend</h2>
          <p className="mt-1 text-sm text-brand-500">Event nyata yang tercatat backend (bukan dibuat frontend).</p>
        </div>
        <div className="px-5 py-5 sm:px-6">
          {notifications.length === 0 ? (
            <p className="rounded-xl border border-dashed border-brand-200 bg-[#FCFAF6] px-4 py-6 text-center text-sm text-brand-500">Belum ada notifikasi.</p>
          ) : (
            <ul className="space-y-3">
              {notifications.slice(0, 12).map((item) => (
                <li key={item.id} className="flex flex-col gap-1 rounded-xl border border-brand-100 bg-[#FCFAF6] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-medium text-brand-900">{item.title}</p>
                    <p className="text-xs text-brand-500">{item.event_type || item.target_type || '-'} · penerima {item.recipient_count ?? '-'}</p>
                  </div>
                  <span className="whitespace-nowrap text-xs text-brand-500">{fmtDate(item.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <p className="text-xs text-brand-500">
        Catatan: kode HTTP per request (mis. 409 kuota penuh) tercatat oleh runner simulasi di
        scripts/extreme-challenge-output/hard-problem-results.json; backend tidak menyimpannya di database,
        sehingga halaman ini tidak menampilkan angka HTTP yang tidak nyata. Komponen UI yang menampilkan pesan
        409 asli adalah notice pada halaman Dosen Pembimbing.
      </p>
    </div>
  )
}
