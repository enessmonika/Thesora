import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { MenuIcon } from '../common/icons.jsx'
import { useAuth } from '../../contexts/AuthContext.jsx'
import {
  getKaprodiNotifications,
  getKaprodiUnreadCount,
  getMahasiswaNotifications,
  getMahasiswaUnreadCount,
  markAllKaprodiNotificationsRead,
  markAllMahasiswaNotificationsRead,
  markKaprodiNotificationRead,
  markMahasiswaNotificationRead,
} from '../../services/notificationService.js'

function formatDateId(date) {
  return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date)
}
function formatDateTime(value) {
  if (!value) return '-'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d)
}

const EVENT_LABELS = {
  submission_created: 'Pengajuan Judul Baru',
  submission_submitted: 'Pengajuan Judul Baru',
  supervisor_selection_submitted: 'Pilihan Pembimbing Diajukan',
  supervisor_selection_resubmitted: 'Pilihan Pembimbing Dikirim Ulang',
  supervisor_selection_approved: 'Pilihan Pembimbing Disetujui',
  supervisor_selection_returned: 'Pilihan Pembimbing Perlu Perbaikan',
  supervisor_assigned: 'Penetapan Pembimbing',
  submission_rejected: 'Pengajuan Ditolak',
  submission_accepted: 'Pengajuan Diterima',
}

function eventLabel(eventType) { return EVENT_LABELS[eventType] || 'Notifikasi' }

