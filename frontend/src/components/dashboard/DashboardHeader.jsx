import { MenuIcon } from '../common/icons.jsx'

function formatDateId(date) {
  return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date)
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

  return (
    <header className="sticky top-0 z-20 border-b border-[#E6D8C8] bg-[#EFE6D8]/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1400px] items-center gap-4 px-4 py-4 sm:px-6 lg:px-8">
        <button type="button" onClick={onOpenMenu} className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-[#DDD0BE] bg-[#F7F2EA] text-brand-700 hover:bg-[#F0E8DC] lg:hidden" aria-label="Buka menu">
          <MenuIcon className="size-5" />
        </button>

        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold-700">{eyebrow}</p>
          {subtitle ? <p className="mt-2 max-w-2xl text-sm leading-6 text-brand-600">{subtitle}</p> : null}
          <p className="mt-2 text-xs font-medium text-brand-500 md:hidden">{today}</p>
        </div>

        <div className="hidden shrink-0 items-center gap-3 md:flex">
          <div className="flex size-10 items-center justify-center rounded-xl border border-[#DDD0BE] bg-[#F7F2EA] text-brand-700" aria-hidden="true" title="Notifikasi">
            <BellIcon className="size-5" />
          </div>
          <p className="text-sm font-medium text-brand-600">{today}</p>
        </div>
      </div>
    </header>
  )
}
