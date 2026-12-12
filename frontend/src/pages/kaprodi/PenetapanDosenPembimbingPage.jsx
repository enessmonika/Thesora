import { useEffect, useMemo, useState } from 'react'

import api from '../../services/api.js'

function apiMessage(error, fallback = 'Terjadi kesalahan. Silakan coba lagi.') {
  if (!error?.response) return 'Server tidak dapat dihubungi. Periksa koneksi dan coba lagi.'
  const detail = error.response?.data?.detail
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail) && typeof detail[0]?.msg === 'string') return detail[0].msg
  return fallback
}

const STATUS_LABEL = {
  menunggu_peninjauan: 'Menunggu proses otomatis',
  disetujui: 'Ditetapkan otomatis',
  perlu_perbaikan: 'Perlu pilih dosen pengganti',
}
function fmtDate(v) { if (!v) return '-'; const d = new Date(v); return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString('id-ID') }
function lecName(l) { return l?.full_name || '-' }
function quotaText(l) { return `${l?.used_quota ?? 0} terpakai / ${l?.max_quota ?? 0} maks (sisa ${l?.remaining_quota ?? 0})` }
function submissionStatusLabel(s) {
  if (s === 'diterima') return 'Judul diterima'
  if (s === 'ditetapkan') return 'Ditetapkan'
  if (s === 'menunggu_peninjauan') return 'Judul menunggu peninjauan'
  if (s === 'ditolak') return 'Judul ditolak'
  return s || '-'
}