function notificationTarget(item) {
  const eventKey = String(item.event_key || '')
  if (item.event_type === 'supervisor_selection_submitted' || item.event_type === 'supervisor_selection_resubmitted') {
    const match = eventKey.match(/^supervisor_selection_(?:submitted|resubmitted):(\d+)$/)
    return match?.[1] ? `/kaprodi/penetapan-pembimbing?request_id=${match[1]}` : '/kaprodi/penetapan-pembimbing'
  }
  if (item.event_type === 'submission_created' || item.event_type === 'submission_submitted') return '/kaprodi/pengajuan'
  if (item.event_type === 'supervisor_selection_approved' || item.event_type === 'supervisor_selection_returned') return '/kaprodi/penetapan-pembimbing'
  return null
}
function BellIcon({ className = 'size-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path d="M12 4a4 4 0 0 0-4 4v2.5l-1.5 2.5h11L16 10.5V8a4 4 0 0 0-4-4Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M9 17a3 3 0 0 0 6 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

export default function DashboardHeader({ eyebrow = 'Portal Mahasiswa', title = 'Dashboard', subtitle, onOpenMenu }) {
  const today = formatDateId(new Date())
  const { user } = useAuth()
  const role = user?.role
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [selectedNotification, setSelectedNotification] = useState(null)
  const rootRef = useRef(null)

  async function loadMahasiswaNotifications({ withList = false } = {}) {
    if (role !== 'mahasiswa') return
    try {
      const countRes = await getMahasiswaUnreadCount()
      setUnreadCount(Number(countRes?.unread_count || 0))
      if (withList) {
        setLoading(true); setError('')
        const list = await getMahasiswaNotifications({ limit: 8, offset: 0 })
        setItems(Array.isArray(list) ? list : [])
      }
    } catch (err) {
      if (withList) setError(err?.response?.data?.detail || 'Gagal memuat notifikasi.')
    } finally {
      if (withList) setLoading(false)
    }
  }

  async function loadKaprodiNotifications({ withList = false } = {}) {
    if (role !== 'kaprodi') return
    try {
      const countRes = await getKaprodiUnreadCount()
      setUnreadCount(Number(countRes?.unread_count || 0))
      if (withList) {
        setLoading(true); setError('')
        const list = await getKaprodiNotifications({ limit: 8, offset: 0 })
        setItems(Array.isArray(list) ? list : [])
      }
    } catch (err) {
      if (withList) setError(err?.response?.data?.detail || 'Gagal memuat notifikasi.')
    } finally {
      if (withList) setLoading(false)
    }
  }

  async function loadNotifications(opts = {}) {
    if (role === 'mahasiswa') return loadMahasiswaNotifications(opts)
    if (role === 'kaprodi') return loadKaprodiNotifications(opts)
  }

  useEffect(() => {
    if (role !== 'mahasiswa' && role !== 'kaprodi') return
    loadNotifications({ withList: false })
    const onUpdated = () => loadNotifications({ withList: open })
    window.addEventListener('thesora:notifications-updated', onUpdated)
    return () => window.removeEventListener('thesora:notifications-updated', onUpdated)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, open])

  useEffect(() => {
    function onDocClick(e) {
      if (!rootRef.current) return
      if (!rootRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  async function toggleOpen() {
    const next = !open
    setOpen(next)
    if (next && (role === 'mahasiswa' || role === 'kaprodi')) await loadNotifications({ withList: true })
  }

  async function handleMarkRead(item) {
    if (role !== 'mahasiswa' && role !== 'kaprodi') return
    const notificationId = item.notification_id ?? item.id
    if (!notificationId) return
    const target = role === 'kaprodi' ? notificationTarget(item) : null
    let nextItem = item
    if (!item.is_read) {
      try {
        const res = role === 'kaprodi' ? await markKaprodiNotificationRead(notificationId) : await markMahasiswaNotificationRead(notificationId)
        const readAt = res?.read_at || new Date().toISOString()
        nextItem = { ...item, is_read: true, read_at: readAt }
        if (role === 'mahasiswa') {
          setItems((prev) => prev.map((n) => n.notification_id === notificationId ? { ...n, is_read: true, read_at: readAt } : n))
        } else {
          setItems((prev) => prev.map((n) => n.id === notificationId ? { ...n, is_read: true } : n))
        }
        setUnreadCount((c) => Math.max(0, c - 1))
        window.dispatchEvent(new CustomEvent('thesora:notifications-updated'))
      } catch {
        // diamkan; user bisa coba lagi
      }
    }
    if (role === 'kaprodi' && target) {
      setOpen(false)
      navigate(target)
      return
    }
    if (role === 'mahasiswa') {
      setOpen(false)
      setSelectedNotification(nextItem)
    }
  }

  async function handleMarkAll() {
    if (role !== 'mahasiswa' && role !== 'kaprodi') return
    try {
      if (role === 'kaprodi') await markAllKaprodiNotificationsRead()
      else await markAllMahasiswaNotificationsRead()
      setItems((prev) => prev.map((n) => role === 'kaprodi'
        ? { ...n, is_read: true }
        : { ...n, is_read: true, read_at: n.read_at || new Date().toISOString() }))
      setUnreadCount(0)
      window.dispatchEvent(new CustomEvent('thesora:notifications-updated'))
    } catch {
      // diamkan
    }
  }

  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount)
  const showBadge = (role === 'mahasiswa' || role === 'kaprodi') && unreadCount > 0

  return (
    <>
    <header className="sticky top-0 z-20 border-b border-[#E6D8C8] bg-[#EFE6D8]/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1400px] items-center gap-4 px-4 py-4 sm:px-6 lg:px-8">
        <button type="button" onClick={onOpenMenu} className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-[#DDD0BE] bg-[#F7F2EA] text-brand-700 hover:bg-[#F0E8DC] lg:hidden" aria-label="Buka menu">
          <MenuIcon className="size-5" />
        </button>

        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-500">{eyebrow}</p>
          <h1 className="mt-1 truncate font-serif text-2xl font-bold tracking-tight text-brand-900 sm:text-3xl">{title}</h1>
          {subtitle ? <p className="mt-1 truncate text-sm text-brand-600">{subtitle}</p> : null}
        </div>

        <div className="hidden items-center gap-4 sm:flex">
          <p className="text-sm font-medium text-brand-600">{today}</p>
          <div className="relative" ref={rootRef}>
            <button type="button" onClick={toggleOpen} className="relative inline-flex size-10 items-center justify-center rounded-xl border border-[#DDD0BE] bg-[#F7F2EA] text-brand-700 hover:bg-[#F0E8DC]" aria-label="Buka notifikasi">
              <BellIcon className="size-5" />
              {showBadge ? <span className="absolute -right-1 -top-1 inline-flex min-w-[1.1rem] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-4 text-white">{badgeText}</span> : null}
            </button>

            {open ? (
              <div className="absolute right-0 top-[calc(100%+0.5rem)] z-30 w-[min(24rem,calc(100vw-2rem))] rounded-2xl border border-brand-100 bg-white shadow-xl">
                <div className="flex items-center justify-between gap-3 border-b border-brand-100 px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-brand-900">Notifikasi</p>
                    <p className="text-xs text-brand-500">{unreadCount > 0 ? `${unreadCount} belum dibaca` : 'Tidak ada yang belum dibaca'}</p>
                  </div>
                  {unreadCount > 0 ? <button type="button" onClick={handleMarkAll} className="text-xs font-semibold text-brand-700 hover:underline">Tandai semua dibaca</button> : null}
                </div>

                <div className="max-h-96 overflow-auto">
                  {loading ? <p className="px-4 py-3 text-sm text-brand-500">Memuat notifikasi...</p> : null}
                  {error ? <p className="px-4 py-3 text-sm text-rose-600">{error}</p> : null}
                  {!loading && !error && items.length === 0 ? <p className="px-4 py-3 text-sm text-brand-500">Belum ada pemberitahuan.</p> : null}
                  {!loading && !error && items.map((item) => {
                    const notificationId = item.notification_id ?? item.id
                    const eventType = role === 'kaprodi' ? eventLabel(item.event_type) : (item.sender_name || 'Kaprodi')
                    return (
                      <button key={notificationId} type="button" onClick={() => handleMarkRead(item)} className={`block w-full border-b border-brand-50 px-4 py-3 text-left hover:bg-brand-50/60 last:border-b-0 ${item.is_read ? 'bg-white' : 'bg-amber-50/30'}`}>
                        <div className="flex items-start gap-2">
                          <span className={`mt-1.5 size-2 shrink-0 rounded-full ${item.is_read ? 'bg-brand-200' : 'bg-amber-500'}`} />
                          <div className="min-w-0">
                            <p className={`text-sm ${item.is_read ? 'font-medium text-brand-700' : 'font-semibold text-brand-900'}`}>{item.title}</p>
                            <p className="mt-0.5 text-xs text-brand-500">{eventType} · {formatDateTime(item.created_at)}</p>
                            <p className="mt-1 text-xs text-brand-600 line-clamp-2">{item.body_preview || item.body}</p>
                            <span className={`mt-2 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${item.is_read ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>{item.is_read ? 'Sudah dibaca' : 'Belum dibaca'}</span>
                          </div>
                        </div>
                      </button>
                    )
                  })}
                  <div className="border-t border-brand-100 p-3">
                    <Link to={role === 'kaprodi' ? '/kaprodi/pemberitahuan' : '/mahasiswa/pemberitahuan'} onClick={() => setOpen(false)} className="text-sm font-semibold text-brand-700 hover:underline">Lihat semua pemberitahuan</Link>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

    </header>

      {selectedNotification && role === 'mahasiswa' ? (
        <div className="fixed inset-0 z-[100]" role="dialog" aria-modal="true" aria-label="Detail Pemberitahuan">
          <button type="button" aria-label="Tutup overlay" className="fixed inset-0 bg-[#1f120b]/45 backdrop-blur-[1px]" onClick={() => setSelectedNotification(null)} />
          <div className="fixed left-1/2 top-1/2 z-[101] w-[calc(100vw-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl border border-brand-100 bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 border-b border-brand-100 px-5 py-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-500">Detail Pemberitahuan</p>
                <h2 className="mt-1 font-serif text-xl font-semibold leading-snug text-brand-900 break-words">{selectedNotification.title || 'Pemberitahuan'}</h2>
              </div>
              <button type="button" onClick={() => setSelectedNotification(null)} className="inline-flex shrink-0 items-center rounded-lg border border-brand-200 px-3 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50">Tutup</button>
            </div>

            <div className="max-h-[calc(90dvh-5.5rem)] overflow-y-auto px-5 py-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-brand-500">
                <span className="font-medium text-brand-700">{selectedNotification.sender_name || 'Sistem Thesora'}</span>
                <span aria-hidden="true">•</span>
                <span>{formatDateTime(selectedNotification.created_at)}</span>
                <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${selectedNotification.is_read ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>
                  {selectedNotification.is_read ? 'Sudah Dibaca' : 'Belum Dibaca'}
                </span>
              </div>

              <div className="mt-4 rounded-xl border border-brand-100 bg-[#FCFAF6] p-4">
                <p className="whitespace-pre-wrap break-words text-sm leading-7 text-brand-800">{selectedNotification.body || selectedNotification.body_preview || '-'}</p>
              </div>

              <div className="mt-4 flex justify-end">
                <button type="button" onClick={() => setSelectedNotification(null)} className="rounded-lg bg-brand-900 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800">Kembali</button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
