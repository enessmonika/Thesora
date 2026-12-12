import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { CloseIcon, MenuIcon } from '../common/icons.jsx'

const leftNav = [
  { to: '/', label: 'Beranda' },
  { to: '/tentang', label: 'Tentang' },
  { to: '/fitur', label: 'Fitur' },
]

const publicPages = [
  { to: '/', label: 'Beranda' },
  { to: '/tentang', label: 'Tentang' },
  { to: '/fitur', label: 'Fitur' },
  { to: '/panduan', label: 'Panduan' },
  { to: '/kontak', label: 'Kontak' },
]

const landingTheme = {
  '--color-white': '#FEFEFE',
  '--color-black': '#282829',
  '--color-brand-50': '#F1F1F2',
  '--color-brand-100': '#F1F1F2',
  '--color-brand-200': '#F1F1F2',
  '--color-brand-300': '#D4BE93',
  '--color-brand-400': '#D4BE93',
  '--color-brand-500': '#343434',
  '--color-brand-600': '#343434',
  '--color-brand-700': '#343434',
  '--color-brand-800': '#282829',
  '--color-brand-900': '#282829',
  '--color-brand-950': '#282829',
  '--color-gold-50': '#F1F1F2',
  '--color-gold-100': '#F1F1F2',
  '--color-gold-200': '#D4BE93',
  '--color-gold-300': '#D4BE93',
  '--color-gold-400': '#D4BE93',
  '--color-gold-500': '#D4BE93',
  '--color-gold-600': '#D4BE93',
  '--color-gold-700': '#D4BE93',
  '--color-gold-800': '#282829',
  '--color-gold-900': '#282829',
}

function BrandCenter() {
  return (
    <Link
      to="/"
      className="inline-flex items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-400"
      aria-label="Thesora - kembali ke beranda"
    >
      <img
        src="/images/thesora-hero-logo-transparent.png"
        alt="Thesora - Thesis Supervision and Management Platform"
        className="h-14 w-auto max-w-[220px] object-contain sm:h-16 sm:max-w-[260px] lg:h-[72px] lg:max-w-[300px]"
        draggable="false"
        decoding="async"
      />
    </Link>
  )
}

function NavLinkItem({ item, onClick, className = '', role }) {
  return (
    <Link to={item.to} onClick={onClick} className={className} role={role}>
      {item.label}
    </Link>
  )
}

