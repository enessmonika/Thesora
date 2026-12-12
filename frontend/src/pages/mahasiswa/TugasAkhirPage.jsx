import { useEffect, useMemo, useState } from 'react'
import { getMySubmissions } from '../../services/thesisSubmissionService.js'

const STATUS_LABELS = {
  menunggu_peninjauan: 'Menunggu pemeriksaan',
  diterima: 'Diterima',
  ditetapkan: 'Pembimbing ditetapkan',
  ditolak: 'Ditolak',
}

function formatDate(value) {
  if (!value) return 'Belum tersedia'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return 'Belum tersedia'
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
}
function statusLabel(status) {
  return STATUS_LABELS[status] ?? status ?? 'Belum ada'
}
function statusStyle(status) {
  if (status === 'ditetapkan') return 'border-emerald-200 bg-emerald-50 text-emerald-700'
  if (status === 'diterima') return 'border-blue-200 bg-blue-50 text-blue-700'
  if (status === 'ditolak') return 'border-red-200 bg-red-50 text-red-700'
  if (status === 'menunggu_peninjauan') return 'border-amber-200 bg-amber-50 text-amber-800'
  return 'border-brand-100 bg-brand-50 text-brand-600'
}
function apiMessage(error) {
  if (!error?.response) return 'Server tidak dapat dihubungi. Periksa koneksi dan coba lagi.'
  const detail = error.response?.data?.detail
  if (typeof detail === 'string' && detail.trim()) return detail
  return 'Gagal memuat data tugas akhir. Silakan coba lagi.'
}
function InfoItem({ label, value, children }) {
  return (
    <div className="min-w-0 rounded-xl border border-brand-100 bg-[#FCFAF6] px-4 py-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">{label}</p>
      {children ?? <p className="mt-2 break-words text-sm font-medium leading-5 text-brand-900">{value || 'Belum tersedia'}</p>}
    </div>
  )
}
function SupervisorCard({ number, assigned }) {
  return (
    <article className="min-w-0 rounded-2xl border border-brand-100 bg-white p-5 shadow-soft">
      <div className="flex items-center gap-3">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#F3EBDD] text-xs font-semibold text-brand-700" aria-hidden="true">{number}</span>
        <h3 className="text-sm font-semibold text-brand-900">{number === 1 ? 'Pembimbing 1' : 'Pembimbing 2'}</h3>
      </div>
      <div className="mt-4 rounded-xl border border-dashed border-brand-200 bg-[#FCFAF6] px-4 py-5 text-center">
        <p className="text-sm font-medium text-brand-700">{assigned ? 'Dosen sudah ditetapkan' : 'Dosen pembimbing belum ditentukan'}</p>
        <p className="mt-1.5 text-xs leading-5 text-brand-500">{assigned ? 'Informasi identitas dosen belum tersedia.' : 'Penetapan dilakukan oleh Kaprodi.'}</p>
      </div>
    </article>
  )
}

export default function TugasAkhirPage() {
  const [submissions, setSubmissions] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    let active = true
    async function loadSubmissions() {
      setIsLoading(true)
      setErrorMessage('')
      try {
        const data = await getMySubmissions()
        if (!active) return
        setSubmissions(Array.isArray(data) ? data : [])
      } catch (error) {
        if (!active) return
        setErrorMessage(apiMessage(error))
      } finally { if (active) setIsLoading(false) }
    }
    loadSubmissions()
    return () => { active = false }
  }, [])

  const submission = useMemo(() => {
    const assigned = submissions.find((item) => item.status === 'ditetapkan')
    const pending = submissions.find((item) => item.status === 'menunggu_peninjauan')
    return assigned ?? pending ?? submissions[0] ?? null
  }, [submissions])

  const hasSubmission = Boolean(submission)
  const isAssigned = submission?.status === 'ditetapkan'
  const titleApprovalStatus = submission ? statusLabel(submission.status) : 'Belum diajukan'

  return (
    <div className="min-w-0 space-y-6 overflow-x-hidden">
      <header>
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-brand-900 sm:text-3xl">Tugas Akhir</h1>
      </header>

      {errorMessage ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert">{errorMessage}</div> : null}

      {isLoading ? (
        <section className="rounded-2xl border border-brand-100 bg-white p-6 shadow-soft"><p className="text-sm text-brand-500">Memuat data tugas akhir...</p></section>
      ) : !hasSubmission ? (
        <section className="rounded-2xl border border-brand-100 bg-white p-5 shadow-soft sm:p-6" aria-labelledby="tugas-akhir-kosong">
          <h2 id="tugas-akhir-kosong" className="font-serif text-lg font-semibold text-brand-900">Belum ada pengajuan</h2>
          <p className="mt-2 text-sm leading-6 text-brand-500">Judul tugas akhir akan tampil setelah pengajuanmu dikirim.</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <InfoItem label="Judul Tugas Akhir" value="Belum tersedia" />
            <InfoItem label="Tanggal Pengajuan" value="Belum tersedia" />
            <InfoItem label="Status Persetujuan Judul" value="Belum diajukan" />
          </div>
          <div className="mt-4 rounded-xl border border-brand-100 bg-[#FCFAF6] px-4 py-3 text-sm text-brand-600">Dosen pembimbing belum ditentukan.</div>
        </section>
      ) : (
        <>
          <section className="min-w-0 rounded-2xl border border-brand-100 bg-white shadow-soft" aria-labelledby="identitas-tugas-akhir">
            <div className="flex flex-col gap-3 border-b border-brand-100 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="min-w-0"><h2 id="identitas-tugas-akhir" className="font-serif text-lg font-semibold text-brand-900">Identitas Tugas Akhir</h2></div>
              <span className={`inline-flex w-fit shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${statusStyle(submission.status)}`}>{statusLabel(submission.status)}</span>
            </div>
            <div className="p-5 sm:p-6">
              <h3 className="break-words font-serif text-xl font-semibold leading-7 tracking-tight text-brand-900 sm:text-2xl">{submission.title || 'Belum tersedia'}</h3>
              <div className="mt-5 grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <InfoItem label="Tanggal Pengajuan" value={formatDate(submission.submitted_at)} />
                <InfoItem label="Status Persetujuan Judul" value={titleApprovalStatus} />
                <InfoItem label="Pengajuan" value={submission.id ? `Pengajuan #${submission.id}` : 'Belum tersedia'} />
              </div>
            </div>
          </section>

          <section className="min-w-0 rounded-2xl border border-brand-100 bg-white p-5 shadow-soft sm:p-6" aria-labelledby="dosen-pembimbing">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-100 pb-4">
                <h2 id="dosen-pembimbing" className="font-serif text-lg font-semibold text-brand-900">Dosen Pembimbing</h2>
                <span className="rounded-full bg-[#F7F2EA] px-2.5 py-1 text-[11px] font-semibold text-brand-700">{isAssigned ? '2 pembimbing' : 'Belum ditetapkan'}</span>
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <SupervisorCard number={1} assigned={isAssigned} />
                <SupervisorCard number={2} assigned={isAssigned} />
              </div>
            </section>
        </>
      )}
    </div>
  )
}
