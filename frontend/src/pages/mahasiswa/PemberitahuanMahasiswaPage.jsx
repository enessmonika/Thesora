import { useEffect, useState } from 'react'
import {
  getMahasiswaNotifications,
  markAllMahasiswaNotificationsRead,
  markMahasiswaNotificationRead,
} from '../../services/notificationService.js'
import { NOTIFICATIONS_UPDATED_EVENT } from '../../services/notificationRealtime.js'

function formatDateTime(value) {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date)
}

export default function PemberitahuanMahasiswaPage() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(null)
  const [actionMessage, setActionMessage] = useState('')

  async function load() {
    setLoading(true); setError('')
    try {
      const data = await getMahasiswaNotifications({ limit: 100, offset: 0 })
      setItems(Array.isArray(data) ? data : [])
    } catch (err) {
      setError(err?.response?.data?.detail || 'Gagal memuat pemberitahuan.')
      setItems([])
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

  async function openItem(item) {
    setSelected(item)
    if (!item.is_read) {
      try {
        const res = await markMahasiswaNotificationRead(item.notification_id)
        setItems((prev) => prev.map((n) => n.notification_id === item.notification_id ? { ...n, is_read: true, read_at: res.read_at || n.read_at || new Date().toISOString() } : n))
        setSelected((prev) => prev && prev.notification_id === item.notification_id ? { ...prev, is_read: true, read_at: res.read_at || prev.read_at } : prev)
        window.dispatchEvent(new CustomEvent('thesora:notifications-updated'))
      } catch {
        // detail tetap bisa dibaca; status baca akan dicoba lagi saat dibuka ulang
      }
    }
  }

  async function markAll() {
    setActionMessage('')
    try {
      await markAllMahasiswaNotificationsRead()
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true, read_at: n.read_at || new Date().toISOString() })))
      setSelected((prev) => prev ? { ...prev, is_read: true } : prev)
      setActionMessage('Semua pemberitahuan ditandai sudah dibaca.')
      window.dispatchEvent(new CustomEvent('thesora:notifications-updated'))
    } catch (err) {
      setActionMessage(err?.response?.data?.detail || 'Gagal menandai semua pemberitahuan.')
    }
  }

  const unread = items.filter((i) => !i.is_read).length

  return (
    <div className="flex min-h-[calc(100dvh-10rem)] flex-col justify-center py-2">
      <section className="rounded-2xl border border-brand-100 bg-white shadow-soft overflow-hidden">
        <div className="border-b border-brand-100 px-5 py-4 sm:px-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Inbox</p>
            <h2 className="mt-1 font-serif text-2xl font-semibold tracking-tight text-brand-900">Pemberitahuan</h2>
            <p className="mt-1 text-sm text-brand-600">Pemberitahuan dari Kaprodi untuk Anda. {unread > 0 ? `${unread} belum dibaca.` : 'Semua sudah dibaca.'}</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={load} className="rounded-xl border border-brand-200 bg-white px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50">Muat ulang</button>
            <button type="button" onClick={markAll} className="rounded-xl bg-brand-700 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-800">Tandai Semua Dibaca</button>
          </div>
        </div>
        <div className="px-5 py-4 sm:px-6">
          {actionMessage ? <div className="mb-4 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-700">{actionMessage}</div> : null}
          {error ? <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div> : null}
          {loading ? <p className="text-sm text-brand-500">Memuat pemberitahuan...</p> : null}
          {!loading && items.length === 0 ? <p className="text-sm text-brand-500">Belum ada pemberitahuan.</p> : null}
          {!loading && items.length > 0 ? (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="space-y-3">
                {items.map((item) => (
                  <button key={item.notification_id} type="button" onClick={() => openItem(item)} className={`w-full rounded-xl border p-4 text-left transition ${selected?.notification_id === item.notification_id ? 'border-brand-300 bg-brand-50' : 'border-brand-100 bg-white hover:bg-brand-50/50'}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-brand-900">{item.title}</p>
                        <p className="mt-1 text-xs text-brand-500">{item.sender_name || 'Kaprodi'} • {formatDateTime(item.created_at)}</p>
                      </div>
                      {!item.is_read ? <span className="mt-0.5 inline-flex shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">Belum dibaca</span> : <span className="mt-0.5 inline-flex shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">Sudah dibaca</span>}
                    </div>
                    <p className="mt-2 text-sm text-brand-700 line-clamp-2">{item.body_preview || item.body}</p>
                  </button>
                ))}
              </div>
              <div className="rounded-xl border border-brand-100 bg-brand-50/30 p-4 min-h-[180px]">
                {!selected ? (
                  <p className="text-sm text-brand-500">Pilih pemberitahuan untuk melihat isi lengkap.</p>
                ) : (
                  <div className="min-w-0">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-brand-500">Detail Pemberitahuan</p>
                      <button type="button" onClick={() => setSelected(null)} className="inline-flex shrink-0 items-center rounded-lg border border-brand-200 bg-white px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50">Kembali</button>
                    </div>
                    <h3 className="mt-2 font-serif text-xl font-semibold break-words text-brand-900">{selected.title}</h3>
                    <p className="mt-1 text-xs text-brand-500">{selected.sender_name || 'Sistem Thesora'} • {formatDateTime(selected.created_at)}</p>
                    <div className="mt-3">
                      <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${selected.is_read ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>{selected.is_read ? 'Sudah dibaca' : 'Belum dibaca'}</span>
                    </div>
                    <div className="mt-4 max-h-[60vh] overflow-y-auto pr-1">
                      <div className="whitespace-pre-wrap break-words text-sm leading-7 text-brand-800">{selected.body || selected.body_preview || '-'}</div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  )
}
