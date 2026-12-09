import { Link } from 'react-router-dom'

const links = [
  { to: '/', label: 'Beranda' },
  { to: '/login', label: 'Masuk' },
]

export default function Footer() {
  const year = new Date().getFullYear()

  return (
    <footer className="border-t border-brand-200 bg-white">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6 lg:flex-row lg:items-start lg:justify-between lg:px-8">
        <div className="max-w-md">
          <p className="font-serif text-lg font-semibold tracking-tight text-brand-900">Thesora</p>
          <p className="mt-2 text-sm leading-7 text-brand-600">
            Platform pengelolaan pengajuan tugas akhir dan penetapan dosen pembimbing untuk
            lingkungan akademik.
          </p>
        </div>

        <nav aria-label="Navigasi footer">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Navigasi</p>
          <ul className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            {links.map((link) => (
              <li key={link.to}>
                <Link
                  to={link.to}
                  className="text-brand-700 transition-colors hover:text-brand-950"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <div className="border-t border-brand-100">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-4 py-4 text-xs text-brand-500 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>&copy; {year} Thesora. Seluruh hak dilindungi.</p>
          <p>Sistem Pengelolaan Skripsi</p>
        </div>
      </div>
    </footer>
  )
}
