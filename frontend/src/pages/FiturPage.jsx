import PublicLayout from '../components/layout/PublicLayout.jsx'

const features = [
  {
    title: 'Pengajuan Judul',
    description: 'Mahasiswa mengajukan judul tugas akhir secara online.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="size-5" aria-hidden="true">
        <path d="M7 3.75h7L19.25 9v11.25H7A2.25 2.25 0 0 1 4.75 18V6A2.25 2.25 0 0 1 7 3.75Z" stroke="currentColor" strokeWidth="1.6" />
        <path d="M14 3.75V9h5.25M8.5 13h7M8.5 16.5h4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    title: 'Penugasan Pembimbing',
    description: 'Kaprodi menetapkan dua dosen pembimbing.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="size-5" aria-hidden="true">
        <path d="M12 12.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5Z" stroke="currentColor" strokeWidth="1.6" />
        <path d="M6.5 19.25c0-2.9 2.46-4.75 5.5-4.75s5.5 1.85 5.5 4.75" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M18.25 8.25v4.5M16 10.5h4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    title: 'Manajemen Kuota',
    description: 'Pengelolaan kuota bimbingan dosen.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="size-5" aria-hidden="true">
        <path d="M5 19V9.5M10 19V5M15 19v-7M20 19V7.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    title: 'Pemantauan Progres',
    description: 'Pemantauan status pengajuan tugas akhir.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" className="size-5" aria-hidden="true">
        <path d="M4 12.5 8.2 16.5 12 9l3.2 5 1.3-2H20" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M4 5h16v14H4z" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
]

export default function FiturPage() {
  return (
    <PublicLayout>
      <section id="fitur" className="scroll-mt-24 bg-[#F1F1F2] px-4 pb-20 pt-32 sm:px-6 sm:pb-24 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-brand-900">Layanan Utama</p>
            <h1 className="mt-5 font-serif text-3xl font-semibold tracking-tight text-brand-900 sm:text-4xl">Fitur Utama</h1>
            <p className="mx-auto mt-5 max-w-2xl text-base leading-8 text-brand-700">
              Empat area utama untuk mendukung pengajuan, penetapan pembimbing, kuota bimbingan, dan pemantauan status tugas akhir.
            </p>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
            {features.map((feature) => (
              <article key={feature.title} className="border border-brand-200 bg-white p-6">
                <div className="inline-flex size-10 items-center justify-center border border-gold-400/30 bg-brand-950 text-gold-400">
                  {feature.icon}
                </div>
                <h2 className="mt-5 font-serif text-[1.35rem] font-semibold leading-snug tracking-tight text-brand-900">{feature.title}</h2>
                <p className="mt-3 text-sm leading-7 text-brand-600">{feature.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  )
}
