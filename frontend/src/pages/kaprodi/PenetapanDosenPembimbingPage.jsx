import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getKaprodiLecturers } from '../../services/lecturerService.js'
import { assignKaprodiSupervisors, getKaprodiSubmissions } from '../../services/kaprodiService.js'

function apiMessage(error, fallback = 'Terjadi kesalahan. Silakan coba lagi.') {
  if (!error?.response) return 'Server tidak dapat dihubungi. Periksa koneksi dan coba lagi.'
  const detail = error.response?.data?.detail
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail) && typeof detail[0]?.msg === 'string') return detail[0].msg
  return fallback
}
function maxQuota(lec) { return Number(lec?.quota?.max_quota ?? 0) }
function usedQuota(lec) { return Number(lec?.quota?.used_quota ?? 0) }
function remaining(lec) { return Number(lec?.quota?.remaining_quota ?? Math.max(maxQuota(lec) - usedQuota(lec), 0)) }
function available(lec, selectedOtherId) { return Boolean(lec?.is_active) && remaining(lec) > 0 && String(lec.id) !== String(selectedOtherId || '') }

export default function PenetapanDosenPembimbingPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [submissions, setSubmissions] = useState([])
  const [lecturers, setLecturers] = useState([])
  const [submissionId, setSubmissionId] = useState(searchParams.get('submission_id') || '')
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function load() { setLoading(true); setError(''); try { const [subs, lecs] = await Promise.all([getKaprodiSubmissions(), getKaprodiLecturers()]); setSubmissions(Array.isArray(subs) ? subs : []); setLecturers(Array.isArray(lecs) ? lecs : []) } catch (err) { setError(apiMessage(err, 'Gagal memuat data penetapan.')) } finally { setLoading(false) } }
  useEffect(() => { load() }, [])

  const eligible = useMemo(() => submissions.filter((s) => s.status === 'menunggu_peninjauan'), [submissions])
  const selected = submissions.find((s) => String(s.id) === String(submissionId)) ?? null
  const selectedSame = p1 && p2 && p1 === p2
  const canSave = Boolean(submissionId && p1 && p2 && !selectedSame && !saving)

  function chooseSubmission(id) { setSubmissionId(id); setP1(''); setP2(''); setError(''); setNotice(''); const next = new URLSearchParams(searchParams); if (id) next.set('submission_id', id); else next.delete('submission_id'); setSearchParams(next, { replace: true }) }

  async function save(e) { e.preventDefault(); if (!canSave) return; setSaving(true); setError(''); setNotice(''); try { await assignKaprodiSupervisors(Number(submissionId), { supervisor_1_id: Number(p1), supervisor_2_id: Number(p2) }); await load(); setP1(''); setP2(''); setNotice('Dosen pembimbing berhasil ditetapkan.') } catch (err) { setError(apiMessage(err, 'Gagal menetapkan dosen pembimbing.')); try { const lec = await getKaprodiLecturers(); setLecturers(Array.isArray(lec) ? lec : []) } catch { /* keep original error */ } } finally { setSaving(false) } }

  return <div className="min-w-0 space-y-6 overflow-x-hidden"><header><h1 className="font-serif text-2xl font-semibold tracking-tight text-brand-900 sm:text-3xl">Penetapan Dosen Pembimbing</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-brand-600">Pilih Pembimbing 1 dan Pembimbing 2 untuk pengajuan yang memenuhi syarat. Sistem memvalidasi status, kuota, dosen aktif, dan pembimbing berbeda secara atomik di backend.</p></header>
    {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</div> : null}{notice ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700" role="status">{notice}</div> : null}
    <section className="rounded-2xl border border-brand-100 bg-white p-5 shadow-soft sm:p-6">
      {loading ? <p className="text-sm text-brand-500">Memuat data penetapan...</p> : eligible.length === 0 ? <p className="rounded-xl border border-dashed border-brand-200 bg-[#FCFAF6] px-4 py-8 text-center text-sm text-brand-500">Belum ada pengajuan berstatus menunggu peninjauan yang memenuhi syarat penetapan.</p> : <form onSubmit={save} className="space-y-5">
        <label className="block"><span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">Pengajuan Judul *</span><select value={submissionId} onChange={(e) => chooseSubmission(e.target.value)} required className="mt-2 w-full rounded-xl border border-brand-200 bg-white px-3 py-2.5 text-sm"><option value="">Pilih pengajuan</option>{eligible.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.student_number}) — {s.title}</option>)}</select></label>
        {selected ? <div className="rounded-xl border border-brand-100 bg-[#FCFAF6] px-4 py-4"><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">Judul tugas akhir</p><p className="mt-1 font-serif text-lg font-semibold text-brand-900">{selected.title}</p><p className="mt-1 text-sm text-brand-600">{selected.full_name} · {selected.student_number} · {selected.study_program || 'Belum tersedia'}</p></div> : null}
        <div className="grid gap-4 md:grid-cols-2">
          <SupervisorPicker label="Pembimbing 1" value={p1} onChange={setP1} lecturers={lecturers} excludedId={p2} required />
          <SupervisorPicker label="Pembimbing 2" value={p2} onChange={setP2} lecturers={lecturers} excludedId={p1} required />
        </div>
        {selectedSame ? <p className="text-sm text-red-700">Pembimbing 1 dan Pembimbing 2 tidak boleh orang yang sama.</p> : null}
        <div className="flex justify-end"><button type="submit" disabled={!canSave} className="rounded-xl bg-brand-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Menyimpan...' : 'Simpan perubahan'}</button></div>
      </form>}
    </section>
  </div>
}

function SupervisorPicker({ label, value, onChange, lecturers, excludedId, required }) {
  return <label className="block min-w-0"><span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">{label}{required ? ' *' : ''}</span><select value={value} onChange={(e) => onChange(e.target.value)} required={required} className="mt-2 w-full rounded-xl border border-brand-200 bg-white px-3 py-2.5 text-sm"><option value="">Pilih dosen</option>{lecturers.map((lec) => { const disabled = !available(lec, excludedId); return <option key={lec.id} value={lec.id} disabled={disabled}>{lec.full_name} ({lec.lecturer_number}) — sisa {remaining(lec)}{!lec.is_active ? ' · Nonaktif' : remaining(lec) <= 0 ? ' · Penuh' : ''}</option> })}</select><div className="mt-2 rounded-lg bg-[#FCFAF6] px-3 py-2 text-xs leading-5 text-brand-500">Pilih dosen aktif dengan sisa kuota. Kuota terpakai/sisa ditampilkan dari database; validasi akhir di backend.</div></label>
}
