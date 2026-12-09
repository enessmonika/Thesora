import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { CloseIcon, LogoutIcon } from '../common/icons.jsx'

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

export default function DashboardSidebar({ items, mobileOpen, onClose }) {
  const navigate = useNavigate()
  const { user, logout } = useAuth()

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
            <img src="/images/thesora-hero-logo-transparent.png" alt="Thesora" className="h-auto w-[104px] max-w-full object-contain drop-shadow" draggable="false" />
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
          <div className="mb-3 flex items-center gap-3 rounded-xl bg-white/10 px-3 py-2.5 ring-1 ring-white/10 backdrop-blur-sm">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#d8b07a]/25 text-xs font-bold text-[#fff6e8] ring-1 ring-[#e6cfad]/35">
              {initials(user?.name)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{user?.name || '-'}</p>
              <p className="truncate text-[11px] text-white/65">{user?.role === 'kaprodi' ? 'Kaprodi' : 'Mahasiswa'}</p>
            </div>
          </div>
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


