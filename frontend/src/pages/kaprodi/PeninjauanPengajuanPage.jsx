import { useEffect, useMemo, useState } from 'react'
import StudentPhoto from '../../components/common/StudentPhoto.jsx'
import { acceptKaprodiSubmission, getKaprodiSubmission, getKaprodiSubmissions, rejectKaprodiSubmission } from '../../services/kaprodiService.js'

const STATUS_LABELS = { menunggu_peninjauan: 'Menunggu peninjauan', diterima: 'Diterima', ditetapkan: 'Ditetapkan', ditolak: 'Ditolak' }

function apiMessage(error, fallback = 'Terjadi kesalahan. Silakan coba lagi.') {
  if (!error?.response) return 'Server tidak dapat dihubungi. Periksa koneksi dan coba lagi.'
  const detail = error.response?.data?.detail
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail) && typeof detail[0]?.msg === 'string') return detail[0].msg
  return fallback
}
function formatDate(value) { if (!value) return 'Belum tersedia'; const d = new Date(value); return Number.isNaN(d.getTime()) ? 'Belum tersedia' : new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d) }
function statusLabel(status) { return STATUS_LABELS[status] ?? status ?? 'Belum tersedia' }
function StatusBadge({ status }) { const cls = status === 'ditetapkan' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : status === 'diterima' ? 'border-blue-200 bg-blue-50 text-blue-700' : status === 'ditolak' ? 'border-red-200 bg-red-50 text-red-700' : 'border-amber-200 bg-amber-50 text-amber-800'; return <span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold ${cls}`}>{statusLabel(status)}</span> }
function DetailField({ label, value }) { return <div className="min-w-0 rounded-xl border border-brand-100 bg-[#FCFAF6] px-4 py-3"><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">{label}</p><p className="mt-1 break-words text-sm leading-6 text-brand-900">{value || 'Belum tersedia'}</p></div> }

export default function PeninjauanPengajuanPage() {
  const [submissions, setSubmissions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [rejectMode, setRejectMode] = useState(false)
  const [rejectNotes, setRejectNotes] = useState('')
  const [acceptMode, setAcceptMode] = useState(false)
  const [saving, setSaving] = useState(false)

  async function load() { setLoading(true); setError(''); try { const data = await getKaprodiSubmissions(); setSubmissions(Array.isArray(data) ? data : []) } catch (err) { setError(apiMessage(err, 'Gagal memuat pengajuan.')) } finally { setLoading(false) } }
  useEffect(() => { load() }, [])

  const filtered = useMemo(() => { const q = search.trim().toLowerCase(); return submissions.filter((s) => (statusFilter === 'all' || s.status === statusFilter) && (!q || String(s.full_name || '').toLowerCase().includes(q) || String(s.student_number || '').toLowerCase().includes(q) || String(s.title || '').toLowerCase().includes(q))) }, [submissions, search, statusFilter])

  async function openDetail(id) { setError(''); setNotice(''); setRejectMode(false); setRejectNotes(''); setAcceptMode(false); setDetailLoading(true); try { const data = await getKaprodiSubmission(id); setDetail(data) } catch (err) { setError(apiMessage(err, 'Gagal memuat detail pengajuan.')) } finally { setDetailLoading(false) } }
  function close() { if (saving) return; setDetail(null); setRejectMode(false); setRejectNotes(''); setAcceptMode(false); setError('') }
  async function accept() { if (!detail || saving || detail.status !== 'menunggu_peninjauan') return; setSaving(true); setError(''); try { const updated = await acceptKaprodiSubmission(detail.id); const st = updated?.status || 'diterima'; if (st === 'ditetapkan') setNotice('Judul diterima. Sistem otomatis menetapkan dosen pembimbing berdasarkan pilihan mahasiswa dan ketersediaan kuota.'); else setNotice('Judul diterima. Sistem akan otomatis menetapkan dosen pembimbing jika pilihan sudah ada dan kuota tersedia. Jika belum, mahasiswa dapat memilih dosen pembimbing.'); setDetail((prev) => ({ ...(prev || {}), ...(updated || {}), status: st })); setAcceptMode(false); await load(); } catch (err) { setError(apiMessage(err, 'Gagal menerima pengajuan.')) } finally { setSaving(false) } }
  async function reject(e) { e.preventDefault(); if (!detail || saving || detail.status !== 'menunggu_peninjauan') return; const notes = rejectNotes.trim(); if (!notes) { setError('Alasan penolakan wajib diisi.'); return } setSaving(true); setError(''); try { const updated = await rejectKaprodiSubmission(detail.id, notes); setNotice('Pengajuan ditolak.'); setDetail((prev) => ({ ...(prev || {}), ...(updated || {}), status: updated?.status || 'ditolak', notes: updated?.notes ?? notes })); setRejectMode(false); await load(); } catch (err) { setError(apiMessage(err, 'Gagal menolak pengajuan.')) } finally { setSaving(false) } }

  return <div className="min-w-0 space-y-6 overflow-x-hidden"><header><h1 className="font-serif text-2xl font-semibold tracking-tight text-brand-900 sm:text-3xl">Peninjauan Pengajuan</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-brand-600">Periksa judul, deskripsi penelitian, dan status pengajuan mahasiswa.</p></header>
    {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</div> : null}{notice ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700" role="status">{notice}</div> : null}
    <section className="rounded-2xl border border-brand-100 bg-white shadow-soft"><div className="grid gap-3 border-b border-brand-100 px-5 py-4 sm:grid-cols-[1fr_200px] sm:px-6"><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama, NIM, atau judul..." className="rounded-xl border border-brand-200 bg-[#FCFAF6] px-3 py-2.5 text-sm outline-none focus:border-brand-500" /><select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-xl border border-brand-200 bg-white px-3 py-2.5 text-sm"><option value="all">Semua status</option><option value="menunggu_peninjauan">Menunggu peninjauan</option><option value="diterima">Diterima</option><option value="ditetapkan">Ditetapkan</option><option value="ditolak">Ditolak</option></select></div><div className="overflow-x-auto px-5 py-5 sm:px-6">{loading ? <p className="py-8 text-center text-sm text-brand-500">Memuat pengajuan...</p> : filtered.length === 0 ? <p className="rounded-xl border border-dashed border-brand-200 bg-[#FCFAF6] px-4 py-8 text-center text-sm text-brand-500">Belum ada pengajuan yang cocok.</p> : <table className="min-w-[1200px] w-full border-collapse text-left text-sm"><thead><tr className="border-b border-brand-200 text-[11px] uppercase tracking-[0.12em] text-brand-500"><th className="px-3 py-3">No</th><th className="px-3 py-3">Nama Mahasiswa</th><th className="px-3 py-3">NIM</th><th className="px-3 py-3">Program Studi</th><th className="px-3 py-3">Judul Tugas Akhir</th><th className="px-3 py-3">Deskripsi Penelitian</th><th className="px-3 py-3">Tanggal Pengajuan</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Aksi</th></tr></thead><tbody className="divide-y divide-brand-100">{filtered.map((item, idx) => <tr key={item.id} className="align-top"><td className="px-3 py-4 text-brand-500">{idx + 1}</td><td className="px-3 py-4"><div className="flex min-w-[180px] items-center gap-3"><StudentPhoto studentId={item.student_id} photoUrl={item.profile_photo_url} name={item.full_name} size="sm" /><span className="font-medium text-brand-900">{item.full_name}</span></div></td><td className="px-3 py-4 text-brand-700">{item.student_number}</td><td className="px-3 py-4 text-brand-700">{item.study_program || 'Belum tersedia'}</td><td className="max-w-[240px] px-3 py-4 font-medium leading-6 text-brand-900">{item.title}</td><td className="max-w-[300px] px-3 py-4 text-xs leading-5 text-brand-500 line-clamp-3">{item.research_description}</td><td className="px-3 py-4 whitespace-nowrap text-brand-700">{formatDate(item.submitted_at)}</td><td className="px-3 py-4"><StatusBadge status={item.status} /></td><td className="px-3 py-4"><button type="button" onClick={() => openDetail(item.id)} className="rounded-lg border border-brand-200 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50">Detail</button></td></tr>)}</tbody></table>}</div></section>

    {detail || detailLoading ? <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-brand-950/40 p-4 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-label="Detail pengajuan" onClick={close}><div className="my-4 w-full max-w-3xl rounded-2xl border border-brand-100 bg-white shadow-soft" onClick={(e) => e.stopPropagation()}><div className="flex items-start justify-between gap-3 border-b border-brand-100 px-5 py-4 sm:px-6"><h2 className="font-serif text-lg font-semibold text-brand-900">Detail Pengajuan</h2><button type="button" onClick={close} className="rounded-lg px-2 py-1 text-brand-500 hover:bg-[#F7F2EA]" aria-label="Tutup">x</button></div><div className="space-y-4 px-5 py-5 sm:px-6">{detailLoading ? <p className="text-sm text-brand-500">Memuat detail...</p> : <>
      <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-4"><StudentPhoto studentId={detail.student_id} photoUrl={detail.profile_photo_url} name={detail.full_name} size="lg" /><div><h3 className="font-serif text-xl font-semibold text-brand-900">{detail.title}</h3><p className="mt-1 text-sm text-brand-500">{detail.full_name} Â· {detail.student_number}</p></div></div><StatusBadge status={detail.status} /></div>
      <div className="grid gap-3 sm:grid-cols-3"><DetailField label="Program Studi" value={detail.study_program} /><DetailField label="Tanggal Pengajuan" value={formatDate(detail.submitted_at)} /><DetailField label="ID Pengajuan" value={`#${detail.id}`} /></div>
      <DetailField label="Deskripsi Penelitian" value={detail.research_description} />
      {detail.supervisor_1 || detail.supervisor_2 ? <div className="grid gap-3 sm:grid-cols-2"><DetailField label="Pembimbing 1" value={detail.supervisor_1?.full_name} /><DetailField label="Pembimbing 2" value={detail.supervisor_2?.full_name} /></div> : null}
      {detail.notes ? <DetailField label="Catatan / alasan penolakan" value={detail.notes} /> : null}
      {detail.status === 'menunggu_peninjauan' ? <div className="flex flex-wrap gap-2 border-t border-brand-100 pt-4">
        <button type="button" disabled={saving} onClick={() => { setAcceptMode((v) => !v); setRejectMode(false); setError('') }} className="rounded-lg border border-green-200 px-4 py-2 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:opacity-60">Terima Judul</button>
        <button type="button" disabled={saving} onClick={() => { setRejectMode((v) => !v); setAcceptMode(false); setError('') }} className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60">Tolak Judul</button>
      </div> : null}
      {acceptMode && detail.status === 'menunggu_peninjauan' ? <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50 p-4">
        <p className="text-sm font-semibold text-brand-900">Konfirmasi penerimaan judul</p>
        <p className="text-sm leading-6 text-brand-700">Judul akan diterima. Setelah itu sistem akan <span className="font-semibold">otomatis</span> memeriksa kuota dan menetapkan dosen pembimbing jika mahasiswa sudah memilih dan kuota tersedia. Jika kuota penuh, mahasiswa akan diminta memilih dosen pengganti. Kaprodi tidak perlu menyetujui pilihan dosen secara manual. Lanjutkan?</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setAcceptMode(false)} disabled={saving} className="rounded-lg border border-brand-200 px-3 py-2 text-sm font-semibold text-brand-700 disabled:opacity-50">Batal</button>
          <button type="button" onClick={accept} disabled={saving} className="rounded-lg bg-[#16A34A] px-3 py-2 text-sm font-semibold text-white hover:bg-[#15803D] disabled:opacity-60">{saving ? 'Memproses...' : 'Ya, Terima Judul'}</button>
        </div>
      </div> : null}
      {rejectMode && detail.status === 'menunggu_peninjauan' ? <form onSubmit={reject} className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4"><label className="block text-sm font-semibold text-brand-800">Catatan / alasan penolakan *<textarea required value={rejectNotes} onChange={(e) => setRejectNotes(e.target.value)} rows={4} className="mt-2 w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-sm outline-none" /></label><div className="flex justify-end gap-2"><button type="button" onClick={() => setRejectMode(false)} disabled={saving} className="rounded-lg border border-brand-200 px-3 py-2 text-sm font-semibold text-brand-700 disabled:opacity-50">Batal</button><button type="submit" disabled={saving || !rejectNotes.trim()} className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60">{saving ? 'Menyimpan...' : 'Tolak Pengajuan'}</button></div></form> : null}
    </>}</div></div></div> : null}</div>
}

