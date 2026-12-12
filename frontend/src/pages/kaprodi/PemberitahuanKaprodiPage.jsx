import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getKaprodiNotificationDetail, getKaprodiNotifications, markAllKaprodiNotificationsRead, markKaprodiNotificationRead } from '../../services/notificationService.js'
import { NOTIFICATIONS_UPDATED_EVENT } from '../../services/notificationRealtime.js'

function formatDateTime(value) {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(date)
}

function categoryLabel(eventType, targetType) {
  const map = {
    submission_created: 'Pengajuan Baru',
    submission_approved: 'Pengajuan Disetujui',
    submission_rejected: 'Pengajuan Ditolak',
    supervisor_assigned: 'Penetapan Pembimbing',
    supervisor_selection_submitted: 'Pilihan Pembimbing Menunggu Peninjauan',
    supervisor_selection_resubmitted: 'Pilihan Pembimbing Dikirim Ulang',
    supervisor_selection_approved: 'Pilihan Pembimbing Disetujui',
    supervisor_selection_returned: 'Pilihan Pembimbing Perlu Perbaikan',
    submission_status_changed: 'Perubahan Status',
  }
  if (eventType && map[eventType]) return map[eventType]
  if (targetType === 'all_students') return 'Broadcast (lama)'
  if (targetType === 'selected_students') return 'Manual (lama)'
  return 'Notifikasi'
}

function targetLabel(type) {
  if (type === 'all_students') return 'Semua mahasiswa'
  if (type === 'selected_students') return 'Mahasiswa tertentu'
  if (type === 'system_event') return 'Otomatis (sistem)'
  return type || '-'
}

