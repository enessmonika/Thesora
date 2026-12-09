import PublicLayout from '../components/layout/PublicLayout.jsx'

const workflow = [
  { step: '01', title: 'Pengajuan Judul', desc: 'Mahasiswa mengajukan judul skripsi beserta informasi penelitian yang diperlukan.' },
  { step: '02', title: 'Peninjauan Kaprodi', desc: 'Kaprodi meninjau pengajuan yang masuk untuk memastikan kelengkapan dan kesesuaiannya.' },
  { step: '03', title: 'Penetapan Pembimbing', desc: 'Kaprodi menetapkan dosen pembimbing bagi mahasiswa yang pengajuannya diproses.' },
  { step: '04', title: 'Pemantauan Status', desc: 'Mahasiswa memantau perkembangan pengajuan dan informasi pembimbing melalui sistem.' },
]

export default function PanduanPage() {
  return (
    <PublicLayout>
      <section id="panduan" className="scroll-mt-24 bg-[#282829] px-4 pb-20 pt-32 text-white sm:px-6 sm:pb-24 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-3xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-gold-300">Panduan</p>
            <h1 className="mt-5 font-serif text-3xl font-semibold leading-tight tracking-tight text-white sm:text-4xl">
              Alur kerja yang jelas dari pengajuan hingga pemantauan.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-8 text-brand-100/80">
              Setiap tahap dirancang untuk membantu proses administrasi tugas akhir berjalan secara tertib, transparan, dan mudah diikuti.
            </p>
          </div>

          <div className="mt-12 grid gap-0 border-t border-white/15 lg:grid-cols-4">
            {workflow.map((item) => (
              <div key={item.step} className="border-b border-white/15 py-8 lg:border-b-0 lg:border-r lg:px-7 lg:py-10 lg:last:border-r-0 lg:first:pl-0 lg:last:pr-0">
                <p className="text-xs font-semibold tracking-[0.18em] text-gold-300">{item.step}</p>
                <h2 className="mt-5 font-serif text-xl font-semibold leading-snug text-white">{item.title}</h2>
                <p className="mt-4 text-sm leading-7 text-brand-100/75">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  )
}