export default function PenetapanDosenPembimbingPage() {
  const [needsFix, setNeedsFix] = useState([])
  const [approved, setApproved] = useState([])
  const [pending, setPending] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [tab, setTab] = useState('perlu_perbaikan') // perlu_perbaikan | disetujui | menunggu_peninjauan

  async function loadAll() {
    setLoading(true)
    setError('')
    try {
      const [fixRes, okRes, pendingRes] = await Promise.all([
        api.get('/api/kaprodi/supervisor-selection-requests', { params: { selection_status: 'perlu_perbaikan' } }),
        api.get('/api/kaprodi/supervisor-selection-requests', { params: { selection_status: 'disetujui' } }),
        api.get('/api/kaprodi/supervisor-selection-requests', { params: { selection_status: 'menunggu_peninjauan' } }),
      ])
      setNeedsFix(Array.isArray(fixRes.data) ? fixRes.data : [])
      setApproved(Array.isArray(okRes.data) ? okRes.data : [])
      setPending(Array.isArray(pendingRes.data) ? pendingRes.data : [])
    } catch (err) {
      setError(apiMessage(err, 'Gagal memuat data penetapan pembimbing.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadAll() }, [])

  const source = tab === 'disetujui' ? approved : tab === 'menunggu_peninjauan' ? pending : needsFix
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return source
    return source.filter((item) => {
      const hay = [item.student?.full_name, item.student?.student_number, item.student?.study_program, item.submission?.title, item.supervisor_1?.full_name, item.supervisor_2?.full_name].filter(Boolean).join(' ').toLowerCase()
      return hay.includes(needle)
    })
  }, [source, q])

  return (
    <div className="min-w-0 space-y-6 overflow-x-hidden">
      <header>
        <h1 className="font-serif text-2xl font-semibold tracking-tight text-brand-900 sm:text-3xl">Monitoring Pembimbing</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-brand-600">Penetapan dosen pembimbing dilakukan otomatis oleh sistem setelah Kaprodi menyetujui judul. Kaprodi tidak perlu menyetujui pilihan dosen secara manual. Halaman ini menampilkan hasil otomatis dan mahasiswa yang perlu memilih dosen pengganti.</p>
      </header>

      {error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</div> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <button type="button" onClick={() => setTab('perlu_perbaikan')} className={`rounded-xl border p-4 text-left shadow-soft ${tab === 'perlu_perbaikan' ? 'border-amber-300 bg-amber-50' : 'border-brand-100 bg-white'}`}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">Perlu dosen pengganti</p>
          <p className="mt-2 font-serif text-2xl font-semibold text-brand-900">{loading ? '-' : needsFix.length}</p>
        </button>
        <button type="button" onClick={() => setTab('disetujui')} className={`rounded-xl border p-4 text-left shadow-soft ${tab === 'disetujui' ? 'border-emerald-300 bg-emerald-50' : 'border-brand-100 bg-white'}`}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">Ditetapkan otomatis</p>
          <p className="mt-2 font-serif text-2xl font-semibold text-brand-900">{loading ? '-' : approved.length}</p>
        </button>
        <button type="button" onClick={() => setTab('menunggu_peninjauan')} className={`rounded-xl border p-4 text-left shadow-soft ${tab === 'menunggu_peninjauan' ? 'border-blue-300 bg-blue-50' : 'border-brand-100 bg-white'}`}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">Menunggu proses / judul</p>
          <p className="mt-2 font-serif text-2xl font-semibold text-brand-900">{loading ? '-' : pending.length}</p>
        </button>
      </div>

      <section className="rounded-2xl border border-brand-100 bg-white shadow-soft">
        <div className="flex flex-col gap-3 border-b border-brand-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h2 className="font-serif text-lg font-semibold text-brand-900">
              {tab === 'disetujui' ? 'Hasil Penetapan Otomatis' : tab === 'menunggu_peninjauan' ? 'Pilihan Menunggu Proses Otomatis' : 'Mahasiswa Perlu Memilih Dosen Pengganti'}
            </h2>
            <p className="mt-1 text-sm text-brand-500">
              {tab === 'disetujui'
                ? 'Daftar mahasiswa yang pembimbingnya sudah ditetapkan otomatis oleh sistem.'
                : tab === 'menunggu_peninjauan'
                  ? 'Pilihan dosen sudah dikirim mahasiswa; penetapan otomatis berjalan saat judul disetujui dan kuota tersedia.'
                  : 'Pilihan dosen ditolak otomatis karena kuota penuh/tidak tersedia. Mahasiswa harus memilih dosen pengganti (sistem tidak mengganti otomatis).'}
            </p>
          </div>
          <div className="flex gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari mahasiswa/judul/dosen..." className="w-full rounded-xl border border-brand-200 bg-[#FCFAF6] px-3 py-2.5 text-sm outline-none focus:border-brand-500 sm:w-72" />
            <button type="button" onClick={loadAll} className="rounded-lg border border-brand-200 px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-50">Muat ulang</button>
          </div>
        </div>

        <div className="overflow-x-auto px-5 py-5 sm:px-6">
          {loading ? <p className="py-8 text-center text-sm text-brand-500">Memuat data...</p>
            : filtered.length === 0 ? <p className="rounded-xl border border-dashed border-brand-200 bg-[#FCFAF6] px-4 py-8 text-center text-sm text-brand-500">Tidak ada data pada kategori ini.</p>
            : <table className="min-w-[1180px] w-full border-collapse text-left text-sm">
                <thead><tr className="border-b border-brand-200 text-[11px] uppercase tracking-[0.12em] text-brand-500">
                  <th className="px-3 py-3">Mahasiswa</th><th className="px-3 py-3">Judul</th><th className="px-3 py-3">Pembimbing 1</th><th className="px-3 py-3">Pembimbing 2</th><th className="px-3 py-3">Status Judul</th><th className="px-3 py-3">Status Pembimbing</th><th className="px-3 py-3">Waktu</th>
                </tr></thead>
                <tbody className="divide-y divide-brand-100">
                  {filtered.map((item) => (
                    <tr key={item.id} className="align-top">
                      <td className="px-3 py-4"><p className="font-medium text-brand-900">{item.student?.full_name || '-'}</p><p className="text-xs text-brand-500">{item.student?.student_number || '-'}</p><p className="text-xs text-brand-500">{item.student?.study_program || '-'}</p></td>
                      <td className="max-w-[260px] px-3 py-4"><p className="font-medium leading-6 text-brand-900">{item.submission?.title || '-'}</p></td>
                      <td className="px-3 py-4"><p className="font-medium text-brand-900">{lecName(item.supervisor_1)}</p><p className="text-xs text-brand-500">{quotaText(item.supervisor_1)}</p></td>
                      <td className="px-3 py-4"><p className="font-medium text-brand-900">{lecName(item.supervisor_2)}</p><p className="text-xs text-brand-500">{quotaText(item.supervisor_2)}</p></td>
                      <td className="px-3 py-4 text-brand-700">{submissionStatusLabel(item.submission?.status)}</td>
                      <td className="px-3 py-4">
                        <span className={`inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold ${item.status === 'disetujui' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : item.status === 'perlu_perbaikan' ? 'border-red-200 bg-red-50 text-red-700' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>{STATUS_LABEL[item.status] || item.status}</span>
                        {item.review_notes ? <p className="mt-2 max-w-[260px] text-xs leading-5 text-brand-500">{item.review_notes}</p> : null}
                      </td>
                      <td className="px-3 py-4 whitespace-nowrap text-xs text-brand-600"><p>Kirim: {fmtDate(item.requested_at)}</p><p>Proses: {fmtDate(item.reviewed_at)}</p></td>
                    </tr>
                  ))}
                </tbody>
              </table>}
        </div>
      </section>

      <p className="text-xs text-brand-500">Catatan: Kaprodi hanya meninjau judul. Jika kuota penuh saat judul disetujui, sistem otomatis menolak pilihan tersebut dan mahasiswa diminta memilih dosen pengganti yang tersedia. Batas maksimal 5 mahasiswa per dosen tetap diberlakukan.</p>
    </div>
  )
}
