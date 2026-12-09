import { Link } from 'react-router-dom'
import PublicLayout from '../components/layout/PublicLayout.jsx'

export default function KontakPage() {
  return (
    <PublicLayout>
      <section id="kontak" className="scroll-mt-24 border-b border-brand-100 bg-white px-4 pb-20 pt-32 sm:px-6 sm:pb-24 lg:px-8">
        <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-brand-900">Kontak</p>
            <h1 className="mt-5 font-serif text-3xl font-semibold leading-tight tracking-tight text-brand-900 sm:text-4xl">
              Informasi dan akses platform.
            </h1>
            <p className="mt-6 max-w-xl text-base leading-8 text-brand-700">
              Untuk kebutuhan informasi terkait penggunaan Thesora, silakan berkoordinasi dengan pihak program studi
              atau administrator akademik di lingkungan institusi Anda.
            </p>
          </div>
          <div className="lg:col-span-7">
            <div className="border border-brand-200 bg-[#F1F1F2]">
              <dl>
                <div className="grid gap-2 border-b border-brand-100 px-6 py-5 sm:grid-cols-[170px_1fr] sm:gap-6">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Platform</dt>
                  <dd className="text-sm leading-7 text-brand-800">Thesora — Thesis Supervision &amp; Management Platform</dd>
                </div>
                <div className="grid gap-2 border-b border-brand-100 px-6 py-5 sm:grid-cols-[170px_1fr] sm:gap-6">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Akses</dt>
                  <dd className="text-sm leading-7 text-brand-800">
                    Pengguna masuk melalui halaman{' '}
                    <Link to="/login" className="font-medium text-brand-900 underline decoration-gold-400 underline-offset-4">Masuk</Link>{' '}
                    menggunakan akun yang telah terdaftar.
                  </dd>
                </div>
                <div className="grid gap-2 px-6 py-5 sm:grid-cols-[170px_1fr] sm:gap-6">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Dukungan</dt>
                  <dd className="text-sm leading-7 text-brand-700">
                    Hubungi administrator akademik atau program studi untuk bantuan akun dan penggunaan sistem.
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  )
}
