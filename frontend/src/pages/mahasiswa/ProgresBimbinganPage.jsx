import { useEffect, useMemo, useState } from 'react'
import { getMySubmissions } from '../../services/thesisSubmissionService.js'

function apiMessage(error, fallback) {
  if (!error?.response) return 'Server tidak dapat dihubungi. Periksa koneksi dan coba lagi.'
  const status = error.response?.status
  const detail = error.response?.data?.detail
  const safe = typeof detail === 'string' ? detail.trim() : ''
  if (status === 404) {
    if (safe && safe.toLowerCase() !== 'not found') return safe
    return fallback
  }
  if (safe && safe.toLowerCase() !== 'not found') return safe
  return fallback
}

function SummaryCard({ label, value, note, tone = 'default' }) {
  const toneCls = tone === 'success' ? 'text-emerald-700' : tone === 'warn' ? 'text-amber-700' : tone === 'danger' ? 'text-red-700' : 'text-brand-900'
  return (
    <div className="min-w-0 rounded-2xl border border-brand-100 bg-white p-5 shadow-soft">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">{label}</p>
      <p className={`mt-2 font-serif text-2xl font-semibold ${toneCls}`}>{value}</p>
      {note ? <p className="mt-2 text-xs leading-5 text-brand-500">{note}</p> : null}
    </div>
  )
}

export default function ProgresBimbinganPage() {
  const [submissions, setSubmissions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setError('')
      try {
        const data = await getMySubmissions()
        if (!active) return
        setSubmissions(Array.isArray(data) ? data : [])
      } catch (error) {
        if (!active) return
        setError(apiMessage(error, 'Gagal memuat data pengajuan.'))
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false }
  }, [])

  const submission = useMemo(() => {
    const assigned = submissions.find((s) => s.status === 'ditetapkan')
    const accepted = submissions.find((s) => s.status === 'diterima')
    const pending = submissions.find((s) => s.status === 'menunggu_peninjauan')
    return assigned ?? accepted ?? pending ?? submissions[0] ?? null
  }, [submissions])

  const hasSubmission = Boolean(submission)
  const isAssigned = submission?.status === 'ditetapkan'
  const isAccepted = submission?.status === 'diterima'
  const isRejected = submission?.status === 'ditolak'
  const isPending = submission?.status === 'menunggu_peninjauan'

  const bimbinganStatus = !hasSubmission
    ? 'Belum dimulai'
    : isAssigned
      ? 'Pembimbing ditetapkan'
      : isAccepted
        ? 'Judul diterima; pilihan pembimbing'
        : isRejected
          ? 'Perlu tindak lanjut'
          : 'Menunggu peninjauan'

  return (
    <div className="min-w-0 space-y-6 overflow-x-hidden">
      <header>
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-brand-900 sm:text-3xl">Progres Bimbingan</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-brand-600">Pantau perkembangan tugas akhir Anda berdasarkan data yang tercatat di sistem.</p>
      </header>

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert">{error}</div>
      ) : null}

      {loading ? (
        <section className="rounded-2xl border border-brand-100 bg-white p-6 shadow-soft">
          <p className="text-sm text-brand-500">Memuat progres bimbingan...</p>
        </section>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <SummaryCard
              label="Status bimbingan"
              value={bimbinganStatus}
              note={hasSubmission ? 'Berdasarkan status pengajuan.' : 'Belum ada pengajuan yang tercatat.'}
              tone={isAssigned ? 'success' : isRejected ? 'danger' : isPending ? 'warn' : 'default'}
            />
            <SummaryCard label="Revisi belum selesai" value="Belum tersedia" note="Sistem pencatatan revisi belum tersedia." />
          </div>

          <section className="min-w-0 rounded-2xl border border-brand-100 bg-white p-5 shadow-soft sm:p-6" aria-labelledby="catatan-revisi">
            <div className="border-b border-brand-100 pb-4">
              <h2 id="catatan-revisi" className="font-serif text-lg font-semibold text-brand-900">Catatan Revisi</h2>
              <p className="mt-1 text-sm text-brand-500">Daftar revisi dari dosen pembimbing.</p>
            </div>
            <div className="mt-4 rounded-xl border border-dashed border-brand-200 bg-[#FCFAF6] px-4 py-6 text-center">
              <p className="text-sm font-medium text-brand-800">Belum ada catatan revisi yang tercatat.</p>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-brand-500">Sistem pencatatan revisi belum tersedia. Catatan revisi akan tampil di sini setelah dicatat melalui sistem.</p>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
