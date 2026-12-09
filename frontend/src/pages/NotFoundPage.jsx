import { Link } from 'react-router-dom'
import { ArrowRightIcon } from '../components/common/icons.jsx'

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-brand-100 bg-white p-8 text-center shadow-card sm:p-12">
      <p className="font-serif text-6xl font-bold tracking-tight text-brand-200">
        404
      </p>
      <h1 className="mt-4 font-serif text-2xl font-bold text-brand-900">
        Halaman tidak ditemukan
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-brand-600">
        Alamat yang Anda buka belum tersedia pada fondasi frontend Thesora.
        Gunakan salah satu rute yang sudah disiapkan.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          to="/login"
          className="inline-flex items-center gap-2 rounded-xl bg-brand-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-800"
        >
          Ke halaman login
          <ArrowRightIcon />
        </Link>
        <Link
          to="/mahasiswa"
          className="inline-flex items-center rounded-xl border border-brand-200 bg-white px-4 py-2.5 text-sm font-semibold text-brand-700 transition hover:border-brand-300 hover:text-brand-900"
        >
          Halaman mahasiswa
        </Link>
      </div>
    </div>
  )
}
