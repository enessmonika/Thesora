import { useEffect, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { fetchMyProfilePhotoBlob } from '../../services/profileService.js'
import { fetchKaprodiProfilePhotoBlob, getKaprodiProfile } from '../../services/kaprodiService.js'
import { CloseIcon, LogoutIcon } from '../common/icons.jsx'

function applyImageFallback(event, fallbackSrc) {
  if (!fallbackSrc) return
  const image = event.currentTarget
  if (!image) return
  let fallbackUrl
  try { fallbackUrl = new URL(fallbackSrc, window.location.href).href } catch { fallbackUrl = fallbackSrc }
  if (image.src === fallbackUrl) return
  image.src = fallbackSrc
}

function NavItem({ to, icon: Icon, label, onNavigate, end = false }) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      className={({ isActive }) =>
        `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
          isActive
            ? 'bg-[#c8a06a]/18 text-[#fffaf3] shadow-[inset_3px_0_0_0_#d8b07a] ring-1 ring-[#e6cfad]/20'
            : 'text-[#f5eee6]/82 hover:bg-[#d8b07a]/10 hover:text-white'
        }`
      }
    >
      <Icon className="size-5 shrink-0 opacity-90" />
      <span className="min-w-0 truncate">{label}</span>
    </NavLink>
  )
}

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('')
}

export default function DashboardSidebar({ items, mobileOpen, onClose, profileTo }) {
  const navigate = useNavigate()
  const { user, logout, profilePhotoVersion } = useAuth()
  const [avatarUrl, setAvatarUrl] = useState(null)

  useEffect(() => {
    let active = true
    let objectUrl = null
    async function loadAvatar() {
      const isKaprodi = user?.role === 'kaprodi'
      if (isKaprodi) {
        let hasKaprodiPhoto = Boolean(user?.profilePhotoUrl)
        if (!hasKaprodiPhoto) {
          // Respons login awal tidak memuat URL foto; cek profil Kaprodi existing
          // agar avatar default tidak memicu request /photo/me yang pasti 404.
          try {
            const profile = await getKaprodiProfile()
            hasKaprodiPhoto = Boolean(profile?.profile_photo_url)
          } catch {
            hasKaprodiPhoto = false
          }
        }
        if (!hasKaprodiPhoto) {
          if (active) setAvatarUrl(null)
          return
        }
      } else if (!user?.profilePhotoUrl) {
        if (active) setAvatarUrl(null)
        return
      }
      try {
        // Kaprodi memakai endpoint foto akun sendiri, bukan foto mahasiswa.
        const loadPhotoBlob = isKaprodi ? fetchKaprodiProfilePhotoBlob : fetchMyProfilePhotoBlob
        const blob = await loadPhotoBlob(`${profilePhotoVersion || 0}-${Date.now()}`)
        if (!active) return
        objectUrl = URL.createObjectURL(blob)
        setAvatarUrl(objectUrl)
      } catch {
        if (active) setAvatarUrl(null)
      }
    }
    loadAvatar()
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [user?.profilePhotoUrl, user?.role, profilePhotoVersion])

  function handleLogout() {
    onClose?.()
    logout()
    navigate('/login', { replace: true })
  }

  const aside = (
    <aside className="relative flex h-full w-[280px] flex-col overflow-hidden text-white">
      {/* Background foto kampus (sama seperti login) + overlay cokelat transparan */}
      <div className="absolute inset-0 bg-[#2a170d]" aria-hidden="true">
        <img src="/images/hero-campus.jpg" alt="" className="h-full w-full object-cover object-center" draggable="false" />
        <div className="absolute inset-0 bg-[#3a2416]/72"></div>
        <div className="absolute inset-0 bg-gradient-to-b from-[#2a170d]/45 via-[#5a3a24]/15 to-[#1f120b]/65"></div>
      </div>

      <div className="relative z-10 flex h-full flex-col border-r border-white/10 backdrop-blur-[2px]">
        <div className="border-b border-white/15 px-5 py-6">
          <div className="flex items-center justify-center">
            <img
              src="/images/thesora-hero-logo-transparent.png"
              alt="Thesora"
              className="h-auto w-[104px] max-w-full object-contain drop-shadow"
              draggable="false"
              onError={(e) => applyImageFallback(e, '/images/thesora-hero-logo-transparent.png')}
            />
          </div>
        </div>

        <nav aria-label="Navigasi dashboard" className="flex-1 overflow-hidden px-3 py-4">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/55">Menu Utama</p>
          <div className="space-y-1">
            {items.map((item) => (
              <NavItem key={item.to} to={item.to} icon={item.icon} label={item.label} onNavigate={onClose} end={item.end} />
            ))}
          </div>
        </nav>

        <div className="mt-auto border-t border-white/15 px-4 py-4">
          {profileTo ? (
            <NavLink
              to={profileTo}
              onClick={onClose}
              aria-label="Buka profil"
              className={({ isActive }) =>
                `mb-3 flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 backdrop-blur-sm transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-white/14 ring-[#e6cfad]/30'
                    : 'bg-white/10 ring-white/10 hover:bg-white/14 hover:ring-white/20'
                }`
              }
            >
              <div className="size-9 shrink-0 overflow-hidden rounded-full bg-[#d8b07a]/25 ring-1 ring-[#e6cfad]/35">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Foto profil" className="h-full w-full object-cover object-center" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-xs font-bold text-[#fff6e8]">
                    {initials(user?.name)}
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{user?.name || '-'}</p>
                <p className="truncate text-[11px] text-white/65">{user?.role === 'kaprodi' ? 'Ketua Program Studi' : 'Mahasiswa'}</p>
              </div>
            </NavLink>
          ) : (
            <div className="mb-3 flex items-center gap-3 rounded-xl bg-white/10 px-3 py-2.5 ring-1 ring-white/10 backdrop-blur-sm">
              <div className="size-9 shrink-0 overflow-hidden rounded-full bg-[#d8b07a]/25 ring-1 ring-[#e6cfad]/35">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Foto profil" className="h-full w-full object-cover object-center" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-xs font-bold text-[#fff6e8]">
                    {initials(user?.name)}
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{user?.name || '-'}</p>
                <p className="truncate text-[11px] text-white/65">{user?.role === 'kaprodi' ? 'Ketua Program Studi' : 'Mahasiswa'}</p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-white/80 transition-colors hover:bg-[#d8b07a]/10 hover:text-white"
          >
            <LogoutIcon className="size-5 shrink-0" />
            <span>Keluar</span>
          </button>
        </div>
      </div>
    </aside>
  )

  return (
    <>
      <div className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex">{aside}</div>
      <div className={`fixed inset-0 z-40 lg:hidden ${mobileOpen ? '' : 'pointer-events-none'}`} aria-hidden={!mobileOpen}>
        <div className={`absolute inset-0 bg-brand-950/40 transition-opacity ${mobileOpen ? 'opacity-100' : 'opacity-0'}`} onClick={onClose} />
        <div className={`absolute inset-y-0 left-0 transition-transform duration-200 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}>
          <div className="relative h-full">
            <button type="button" onClick={onClose} aria-label="Tutup menu" className="absolute right-3 top-4 z-10 inline-flex size-9 items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white lg:hidden">
              <CloseIcon className="size-5" />
            </button>
            {aside}
          </div>
        </div>
      </div>
    </>
  )
}
