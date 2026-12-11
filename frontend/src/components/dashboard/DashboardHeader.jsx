import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { MenuIcon } from '../common/icons.jsx'
import { useAuth } from '../../contexts/AuthContext.jsx'
import {
  getMahasiswaNotifications,
  getMahasiswaUnreadCount,
  markAllMahasiswaNotificationsRead,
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
  const [open, setOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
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

  useEffect(() => {
    if (role !== 'mahasiswa') return
    loadMahasiswaNotifications({ withList: false })
    const onUpdated = () => loadMahasiswaNotifications({ withList: open })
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
    if (next && role === 'mahasiswa') await loadMahasiswaNotifications({ withList: true })
  }

  async function handleMarkRead(item) {
    if (role !== 'mahasiswa' || item.is_read) return
    try {
      await markMahasiswaNotificationRead(item.notification_id)
      setItems((prev) => prev.map((n) => n.notification_id === item.notification_id ? { ...n, is_read: true, read_at: new Date().toISOString() } : n))
      setUnreadCount((c) => Math.max(0, c - 1))
      window.dispatchEvent(new CustomEvent('thesora:notifications-updated'))
    } catch {
      // diamkan; user bisa coba lagi
    }
  }

  async function handleMarkAll() {
    if (role !== 'mahasiswa') return
    try {
      await markAllMahasiswaNotificationsRead()
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true, read_at: n.read_at || new Date().toISOString() })))
      setUnreadCount(0)
      window.dispatchEvent(new CustomEvent('thesora:notifications-updated'))
    } catch {
      // diamkan
    }
  }

  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount)
  const showBadge = role === 'mahasiswa' && unreadCount > 0

  return (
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
                    <p className="text-xs text-brand-500">{role === 'mahasiswa' ? (unreadCount > 0 ? `${unreadCount} belum dibaca` : 'Tidak ada yang belum dibaca') : 'Kelola pemberitahuan mahasiswa'}</p>
                  </div>
                  {role === 'mahasiswa' && unreadCount > 0 ? <button type="button" onClick={handleMarkAll} className="text-xs font-semibold text-brand-700 hover:underline">Tandai semua dibaca</button> : null}
                </div>

                {role === 'kaprodi' ? (
                  <div className="p-4 space-y-3">
                    <p className="text-sm text-brand-600">Kirim dan pantau pemberitahuan untuk mahasiswa melalui halaman pengelolaan.</p>
                    <Link to="/kaprodi/pemberitahuan" onClick={() => setOpen(false)} className="inline-flex rounded-xl bg-brand-700 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-800">Kelola Pemberitahuan</Link>
                  </div>
                ) : (
                  <div className="max-h-96 overflow-auto">
                    {loading ? <p className="px-4 py-3 text-sm text-brand-500">Memuat notifikasi...</p> : null}
                    {error ? <p className="px-4 py-3 text-sm text-rose-600">{error}</p> : null}
                    {!loading && !error && items.length === 0 ? <p className="px-4 py-3 text-sm text-brand-500">Belum ada pemberitahuan.</p> : null}
                    {!loading && !error && items.map((item) => (
                      <button key={item.notification_id} type="button" onClick={() => handleMarkRead(item)} className="block w-full border-b border-brand-50 px-4 py-3 text-left hover:bg-brand-50/60 last:border-b-0">
                        <div className="flex items-start gap-2">
                          <span className={`mt-1.5 size-2 shrink-0 rounded-full ${item.is_read ? 'bg-brand-200' : 'bg-amber-500'}`} />
                          <div className="min-w-0">
                            <p className={`text-sm ${item.is_read ? 'font-medium text-brand-700' : 'font-semibold text-brand-900'}`}>{item.title}</p>
                            <p className="mt-0.5 text-xs text-brand-500">{formatDateTime(item.created_at)}</p>
                            <p className="mt-1 text-xs text-brand-600 line-clamp-2">{item.body_preview || item.body}</p>
                          </div>
                        </div>
                      </button>
                    ))}
                    <div className="border-t border-brand-100 p-3">
                      <Link to="/mahasiswa/pemberitahuan" onClick={() => setOpen(false)} className="text-sm font-semibold text-brand-700 hover:underline">Lihat semua pemberitahuan</Link>
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  )
}
