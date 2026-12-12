import { useEffect, useMemo, useState } from 'react'
import { getMySupervisorAssignment, getMySupervisorSelection } from '../../services/lecturerService.js'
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

function valueOrDash(value) {
  const text = String(value ?? '').trim()
  return text || '-'
}

function SupervisorCard({ label, name, nip }) {
  return (
    <div className="rounded-xl border border-brand-100 bg-[#FCFAF6] p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-brand-500">{label}</p>
      <p className="mt-2 text-base font-semibold text-brand-900">{valueOrDash(name)}</p>
      <p className="mt-1 text-sm text-brand-600">NIP: <span className="font-medium text-brand-800">{valueOrDash(nip)}</span></p>
    </div>
  )
}

export default function ProgresBimbinganPage() {
  const [submissions, setSubmissions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [assignment, setAssignment] = useState(null)
  const [selection, setSelection] = useState(null)
  const [advisorLoading, setAdvisorLoading] = useState(true)
  const [advisorError, setAdvisorError] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setError('')
      try {
        const data = await getMySubmissions()
        if (!active) return
        setSubmissions(Array.isArray(data) ? data : [])
      } catch (err) {
        if (!active) return
        setError(apiMessage(err, 'Gagal memuat data pengajuan.'))
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    async function loadAdvisor() {
      setAdvisorLoading(true)
      setAdvisorError('')
      try {
        // Ambil data pembimbing milik mahasiswa yang sedang login (relasi by student/account).
        const [myAssignment, mySelection] = await Promise.all([
          getMySupervisorAssignment(),
          getMySupervisorSelection(),
        ])
        if (!active) return
        setAssignment(myAssignment ?? null)
        setSelection(mySelection ?? null)
      } catch (err) {
        if (!active) return
        setAdvisorError(apiMessage(err, 'Gagal memuat data dosen pembimbing.'))
      } finally {
        if (active) setAdvisorLoading(false)
      }
    }
    loadAdvisor()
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

  // Kondisi komponen Dosen Pembimbing Saya (hanya data milik mahasiswa login).
  let advisorState = 'A'
  let advisorTitle = 'Belum mendaftar'
  let advisorMessage = 'Anda belum mendaftarkan dosen pembimbing.'
  let advisorTone = 'border-brand-200 bg-[#FCFAF6] text-brand-700'

  if (assignment) {
    advisorState = 'D'
    advisorTitle = 'Disetujui / Ditetapkan'
    advisorMessage = 'Dosen pembimbing Anda telah disetujui dan ditetapkan.'
    advisorTone = 'border-emerald-200 bg-emerald-50 text-emerald-800'
  } else if (selection?.status === 'menunggu_peninjauan') {
    advisorState = 'B'
    advisorTitle = 'Menunggu persetujuan Kaprodi'
    advisorMessage = 'Pendaftaran dosen pembimbing sedang menunggu persetujuan Kaprodi.'
    advisorTone = 'border-amber-200 bg-amber-50 text-amber-800'
  } else if (selection?.status === 'perlu_perbaikan' || selection?.status === 'ditolak') {
    advisorState = 'C'
    advisorTitle = 'Belum disetujui'
    advisorMessage = 'Pendaftaran dosen pembimbing belum disetujui. Silakan periksa kembali pengajuan Anda.'
    advisorTone = 'border-red-200 bg-red-50 text-red-800'
  } else if (selection?.status === 'disetujui') {
    // Fallback aman: request disetujui tapi assignment belum termuat/tersedia.
    advisorState = 'D'
    advisorTitle = 'Disetujui'
    advisorMessage = 'Dosen pembimbing Anda telah disetujui.'
    advisorTone = 'border-emerald-200 bg-emerald-50 text-emerald-800'
  } else if (!hasSubmission) {
    advisorState = 'A'
    advisorTitle = 'Belum mengajukan judul'
    advisorMessage = 'Anda belum mengajukan judul skripsi. Ajukan judul terlebih dahulu sebelum mendaftarkan dosen pembimbing.'
    advisorTone = 'border-brand-200 bg-[#FCFAF6] text-brand-700'
  } else if (isPending) {
    advisorState = 'A'
    advisorTitle = 'Judul masih ditinjau'
    advisorMessage = 'Pengajuan judul Anda masih ditinjau Kaprodi. Setelah disetujui, Anda dapat mendaftarkan dosen pembimbing.'
    advisorTone = 'border-amber-200 bg-amber-50 text-amber-800'
  } else if (isRejected) {
    advisorState = 'A'
    advisorTitle = 'Judul belum disetujui'
    advisorMessage = 'Pengajuan judul Anda belum disetujui. Perbaiki pengajuan judul sebelum mendaftarkan dosen pembimbing.'
    advisorTone = 'border-red-200 bg-red-50 text-red-800'
  } else {
    advisorState = 'A'
    advisorTitle = 'Belum mendaftar'
    advisorMessage = 'Anda belum mendaftarkan dosen pembimbing.'
    advisorTone = 'border-brand-200 bg-[#FCFAF6] text-brand-700'
  }

  const supervisor1 = assignment?.supervisor_1 || selection?.supervisor_1 || null
  const supervisor2 = assignment?.supervisor_2 || selection?.supervisor_2 || null
  const showSupervisors = advisorState === 'D' && (supervisor1 || supervisor2)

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

          <section className="min-w-0 rounded-2xl border border-brand-100 bg-white p-5 shadow-soft sm:p-6" aria-labelledby="dosen-pembimbing-saya">
            <div className="border-b border-brand-100 pb-4">
              <h2 id="dosen-pembimbing-saya" className="font-serif text-lg font-semibold text-brand-900">Dosen Pembimbing Saya</h2>
              <p className="mt-1 text-sm text-brand-500">Informasi dosen pembimbing berdasarkan pendaftaran dan persetujuan Kaprodi untuk akun Anda.</p>
            </div>

            {advisorError ? (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert">{advisorError}</div>
            ) : null}

            {advisorLoading ? (
              <div className="mt-4 rounded-xl border border-dashed border-brand-200 bg-[#FCFAF6] px-4 py-6 text-center">
                <p className="text-sm text-brand-500">Memuat data dosen pembimbing...</p>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className={`rounded-xl border px-4 py-4 ${advisorTone}`}>
                  <p className="text-xs font-semibold uppercase tracking-[0.1em]">Status Penetapan Dosen Pembimbing</p>
                  <p className="mt-1 text-sm font-semibold">{advisorTitle}</p>
                  <p className="mt-1 text-sm leading-6">{advisorMessage}</p>
                </div>

                {showSupervisors ? (
                  <div className="grid gap-4 md:grid-cols-2">
                    {supervisor1 ? <SupervisorCard label="Dosen Pembimbing 1" name={supervisor1.full_name} nip={supervisor1.nip || supervisor1.lecturer_number} /> : null}
                    {supervisor2 ? <SupervisorCard label="Dosen Pembimbing 2" name={supervisor2.full_name} nip={supervisor2.nip || supervisor2.lecturer_number} /> : null}
                  </div>
                ) : null}

                {!showSupervisors && advisorState !== 'D' && (selection?.supervisor_1 || selection?.supervisor_2) ? (
                  <div className="rounded-xl border border-brand-100 bg-white p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.1em] text-brand-500">Dosen yang Didaftarkan</p>
                    <p className="mt-1 text-xs text-brand-500">Nama berikut adalah pilihan Anda dan belum ditampilkan sebagai pembimbing yang ditetapkan sampai disetujui Kaprodi.</p>
                    <div className="mt-3 grid gap-4 md:grid-cols-2">
                      {selection?.supervisor_1 ? <SupervisorCard label="Pembimbing 1 (Pilihan)" name={selection.supervisor_1.full_name} nip={selection.supervisor_1.nip || selection.supervisor_1.lecturer_number} /> : null}
                      {selection?.supervisor_2 ? <SupervisorCard label="Pembimbing 2 (Pilihan)" name={selection.supervisor_2.full_name} nip={selection.supervisor_2.nip || selection.supervisor_2.lecturer_number} /> : null}
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
