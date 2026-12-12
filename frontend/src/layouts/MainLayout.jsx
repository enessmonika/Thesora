import { Outlet, useLocation } from 'react-router-dom'
import Footer from '../components/layout/Footer.jsx'
import Navbar from '../components/layout/Navbar.jsx'

export default function MainLayout() {
  const location = useLocation()
  const isAuthStandalone = location.pathname === '/login' || location.pathname === '/forgot-password'

  return (
    <div className="flex min-h-screen flex-col bg-[#fbfaf7]">
      <a
        href="#konten-utama"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-brand-900 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Lewati ke konten utama
      </a>

      {!isAuthStandalone ? <Navbar /> : null}

      <main id="konten-utama" className="flex-1">
        {isAuthStandalone ? (
          <Outlet />
        ) : (
          <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
            <Outlet />
          </div>
        )}
      </main>

      {!isAuthStandalone ? <Footer /> : null}
    </div>
  )
}
