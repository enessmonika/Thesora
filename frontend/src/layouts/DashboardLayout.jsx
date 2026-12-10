import { useState } from 'react'
import { Outlet } from 'react-router-dom'
import DashboardHeader from '../components/dashboard/DashboardHeader.jsx'
import DashboardSidebar from '../components/dashboard/DashboardSidebar.jsx'

export default function DashboardLayout({ sidebarItems, eyebrow, title, subtitle, profileTo }) {
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <div className="min-h-screen bg-[#EFE6D8]">
      <a
        href="#konten-dashboard"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-brand-900 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Lewati ke konten utama
      </a>

      <DashboardSidebar items={sidebarItems} mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} profileTo={profileTo} />

      <div className="min-w-0 lg:pl-[280px]">
        <DashboardHeader eyebrow={eyebrow} title={title} subtitle={subtitle} onOpenMenu={() => setMobileOpen(true)} />
        <main id="konten-dashboard" className="bg-[#EFE6D8] px-4 py-6 sm:px-6 sm:py-7 lg:px-8">
          <div className="mx-auto w-full max-w-[1400px]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
