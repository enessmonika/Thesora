import { Link } from 'react-router-dom'

export default function DashboardPlaceholderPage({ title, description }) {
  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-brand-100 bg-white p-6 shadow-soft sm:p-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Status Fitur</p>
        <h2 className="mt-2 font-serif text-2xl font-semibold tracking-tight text-brand-900">{title}</h2>
        <p className="mt-3 max-w-2xl text-sm leading-7 text-brand-600">{description}</p>
        <div className="mt-6 rounded-xl border border-dashed border-brand-200 bg-brand-50/40 px-4 py-4 text-sm text-brand-700">
          Halaman ini belum tersedia dalam cakupan implementasi saat ini. Tidak ada data palsu yang ditampilkan.
        </div>
        <Link to="/mahasiswa" className="mt-6 inline-flex items-center rounded-xl bg-brand-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800">
          Kembali ke Dashboard
        </Link>
      </section>
    </div>
  )
}
