import { useEffect, useMemo, useState } from 'react'
import { getMySupervisorAssignment, getMySupervisorSelection, getStudentLecturers, registerSupervisors } from '../../services/lecturerService.js'
import { getMySubmissions } from '../../services/thesisSubmissionService.js'

function apiMessage(error, fallback) {
  if (!error?.response) return 'Server tidak dapat dihubungi. Periksa koneksi dan coba lagi.'
  const status = error.response?.status
  const detail = error.response?.data?.detail
  const safeDetail = typeof detail === 'string' ? detail.trim() : ''
  if (status === 404) {
    // Jangan tampilkan pesan teknis mentah "Not Found".
    if (safeDetail && safeDetail.toLowerCase() !== 'not found') return safeDetail
    return fallback
  }
  if (safeDetail && safeDetail.toLowerCase() !== 'not found') return safeDetail
  return fallback
}

function StatusPill({ available, full }) {
  const cls = available ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-red-200 bg-red-50 text-red-700'
  return <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{available ? 'Tersedia' : (full ? 'Kuota penuh' : 'Tidak aktif')}</span>
}

export default function DosenPembimbingPage() {
  const [lecturers, setLecturers] = useState([])
  const [submissions, setSubmissions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(null)
  const [selection, setSelection] = useState(null)
  const [assignedSupervisors, setAssignedSupervisors] = useState(null)

  async function load() {
    setLoading(true)
    setError('')
    try {
      const [lec, subs, currentSelection, currentAssignedSupervisors] = await Promise.all([getStudentLecturers(), getMySubmissions(), getMySupervisorSelection(), getMySupervisorAssignment()])
      setLecturers(Array.isArray(lec) ? lec : [])
      setSubmissions(Array.isArray(subs) ? subs : [])
      setSelection(currentSelection || null)
      setAssignedSupervisors(currentAssignedSupervisors || null)
    } catch (err) {
      setError(apiMessage(err, 'Gagal memuat data dosen pembimbing.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const latest = submissions[0] ?? null
  const waitingReview = submissions.find((s) => s.status === 'menunggu_peninjauan') ?? null
  const accepted = submissions.find((s) => s.status === 'diterima') ?? null
  const assigned = submissions.find((s) => s.status === 'ditetapkan') ?? null
  const rejected = latest?.status === 'ditolak' ? latest : null

  const selectionPending = selection?.status === 'menunggu_peninjauan'
  const selectionReturned = selection?.status === 'perlu_perbaikan'
  const selectionApproved = selection?.status === 'disetujui'
  // Boleh memilih saat judul menunggu peninjauan ATAU sudah diterima (backend memvalidasi & memproses otomatis).
  const submissionForRegistration = accepted || waitingReview || null
  const canRegister = Boolean(submissionForRegistration) && !assigned && !selectionPending && !selectionApproved
  const selectedSame = p1 && p2 && p1 === p2

  async function onSubmit(e) {
    e.preventDefault()
    if (saving || !canRegister) return
    setNotice(null)
    if (!submissionForRegistration) { setNotice({ type: 'error', text: 'Belum ada pengajuan judul aktif. Ajukan judul terlebih dahulu sebelum memilih dosen pembimbing.' }); return }
    if (!p1 || !p2) { setNotice({ type: 'error', text: 'Pilih Pembimbing 1 dan Pembimbing 2 terlebih dahulu.' }); return }
    if (p1 === p2) { setNotice({ type: 'error', text: 'Pembimbing 1 dan Pembimbing 2 harus berbeda.' }); return }
    setSaving(true)
    try {
      const result = await registerSupervisors({ supervisor_1_id: Number(p1), supervisor_2_id: Number(p2) })
      const _st = result?.status; const _msg = _st === 'disetujui' ? `Pilihan disetujui otomatis. Pembimbing 1: ${result.supervisor_1?.full_name || '-'}, Pembimbing 2: ${result.supervisor_2?.full_name || '-'} (final).` : _st === 'perlu_perbaikan' ? `Pilihan perlu diperbaiki. ${result?.review_notes || 'Silakan pilih dosen pengganti yang tersedia.'}` : `Pilihan Pembimbing 1 ${result.supervisor_1?.full_name || '-'} dan Pembimbing 2 ${result.supervisor_2?.full_name || '-'} dikirim. Status menunggu proses otomatis (belum final sebelum judul disetujui dan kuota tervalidasi).`; setNotice({ type: _st === 'perlu_perbaikan' ? 'error' : 'success', text: _msg })
      setP1(''); setP2('')
      await load()
    } catch (err) {
      setNotice({ type: 'error', text: apiMessage(err, 'Gagal mengirim pilihan pembimbing.') })
      // refresh list to show latest quota after race
      try { const lec = await getStudentLecturers(); setLecturers(Array.isArray(lec) ? lec : []) } catch { /* ignore */ }
    } finally {
      setSaving(false)
    }
  }

  const summary = useMemo(() => {
    const total = lecturers.length
    const available = lecturers.filter((l) => l.is_available).length
    return { total, available, full: total - available }
  }, [lecturers])

  return (
    <div className="min-w-0 space-y-6 overflow-x-hidden">
      <header>
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-brand-900 sm:text-3xl">Dosen Pembimbing</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-brand-600">Pilih dosen pembimbing sesuai minat Anda. Sistem akan memvalidasi ketersediaan kuota secara otomatis saat pendaftaran dikirim.</p>
      </header>

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</div> : null}
      {notice ? <div className={`rounded-xl border px-4 py-3 text-sm ${notice.type === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`} role="status">{notice.text}</div> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-brand-100 bg-white p-4 shadow-soft"><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">Dosen aktif</p><p className="mt-2 font-serif text-2xl font-semibold text-brand-900">{loading ? '—' : summary.total}</p></div>
        <div className="rounded-xl border border-brand-100 bg-white p-4 shadow-soft"><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">Kuota tersedia</p><p className="mt-2 font-serif text-2xl font-semibold text-brand-900">{loading ? '—' : summary.available}</p></div>
        <div className="rounded-xl border border-brand-100 bg-white p-4 shadow-soft"><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">Kuota penuh</p><p className="mt-2 font-serif text-2xl font-semibold text-brand-900">{loading ? '—' : summary.full}</p></div>
      </div>

      <section className="rounded-2xl border border-brand-100 bg-white p-5 shadow-soft sm:p-6">
        <h2 className="font-serif text-lg font-semibold text-brand-900">Status pendaftaran Anda</h2>
        <div className="mt-3 text-sm leading-6 text-brand-700">
          {loading ? <p>Memuat status...</p>
            : assigned ? <p>Pendaftaran pembimbing <span className="font-semibold text-emerald-700">ditetapkan</span> untuk pengajuan "{assigned.title}". Pembimbing 1: <span className="font-semibold">{assignedSupervisors?.supervisor_1?.full_name || '-'}</span>; Pembimbing 2: <span className="font-semibold">{assignedSupervisors?.supervisor_2?.full_name || '-'}</span>.</p>
            : selectionPending ? <p>Pilihan Anda sedang <span className="font-semibold text-amber-700">menunggu peninjauan Kaprodi</span>. Pembimbing 1: <span className="font-semibold">{selection.supervisor_1?.full_name || '-'}</span>; Pembimbing 2: <span className="font-semibold">{selection.supervisor_2?.full_name || '-'}</span>. Tanggal kirim {selection.requested_at ? new Date(selection.requested_at).toLocaleString('id-ID') : '-'}. Pilihan ini belum menjadi penetapan final.</p>
            : selectionReturned ? <p>Pilihan sebelumnya perlu diperbaiki. Catatan Kaprodi: {selection.review_notes || '-'} Silakan kirim ulang pilihan Pembimbing 1 dan 2.</p>
            : accepted ? <p>Pengajuan Anda <span className="font-semibold text-blue-700">diterima</span> ({accepted.title}). Anda sekarang dapat mendaftarkan pilihan Dosen Pembimbing 1 dan 2 di bawah.</p>
            : waitingReview ? <p>Ada pengajuan berstatus <span className="font-semibold text-amber-700">menunggu peninjauan</span> ({waitingReview.title}). Pemilihan dosen pembimbing akan tersedia setelah Kaprodi menerima pengajuan.</p>
            : rejected ? <p>Pengajuan terakhir <span className="font-semibold text-red-700">ditolak</span>. {rejected.notes ? `Alasan: ${rejected.notes}` : ''} Ajukan judul kembali sebelum mendaftar pembimbing.</p>
            : <p>Belum ada pengajuan judul. Ajukan judul terlebih dahulu sebelum memilih dosen pembimbing.</p>}
        </div>
      </section>

      <section className="rounded-2xl border border-brand-100 bg-white p-5 shadow-soft sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-serif text-lg font-semibold text-brand-900">Daftar Dosen Pembimbing</h2>
          <button type="button" onClick={load} className="rounded-lg border border-brand-200 px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-50">Muat ulang</button>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-brand-200 text-[11px] uppercase tracking-[0.12em] text-brand-500">
                <th className="px-3 py-3 font-semibold">Dosen</th>
                <th className="px-3 py-3 font-semibold">NIP/NIDN</th>
                <th className="px-3 py-3 font-semibold">Kuota</th>
                <th className="px-3 py-3 font-semibold">Sisa</th>
                <th className="px-3 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-100">
              {!loading && lecturers.length === 0 ? (
                <tr><td colSpan={5} className="px-3 py-8 text-center text-sm text-brand-500">Belum ada dosen pembimbing yang tersedia.</td></tr>
              ) : lecturers.map((lec) => (
                <tr key={lec.id} className="align-top">
                  <td className="px-3 py-3"><p className="font-medium text-brand-900">{lec.full_name}</p>{lec.email ? <p className="mt-1 text-xs text-brand-500">{lec.email}</p> : null}</td>
                  <td className="px-3 py-3 text-brand-700">{lec.lecturer_number}</td>
                  <td className="px-3 py-3 text-brand-700">{lec.used_quota} / {lec.max_quota}</td>
                  <td className="px-3 py-3 text-brand-700">{lec.remaining_quota}</td>
                  <td className="px-3 py-3"><StatusPill available={lec.is_available} full={lec.remaining_quota <= 0} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-brand-100 bg-white p-5 shadow-soft sm:p-6">
        <h2 className="font-serif text-lg font-semibold text-brand-900">Daftarkan Pilihan Pembimbing</h2>
        <p className="mt-2 text-sm leading-6 text-brand-600">Pilih Pembimbing 1 dan Pembimbing 2. Backend memvalidasi kuota; pilihan Anda perlu disetujui Kaprodi sebelum pembimbing ditetapkan final.</p>
        <form onSubmit={onSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">Pembimbing 1</span>
            <select value={p1} onChange={(e) => setP1(e.target.value)} disabled={!canRegister || saving} className="mt-2 w-full rounded-xl border border-brand-200 bg-white px-3 py-2.5 text-sm text-brand-900 disabled:bg-brand-50">
              <option value="">Pilih dosen</option>
              {lecturers.map((lec) => (
                <option key={lec.id} value={lec.id} disabled={!lec.is_available || String(lec.id) === p2}>
                  {lec.full_name} ({lec.lecturer_number}) — sisa {lec.remaining_quota}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">Pembimbing 2</span>
            <select value={p2} onChange={(e) => setP2(e.target.value)} disabled={!canRegister || saving} className="mt-2 w-full rounded-xl border border-brand-200 bg-white px-3 py-2.5 text-sm text-brand-900 disabled:bg-brand-50">
              <option value="">Pilih dosen</option>
              {lecturers.map((lec) => (
                <option key={lec.id} value={lec.id} disabled={!lec.is_available || String(lec.id) === p1}>
                  {lec.full_name} ({lec.lecturer_number}) — sisa {lec.remaining_quota}
                </option>
              ))}
            </select>
          </label>
          {selectedSame ? <p className="sm:col-span-2 text-sm text-red-700">Pembimbing 1 dan Pembimbing 2 harus berbeda.</p> : null}
          <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
            <button type="submit" disabled={!canRegister || saving || selectedSame} className="rounded-xl bg-brand-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50">
              {saving ? 'Memproses...' : 'Kirim Pendaftaran'}
            </button>
            {!canRegister ? <p className="text-xs text-brand-500">Pendaftaran tersedia saat pengajuan menunggu peninjauan/diterima, dan sebelum pembimbing ditetapkan.</p> : null}
          </div>
        </form>
      </section>
    </div>
  )
}