export default function PublicLayout({ children, showNavbar = true, showFooter = true }) {
  const [open, setOpen] = useState(false)
  const [halamanOpen, setHalamanOpen] = useState(false)
  const { isAuthenticated, user } = useAuth()

  let halamanItems
  if (isAuthenticated && user?.role === 'mahasiswa') {
    halamanItems = [{ to: '/mahasiswa', label: 'Dashboard Mahasiswa' }]
  } else if (isAuthenticated && user?.role === 'kaprodi') {
    halamanItems = [{ to: '/kaprodi', label: 'Dashboard Kaprodi' }]
  } else {
    halamanItems = [{ to: '/login', label: 'Masuk' }]
  }

  function closeMenus() {
    setOpen(false)
    setHalamanOpen(false)
  }

  const navClass = 'text-[13px] font-medium tracking-[0.01em] text-white/88 transition-colors hover:text-gold-400'

  return (
    <div className="min-h-screen bg-[#F1F1F2] text-brand-900" style={landingTheme}>
      <a
        href="#konten-utama"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[70] focus:bg-brand-900 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Lewati ke konten utama
      </a>

      {showNavbar ? (
      <header className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-[#282829]">
        <div className="mx-auto grid max-w-7xl grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-2 px-4 py-3 sm:px-6 lg:grid-cols-[1fr_auto_1fr] lg:gap-4 lg:px-8 lg:py-4">
          <nav aria-label="Navigasi utama kiri" className="col-start-1 hidden items-center gap-7 lg:flex">
            {leftNav.map((item) => (
              <NavLinkItem key={item.to} item={item} onClick={closeMenus} className={navClass} />
            ))}
          </nav>

          <div className="col-start-2 flex justify-center">
            <BrandCenter />
          </div>

          <div className="col-start-3 hidden items-center justify-end gap-7 lg:flex">
            <nav aria-label="Navigasi utama kanan" className="flex items-center gap-7">
              <Link to="/panduan" onClick={closeMenus} className={navClass}>Panduan</Link>

              <div className="relative">
                <button
                  type="button"
                  aria-expanded={halamanOpen}
                  aria-controls="halaman-dropdown"
                  aria-haspopup="true"
                  onClick={() => setHalamanOpen((value) => !value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setHalamanOpen(false)
                  }}
                  className={`${navClass} inline-flex min-h-10 items-center`}
                >
                  Halaman
                </button>
                {halamanOpen ? (
                  <div id="halaman-dropdown" className="absolute right-0 top-full mt-3 min-w-[220px] border border-white/10 bg-[#282829] p-2 shadow-sm">
                    {halamanItems.map((item) => (
                      <NavLinkItem
                        key={item.to}
                        item={item}
                        onClick={closeMenus}
                        className="block px-4 py-3 text-sm font-medium text-white/88 transition-colors hover:bg-white/10 hover:text-gold-400"
                      />
                    ))}
                  </div>
                ) : null}
              </div>

              <Link to="/kontak" onClick={closeMenus} className={navClass}>Kontak</Link>
            </nav>
          </div>

          <div className="col-start-3 flex justify-end lg:hidden">
            <button
              type="button"
              aria-label={open ? 'Tutup menu' : 'Buka menu'}
              aria-expanded={open}
              aria-controls="public-mobile-nav"
              onClick={() => setOpen((value) => !value)}
              className="inline-flex size-10 items-center justify-center border border-white/25 text-white transition-colors hover:border-gold-400 hover:bg-white/10"
            >
              {open ? <CloseIcon className="size-5" /> : <MenuIcon className="size-5" />}
            </button>
          </div>
        </div>

        {open ? (
          <div id="public-mobile-nav" className="border-t border-white/10 bg-[#282829] lg:hidden">
            <nav aria-label="Navigasi mobile" className="mx-auto flex max-w-7xl flex-col px-4 py-4 sm:px-6">
              {leftNav.map((item) => (
                <NavLinkItem
                  key={item.to}
                  item={item}
                  onClick={closeMenus}
                  className="border-b border-white/10 py-3 text-sm font-medium text-white/88 transition-colors hover:text-gold-400"
                />
              ))}
              <Link to="/panduan" onClick={closeMenus} className="border-b border-white/10 py-3 text-sm font-medium text-white/88 transition-colors hover:text-gold-400">
                Panduan
              </Link>

              <button
                type="button"
                aria-expanded={halamanOpen}
                aria-controls="halaman-mobile-dropdown"
                aria-haspopup="true"
                onClick={() => setHalamanOpen((value) => !value)}
                className="border-b border-white/10 py-3 text-left text-sm font-medium text-white/88 transition-colors hover:text-gold-400"
              >
                Halaman
              </button>
              {halamanOpen ? (
                <div id="halaman-mobile-dropdown" className="border-b border-white/10 bg-white/5 py-1">
                  {halamanItems.map((item) => (
                    <NavLinkItem
                      key={item.to}
                      item={item}
                      onClick={closeMenus}
                      className="block py-3 pl-4 pr-3 text-sm font-medium text-white/88 transition-colors hover:text-gold-400"
                    />
                  ))}
                </div>
              ) : null}

              <Link to="/kontak" onClick={closeMenus} className="border-b border-white/10 py-3 text-sm font-medium text-white/88 transition-colors last:border-b-0 hover:text-gold-400">
                Kontak
              </Link>
            </nav>
          </div>
        ) : null}
      </header>
      ) : null}

      <main id="konten-utama">{children}</main>

      {showFooter ? (
      <footer className="bg-[#282829] text-[#F1F1F2]">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-6 border-b border-white/10 pb-8 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="font-serif text-2xl font-bold tracking-tight text-[#FEFEFE]">Thesora</p>
              <p className="mt-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-gold-400">
                Thesis Supervision &amp; Management Platform
              </p>
            </div>
            <nav aria-label="Navigasi footer" className="flex flex-wrap gap-x-6 gap-y-3">
              {publicPages.map((item) => (
                <NavLinkItem
                  key={item.to}
                  item={item}
                  onClick={closeMenus}
                  className="text-sm text-[#F1F1F2] transition-colors hover:text-gold-400"
                />
              ))}
            </nav>
          </div>
          <div className="flex flex-col gap-3 pt-6 text-xs text-[#F1F1F2]/75 sm:flex-row sm:items-center sm:justify-between">
            <p>&copy; {new Date().getFullYear()} Thesora. Seluruh hak dilindungi.</p>
            <p className="tracking-[0.02em]">Platform Pengelolaan Tugas Akhir</p>
          </div>
        </div>
      </footer>
      ) : null}
    </div>
  )
}
