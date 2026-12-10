import { useEffect, useMemo, useState } from 'react'
import { getKaprodiLecturers, updateKaprodiLecturer } from '../../services/lecturerService.js'

function apiMessage(error, fallback = 'Terjadi kesalahan. Silakan coba lagi.') {
  if (!error?.response) return 'Server tidak dapat dihubungi. Periksa koneksi dan coba lagi.'
  const detail = error.response?.data?.detail
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail) && typeof detail[0]?.msg === 'string') return detail[0].msg
  return fallback
}
function maxQuota(row) { return Number(row?.quota?.max_quota ?? 0) }
function usedQuota(row) { return Number(row?.quota?.used_quota ?? 0) }
function remaining(row) { return Number(row?.quota?.remaining_quota ?? Math.max(maxQuota(row) - usedQuota(row), 0)) }
function statusOf(row) { if (!row?.is_active) return 'Nonaktif'; return remaining(row) > 0 ? 'Tersedia' : 'Penuh' }
function valueOrFallback(value) { return value === null || value === undefined || value === '' ? 'Belum tersedia' : String(value) }

export default function KuotaBimbinganPage() {
  const [lecturers, setLecturers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState(null)
  const [maxQuotaDraft, setMaxQuotaDraft] = useState('0')
  const [saving, setSaving] = useState(false)

  async function load() { setLoading(true); setError(''); try { const data = await getKaprodiLecturers(); setLecturers(Array.isArray(data) ? data : []) } catch (err) { setError(apiMessage(err, 'Gagal memuat kuota bimbingan.')) } finally { setLoading(false) } }
  useEffect(() => { load() }, [])

  const filtered = useMemo(() => { const q = search.trim().toLowerCase(); if (!q) return lecturers; return lecturers.filter((l) => String(l.full_name || '').toLowerCase().includes(q) || String(l.lecturer_number || '').toLowerCase().includes(q)) }, [lecturers, search])

  function open(row) { setEditing(row); setMaxQuotaDraft(String(maxQuota(row))); setError(''); setNotice('') }
  function cancel() { setEditing(null); setMaxQuotaDraft('0'); setError('') }

  async function save(e) {
    e.preventDefault(); if (!editing || saving) return
    const max = Number(maxQuotaDraft); const used = usedQuota(editing)
    if (!Number.isInteger(max) || max < 0) { setError('Kuota maksimal harus bilangan bulat minimal 0.'); return }
    if (max < used) { setError('Kuota maksimal tidak boleh lebih kecil dari kuota terpakai.'); return }
    setSaving(true); setError('')
    const payload = { lecturer_number: editing.lecturer_number, full_name: editing.full_name, email: editing.email || null, faculty: editing.faculty || null, study_program: editing.study_program || null, is_active: Boolean(editing.is_active), max_quota: max }
    try { await updateKaprodiLecturer(editing.id, payload); await load(); cancel(); setNotice('Kuota bimbingan berhasil disimpan.') } catch (err) { setError(apiMessage(err, 'Gagal menyimpan kuota.')) } finally { setSaving(false) }
  }

  return <div className="min-w-0 space-y-6 overflow-x-hidden"><header><h1 className="font-serif text-2xl font-semibold tracking-tight text-brand-900 sm:text-3xl">Kuota Bimbingan</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-brand-600">Atur kuota maksimal per dosen. Kuota terpakai diisi sistem dari penetapan pembimbing; perubahan kuota tidak menghapus penetapan yang sudah ada.</p></header>
    {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</div> : null}{notice ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700" role="status">{notice}</div> : null}
    <section className="rounded-2xl border border-brand-100 bg-white shadow-soft"><div className="border-b border-brand-100 px-5 py-4 sm:px-6"><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama atau NIP..." className="w-full rounded-xl border border-brand-200 bg-[#FCFAF6] px-3 py-2.5 text-sm outline-none focus:border-brand-500" /></div><div className="overflow-x-auto px-5 py-5 sm:px-6">{loading ? <p className="py-8 text-center text-sm text-brand-500">Memuat kuota...</p> : filtered.length === 0 ? <p className="rounded-xl border border-dashed border-brand-200 bg-[#FCFAF6] px-4 py-8 text-center text-sm text-brand-500">Belum ada data dosen.</p> : <table className="min-w-[1200px] w-full border-collapse text-left text-sm"><thead><tr className="border-b border-brand-200 text-[11px] uppercase tracking-[0.12em] text-brand-500"><th className="px-3 py-3">No</th><th className="px-3 py-3">Nama Dosen</th><th className="px-3 py-3">NIP</th><th className="px-3 py-3">Fakultas</th><th className="px-3 py-3">Program Studi</th><th className="px-3 py-3">Kuota Maksimal</th><th className="px-3 py-3">Kuota Terpakai</th><th className="px-3 py-3">Sisa Kuota</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Aksi</th></tr></thead><tbody className="divide-y divide-brand-100">{filtered.map((row, idx) => <tr key={row.id} className="align-top"><td className="px-3 py-4 text-brand-500">{idx + 1}</td><td className="px-3 py-4 font-medium text-brand-900">{valueOrFallback(row.full_name)}</td><td className="px-3 py-4 text-brand-700">{valueOrFallback(row.lecturer_number)}</td><td className="px-3 py-4 text-brand-700">{valueOrFallback(row.faculty)}</td><td className="px-3 py-4 text-brand-700">{valueOrFallback(row.study_program)}</td><td className="px-3 py-4">{maxQuota(row)}</td><td className="px-3 py-4">{usedQuota(row)}</td><td className="px-3 py-4">{remaining(row)}</td><td className="px-3 py-4"><span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold ${statusOf(row) === 'Tersedia' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : statusOf(row) === 'Penuh' ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-brand-100 bg-brand-50 text-brand-600'}`}>{statusOf(row)}</span></td><td className="px-3 py-4"><button type="button" onClick={() => open(row)} className="rounded-lg border border-brand-200 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50">Ubah kuota</button></td></tr>)}</tbody></table>}</div></section>

    {editing ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-950/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Ubah kuota" onClick={cancel}><div className="w-full max-w-md rounded-2xl border border-brand-100 bg-white p-5 shadow-soft" onClick={(e) => e.stopPropagation()}><h2 className="font-serif text-lg font-semibold text-brand-900">Ubah Kuota Bimbingan</h2><p className="mt-1 text-sm text-brand-500">{editing.full_name}</p><form onSubmit={save} className="mt-4 space-y-4"><div className="rounded-xl border border-brand-100 bg-[#FCFAF6] px-4 py-3 text-sm text-brand-600">Kuota terpakai: <span className="font-semibold text-brand-900">{usedQuota(editing)}</span> · Sisa kuota: <span className="font-semibold text-brand-900">{remaining(editing)}</span></div><label className="block"><span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">Kuota maksimal *</span><input type="number" min={usedQuota(editing)} step="1" value={maxQuotaDraft} onChange={(e) => setMaxQuotaDraft(e.target.value)} required className="mt-2 w-full rounded-xl border border-brand-200 px-3 py-2.5 text-sm outline-none" /></label><div className="flex justify-end gap-2"><button type="button" onClick={cancel} disabled={saving} className="rounded-lg border border-brand-200 px-4 py-2 text-sm font-semibold text-brand-700">Batalkan perubahan</button><button type="submit" disabled={saving} className="rounded-lg bg-brand-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{saving ? 'Menyimpan...' : 'Simpan perubahan'}</button></div></form></div></div> : null}</div>
}
