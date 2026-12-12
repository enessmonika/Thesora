import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import api from '../../services/api.js'

function apiMessage(error, fallback = 'Terjadi kesalahan. Silakan coba lagi.') {
  if (!error?.response) return 'Server tidak dapat dihubungi. Periksa koneksi dan coba lagi.'
  const detail = error.response?.data?.detail
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail) && typeof detail[0]?.msg === 'string') return detail[0].msg
  return fallback
}

const STATUS_LABEL = { menunggu_peninjauan: 'Menunggu Peninjauan', disetujui: 'Disetujui', perlu_perbaikan: 'Perlu Perbaikan' }
function fmtDate(v) { if (!v) return '-'; const d = new Date(v); return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString('id-ID') }
function lecName(l) { return l?.full_name || '-' }
function quotaText(l) { return `${l?.used_quota ?? 0} + ${l?.reserved_quota ?? 0} reservasi / ${l?.max_quota ?? 0}; sisa ${l?.remaining_quota ?? 0}` }

export default function PenetapanDosenPembimbingPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [items, setItems] = useState([])
  const [approved, setApproved] = useState([])
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || 'menunggu_peninjauan')
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [returnNotes, setReturnNotes] = useState({})
  const [selectedId, setSelectedId] = useState(searchParams.get('request_id') || '')

  async function load() {
    setLoading(true); setError('')
    try {
      const [pendingRes, approvedRes] = await Promise.all([
        api.get('/api/kaprodi/supervisor-selection-requests', { params: { selection_status: statusFilter === 'disetujui' ? 'disetujui' : 'menunggu_peninjauan' } }),
        api.get('/api/kaprodi/supervisor-selection-requests', { params: { selection_status: 'disetujui' } }),
      ])
      setItems(Array.isArray(pendingRes.data) ? pendingRes.data : [])
      setApproved(Array.isArray(approvedRes.data) ? approvedRes.data : [])
    } catch (err) { setError(apiMessage(err, 'Gagal memuat pilihan pembimbing.')) } finally { setLoading(false) }
  }

  useEffect(() => { load() }, [statusFilter])

  const filtered = useMemo(() => items, [items])
  const selected = items.find((x) => String(x.id) === String(selectedId)) ?? null

  function setParam(k,v) { const next = new URLSearchParams(searchParams); if (v) next.set(k,v); else next.delete(k); setSearchParams(next,{replace:true}) }

  async function approve(id) {
    if (savingId) return
    setSavingId(`approve-${id}`); setError(''); setNotice('')
    try { await api.post(`/api/kaprodi/supervisor-selection-requests/${id}/approve`); setNotice('Pilihan dosen pembimbing disetujui.'); await load(); setStatusFilter('disetujui') }
    catch (err) { setError(apiMessage(err, 'Gagal menyetujui pilihan.')) } finally { setSavingId('') }
  }

  async function returnForFix(id) {
    if (savingId) return
    const notes = String(returnNotes[id] || '').trim()
    if (!notes) { setError('Alasan pengembalian wajib diisi.'); return }
    setSavingId(`return-${id}`); setError(''); setNotice('')
    try { await api.post(`/api/kaprodi/supervisor-selection-requests/${id}/return`, { notes }); setNotice('Pilihan dikembalikan untuk perbaikan.'); await load() }
    catch (err) { setError(apiMessage(err, 'Gagal mengembalikan pilihan.')) } finally { setSavingId('') }
  }

  const source = statusFilter === 'disetujui' ? approved : filtered

  return <div className="min-w-0 space-y-6 overflow-x-hidden">
    <header><h1 className="font-serif text-2xl font-semibold tracking-tight text-brand-900 sm:text-3xl">Peninjauan Pilihan Dosen Pembimbing</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-brand-600">Tinjau pilihan P1/P2 mahasiswa. Kaprodi dapat menyetujui pilihan apa adanya atau mengembalikan dengan alasan. Kaprodi tidak mengganti P1/P2 secara diam-diam.</p></header>
    {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</div> : null}
    {notice ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700" role="status">{notice}</div> : null}

    <div className="flex flex-wrap gap-2">
      {[{k:'menunggu_peninjauan',t:'Menunggu Peninjauan'},{k:'disetujui',t:'Disetujui'}].map((s) => <button key={s.k} type="button" onClick={() => { setStatusFilter(s.k); setParam('status',s.k) }} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${statusFilter===s.k ? 'bg-brand-900 text-white' : 'border border-brand-200 text-brand-700'}`}>{s.t}</button>)}
    </div>

    <section className="rounded-2xl border border-brand-100 bg-white p-5 shadow-soft sm:p-6">
      {loading ? <p className="text-sm text-brand-500">Memuat pilihan pembimbing...</p> : source.length === 0 ? <p className="rounded-xl border border-dashed border-brand-200 bg-[#FCFAF6] px-4 py-8 text-center text-sm text-brand-500">Belum ada permintaan pilihan pembimbing untuk status ini.</p> : <div className="space-y-4">
        {source.map((item) => { const isPending = item.status === 'menunggu_peninjauan'; return <article key={item.id} className="rounded-2xl border border-brand-100 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-serif text-lg font-semibold text-brand-900">{item.submission?.title || '-'}</p><p className="mt-1 text-sm text-brand-600">{item.student?.full_name || '-'} ({item.student?.student_number || '-'}) — {item.student?.study_program || '-'}</p><p className="mt-1 text-xs text-brand-500">ID pengajuan pilihan #{item.id}; ID judul {item.submission_id}; Tanggal {fmtDate(item.requested_at)}; Status {STATUS_LABEL[item.status] || item.status}</p></div><span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">{STATUS_LABEL[item.status] || item.status}</span></div>
          <div className="mt-3 rounded-xl bg-[#FCFAF6] p-3 text-sm text-brand-700"><p className="font-semibold">Deskripsi penelitian</p><p className="mt-1 whitespace-pre-line">{item.submission?.research_description || '-'}</p></div>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-brand-100 p-3"><p className="font-semibold text-brand-900">Pembimbing 1: {lecName(item.supervisor_1)}</p><p className="mt-1 text-xs text-brand-500">Kuota: {quotaText(item.supervisor_1)}</p></div>
            <div className="rounded-xl border border-brand-100 p-3"><p className="font-semibold text-brand-900">Pembimbing 2: {lecName(item.supervisor_2)}</p><p className="mt-1 text-xs text-brand-500">Kuota: {quotaText(item.supervisor_2)}</p></div>
          </div>
          {item.review_notes ? <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Catatan Kaprodi: {item.review_notes}</p> : null}
          {isPending ? <div className="mt-4 space-y-3"><div className="flex flex-wrap justify-end gap-2"><button type="button" disabled={Boolean(savingId)} onClick={() => approve(item.id)} className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">{savingId===`approve-${item.id}` ? 'Memproses...' : 'Setujui Pilihan Pembimbing'}</button></div><label className="block"><span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">Alasan kembalikan untuk perbaikan *</span><textarea value={returnNotes[item.id] || ''} onChange={(e) => setReturnNotes((p)=>({...p,[item.id]:e.target.value}))} rows={2} className="mt-2 w-full rounded-xl border border-brand-200 px-3 py-2.5 text-sm" placeholder="Contoh: pilihan tidak sesuai ketersediaan; silakan pilih ulang." /></label><div className="flex justify-end"><button type="button" disabled={Boolean(savingId) || !String(returnNotes[item.id] || '').trim()} onClick={() => returnForFix(item.id)} className="rounded-xl border border-red-300 px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">{savingId===`return-${item.id}` ? 'Memproses...' : 'Kembalikan untuk Perbaikan'}</button></div></div> : null}
        </article> })}
      </div>}
    </section>
  </div>
}
