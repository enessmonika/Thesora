import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { CloseIcon, MenuIcon } from '../common/icons.jsx'

const leftNav = [
  { to: '/', label: 'Beranda' },
  { to: '/tentang', label: 'Tentang' },
  { to: '/fitur', label: 'Fitur' },
]

const navClass = 'text-[13px] font-medium tracking-[0.01em] text-[#FEFEFE]/88 transition-colors hover:text-[#D4BE93]'
const focusClass = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4BE93]'

function NavLinkItem({ item, onClick, className = '' }) {
  return <Link to={item.to} onClick={onClick} className={`${className} ${focusClass}`.trim()}>{item.label}</Link>
}

function BrandCenter() {
  return (
    <Link to="/" className={`inline-flex items-center justify-center rounded-md ${focusClass}`} aria-label="Thesora - kembali ke beranda">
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

export default function Navbar() {
  const [open, setOpen] = useState(false)
  const [halamanOpen, setHalamanOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const { isAuthenticated, user, logout } = useAuth()

  useEffect(() => { closeMenus() }, [location.pathname])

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

  function handleLogout() {
    closeMenus()
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <header className="sticky top-0 z-40 border-b border-[#FEFEFE]/10 bg-[#282829]">
      <div className="mx-auto grid w-full max-w-7xl grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-2 px-4 py-3 sm:px-6 lg:grid-cols-[1fr_auto_1fr] lg:gap-4 lg:px-8 lg:py-4">
        <nav aria-label="Navigasi utama kiri" className="col-start-1 hidden items-center gap-7 lg:flex">
          {leftNav.map((item) => <NavLinkItem key={item.to} item={item} onClick={closeMenus} className={navClass} />)}
        </nav>

        <div className="col-start-2 flex justify-center"><BrandCenter /></div>

        <div className="col-start-3 hidden items-center justify-end gap-7 lg:flex">
          <nav aria-label="Navigasi utama kanan" className="flex items-center gap-7">
            <Link to="/panduan" onClick={closeMenus} className={`${navClass} ${focusClass}`}>Panduan</Link>

            <div className="relative">
              <button
                type="button"
                aria-expanded={halamanOpen}
                aria-controls="halaman-dropdown"
                aria-haspopup="true"
                onClick={() => setHalamanOpen((value) => !value)}
                onKeyDown={(event) => { if (event.key === 'Escape') setHalamanOpen(false) }}
                className={`${navClass} inline-flex min-h-10 items-center ${focusClass}`}
              >
                Halaman
              </button>
              {halamanOpen ? (
                <div id="halaman-dropdown" className="absolute right-0 top-full mt-3 min-w-[230px] border border-[#FEFEFE]/10 bg-[#282829] p-2 shadow-sm">
                  {halamanItems.map((item) => (
                    <NavLinkItem
                      key={item.to}
                      item={item}
                      onClick={closeMenus}
                      className="block px-4 py-3 text-sm font-medium text-[#FEFEFE]/88 transition-colors hover:bg-[#FEFEFE]/10 hover:text-[#D4BE93]"
                    />
                  ))}
                  {isAuthenticated ? (
                    <button
                      type="button"
                      onClick={handleLogout}
                      className={`mt-1 block w-full px-4 py-3 text-left text-sm font-medium text-[#FEFEFE]/88 transition-colors hover:bg-[#FEFEFE]/10 hover:text-[#D4BE93] ${focusClass}`}
                    >
                      Keluar
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>

            <Link to="/kontak" onClick={closeMenus} className={`${navClass} ${focusClass}`}>Kontak</Link>
          </nav>
        </div>

        <div className="col-start-3 flex justify-end lg:hidden">
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls="mobile-navigation"
            aria-label={open ? 'Tutup navigasi' : 'Buka navigasi'}
            className={`inline-flex size-10 items-center justify-center border border-[#FEFEFE]/25 text-[#FEFEFE] transition-colors hover:border-[#D4BE93] hover:bg-[#FEFEFE]/10 ${focusClass}`}
          >
            {open ? <CloseIcon className="size-5" /> : <MenuIcon className="size-5" />}
          </button>
        </div>
      </div>

      {open ? (
        <nav id="mobile-navigation" aria-label="Navigasi utama seluler" className="border-t border-[#FEFEFE]/10 bg-[#282829] px-4 py-3 lg:hidden">
          <ul className="flex flex-col">
            {leftNav.map((item) => (
              <li key={item.to}>
                <NavLinkItem item={item} onClick={closeMenus} className="block border-b border-[#FEFEFE]/10 py-3 text-sm font-medium text-[#FEFEFE]/88 transition-colors hover:text-[#D4BE93]" />
              </li>
            ))}
            <li><Link to="/panduan" onClick={closeMenus} className={`block border-b border-[#FEFEFE]/10 py-3 text-sm font-medium text-[#FEFEFE]/88 transition-colors hover:text-[#D4BE93] ${focusClass}`}>Panduan</Link></li>
            <li>
              <button
                type="button"
                aria-expanded={halamanOpen}
                aria-controls="halaman-mobile-dropdown"
                aria-haspopup="true"
                onClick={() => setHalamanOpen((value) => !value)}
                className={`w-full border-b border-[#FEFEFE]/10 py-3 text-left text-sm font-medium text-[#FEFEFE]/88 transition-colors hover:text-[#D4BE93] ${focusClass}`}
              >
                Halaman
              </button>
              {halamanOpen ? (
                <ul id="halaman-mobile-dropdown" className="border-b border-[#FEFEFE]/10 bg-[#FEFEFE]/5 py-1">
                  {halamanItems.map((item) => (
                    <li key={item.to}>
                      <NavLinkItem item={item} onClick={closeMenus} className="block py-3 pl-4 pr-3 text-sm font-medium text-[#FEFEFE]/88 transition-colors hover:text-[#D4BE93]" />
                    </li>
                  ))}
                  {isAuthenticated ? (
                    <li>
                      <button type="button" onClick={handleLogout} className={`block w-full px-4 py-3 text-left text-sm font-medium text-[#FEFEFE]/88 transition-colors hover:text-[#D4BE93] ${focusClass}`}>
                        Keluar
                      </button>
                    </li>
                  ) : null}
                </ul>
              ) : null}
            </li>
            <li><Link to="/kontak" onClick={closeMenus} className={`block border-b border-[#FEFEFE]/10 py-3 text-sm font-medium text-[#FEFEFE]/88 transition-colors last:border-b-0 hover:text-[#D4BE93] ${focusClass}`}>Kontak</Link></li>
          </ul>
        </nav>
      ) : null}
    </header>
  )
}