export default function PemberitahuanKaprodiPage() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [detailOpen, setDetailOpen] = useState(false)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [detail, setDetail] = useState(null)

  async function load() {
    setLoading(true)
    setError('')
    try {
      const data = await getKaprodiNotifications({ limit: 100, offset: 0 })
      setItems(Array.isArray(data) ? data : [])
    } catch (err) {
      const status = err?.response?.status
      const msg = err?.response?.data?.detail
      if (status === 404) {
        setItems([])
        setError('Layanan notifikasi belum tersedia. Pastikan backend terbaru sedang berjalan.')
      } else {
        setItems([])
        setError(msg || 'Gagal memuat notifikasi.')
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  useEffect(() => {
    function onUpdate() { load() }
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdate)
    return () => window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdate)
  }, [])

  async function openDetail(id) {
    setDetailOpen(true)
    setDetail(null)
    setDetailError('')
    setDetailLoading(true)
    try {
      const data = await getKaprodiNotificationDetail(id)
      setDetail(data)
      const source = items.find((item) => item.id === id)
      if (source && !source.is_read) {
        await markKaprodiNotificationRead(id)
        setItems((prev) => prev.map((n) => n.id === id ? { ...n, is_read: true, read_count: (n.read_count || 0) + 1, unread_count: Math.max((n.unread_count || 0) - 1, 0) } : n))
        window.dispatchEvent(new CustomEvent('thesora:notifications-updated'))
      }
    } catch (err) {
      const status = err?.response?.status
      setDetailError(status === 404 ? 'Detail notifikasi tidak ditemukan.' : (err?.response?.data?.detail || 'Gagal memuat detail notifikasi.'))
    } finally {
      setDetailLoading(false)
    }
  }

  async function markAll() {
    try {
      await markAllKaprodiNotificationsRead()
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true, read_count: n.recipient_count || n.read_count || 0, unread_count: 0 })))
      window.dispatchEvent(new CustomEvent('thesora:notifications-updated'))
    } catch {
      // status bisa dicoba ulang
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-brand-100 bg-white shadow-soft overflow-hidden">
        <div className="border-b border-brand-100 px-5 py-4 sm:px-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Komunikasi</p>
            <h2 className="mt-1 font-serif text-2xl font-semibold tracking-tight text-brand-900">Pemberitahuan</h2>
            <p className="mt-1 text-sm text-brand-600">Notifikasi otomatis dari aktivitas sistem Thesora. Daftar ini diperbarui ketika ada peristiwa penting.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={load} className="inline-flex items-center justify-center rounded-xl border border-brand-200 bg-white px-4 py-2.5 text-sm font-medium text-brand-700 hover:bg-brand-50">Muat Ulang</button>
            <button type="button" onClick={markAll} className="inline-flex items-center justify-center rounded-xl bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800">Tandai semua dibaca</button>
          </div>
        </div>

        <div className="px-5 py-4 sm:px-6">
          {error ? <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{error}</div> : null}
          {loading ? <p className="text-sm text-brand-500">Memuat notifikasi...</p> : null}

          {!loading && items.length === 0 && !error ? (
            <div className="rounded-xl border border-dashed border-brand-200 bg-brand-50/40 px-5 py-10 text-center">
              <p className="text-sm font-medium text-brand-800">Belum ada notifikasi.</p>
              <p className="mt-1 text-sm text-brand-500">Notifikasi akan muncul otomatis saat ada pengajuan judul, penolakan, atau penetapan pembimbing.</p>
            </div>
          ) : null}

          {!loading && items.length === 0 && error ? (
            <div className="rounded-xl border border-dashed border-brand-200 bg-brand-50/40 px-5 py-8 text-center">
              <p className="text-sm font-medium text-brand-800">Daftar notifikasi belum dapat ditampilkan.</p>
              <p className="mt-1 text-sm text-brand-500">Coba muat ulang setelah layanan backend siap.</p>
            </div>
          ) : null}

          {!loading && items.length > 0 ? (
            <div className="overflow-x-auto">
              <p className="mb-3 text-sm text-brand-600">Total {items.length} notifikasi (terbaru di atas).</p>
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b border-brand-100 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">
                    <th className="py-3 pr-3">Waktu</th>
                    <th className="py-3 pr-3">Kategori</th>
                    <th className="py-3 pr-3">Judul</th>
                    <th className="py-3 pr-3">Ringkasan</th>
                    <th className="py-3 pr-3">Status Baca</th>
                    <th className="py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const selectionMatch = String(item.event_key || '').match(/^supervisor_selection_(?:submitted|resubmitted):(\d+)$/)
                    const requestId = selectionMatch?.[1] || ''
                    return (
                    <tr key={item.id} className="border-b border-brand-50 align-top">
                      <td className="py-3 pr-3 text-brand-700 whitespace-nowrap">{formatDateTime(item.created_at)}</td>
                      <td className="py-3 pr-3">
                        <span className="inline-flex rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">{categoryLabel(item.event_type, item.target_type)}</span>
                      </td>
                      <td className="py-3 pr-3 font-medium text-brand-900">{item.title}</td>
                      <td className="py-3 pr-3 text-brand-700 max-w-[28rem]">
                        <p className="line-clamp-2">{item.body_preview || '-'}</p>
                      </td>
                      <td className="py-3 pr-3 text-brand-700">
                        <span className="text-emerald-700">{item.read_count}</span>
                        <span className="text-brand-400"> / </span>
                        <span className="text-amber-700">{item.unread_count}</span>
                        <span className="ml-1 text-xs text-brand-500">(baca/belum)</span>
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap gap-2"><button type="button" onClick={() => openDetail(item.id)} className="rounded-lg border border-brand-200 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50">Detail</button>{item.event_type === 'supervisor_selection_submitted' || item.event_type === 'supervisor_selection_resubmitted' ? <Link to={requestId ? `/kaprodi/penetapan-pembimbing?request_id=${requestId}` : '/kaprodi/penetapan-pembimbing'} className="rounded-lg border border-blue-200 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50">Buka pilihan pembimbing</Link> : null}</div>
                      </td>
                    </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </section>

      {detailOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-brand-950/35 p-4">
          <div className="w-full max-w-4xl max-h-[90vh] overflow-auto rounded-2xl bg-white p-5 shadow-xl border border-brand-100">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-serif text-xl font-semibold text-brand-900">Detail Notifikasi</h3>
                <p className="mt-1 text-sm text-brand-600">Notifikasi otomatis (read-only). Status baca untuk monitoring penerima.</p>
              </div>
              <button type="button" onClick={() => { setDetailOpen(false); setDetail(null); setDetailError('') }} className="rounded-lg border border-brand-200 px-3 py-1.5 text-sm text-brand-700 hover:bg-brand-50">Tutup</button>
            </div>
            {detailLoading ? <p className="mt-4 text-sm text-brand-500">Memuat detail...</p> : null}
            {detailError ? <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{detailError}</div> : null}
            {detail ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-xl bg-brand-50 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-brand-700 border border-brand-100">{categoryLabel(detail.event_type, detail.target_type)}</span>
                    <span className="text-xs text-brand-500">{targetLabel(detail.target_type)}</span>
                  </div>
                  <p className="mt-3 text-xs font-semibold uppercase tracking-[0.12em] text-brand-500">Judul</p>
                  <p className="mt-1 text-base font-semibold text-brand-900">{detail.title}</p>
                  <div className="mt-3 grid gap-2 text-sm text-brand-700 sm:grid-cols-2">
                    <p><span className="font-medium text-brand-800">Waktu:</span> {formatDateTime(detail.created_at)}</p>
                    <p><span className="font-medium text-brand-800">Penerima:</span> {detail.recipient_count}</p>
                    <p><span className="font-medium text-brand-800">Sudah dibaca:</span> {detail.read_count}</p>
                    <p><span className="font-medium text-brand-800">Belum dibaca:</span> {detail.unread_count}</p>
                  </div>
                  <p className="mt-3 text-xs font-semibold uppercase tracking-[0.12em] text-brand-500">Isi</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-brand-800">{detail.body}</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead>
                      <tr className="border-b border-brand-100 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-500">
                        <th className="py-2 pr-3">Nama</th>
                        <th className="py-2 pr-3">NIM</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2">Waktu Dibaca</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(detail.recipients || []).map((r) => (
                        <tr key={`${r.recipient_user_id}-${r.student_id ?? 'x'}`} className="border-b border-brand-50">
                          <td className="py-2 pr-3 text-brand-900">{r.full_name}</td>
                          <td className="py-2 pr-3 text-brand-700">{r.student_number || '-'}</td>
                          <td className="py-2 pr-3">
                            <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${r.is_read ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                              {r.is_read ? 'Sudah dibaca' : 'Belum dibaca'}
                            </span>
                          </td>
                          <td className="py-2 text-brand-700">{r.is_read ? formatDateTime(r.read_at) : '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}
