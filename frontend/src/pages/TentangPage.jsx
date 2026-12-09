import PublicLayout from '../components/layout/PublicLayout.jsx'

const paragraphs = [
  'Thesora merupakan platform manajemen dan bimbingan skripsi yang dirancang untuk membantu perguruan tinggi dalam mengelola proses pengajuan judul, penetapan dosen pembimbing, pengaturan kuota bimbingan, hingga pemantauan perkembangan penyusunan skripsi mahasiswa secara terintegrasi. Platform ini dikembangkan sebagai solusi untuk mendukung proses administrasi akademik agar berjalan lebih terstruktur, transparan, dan efisien.',
  'Melalui Thesora, mahasiswa dapat mengajukan judul skripsi secara daring serta memperoleh informasi mengenai hasil penetapan dosen pembimbing. Di sisi lain, Ketua Program Studi dapat mengelola pengajuan mahasiswa, menentukan dosen pembimbing pertama dan kedua, serta mempertimbangkan ketersediaan kuota bimbingan setiap dosen dalam proses penugasan.',
  'Thesora juga dirancang untuk membantu mengurangi kendala administrasi yang sering muncul dalam pengelolaan bimbingan skripsi, seperti pencatatan pengajuan yang tersebar, kesulitan memantau penugasan pembimbing, dan pengelolaan kuota yang belum terpusat. Dengan pengelolaan data melalui satu platform, setiap tahapan administrasi diharapkan dapat dilakukan secara lebih sistematis dan mudah dipantau.',
  'Dengan demikian, Thesora tidak hanya berfungsi sebagai media pengajuan judul skripsi, tetapi juga sebagai sarana pendukung pengelolaan administrasi bimbingan skripsi yang menghubungkan kebutuhan mahasiswa dan pengelolaan akademik oleh Ketua Program Studi.',
]

export default function TentangPage() {
  return (
    <PublicLayout>
      <section id="tentang" className="scroll-mt-24 bg-white px-4 pb-20 pt-32 sm:px-6 sm:pb-24 lg:px-8">
        <div className="mx-auto max-w-4xl">
          <p className="text-center text-[11px] font-semibold uppercase tracking-[0.24em] text-brand-900">Pengenalan</p>
          <h1 className="mx-auto mt-5 max-w-3xl text-center font-serif text-3xl font-semibold tracking-tight text-brand-900 sm:text-4xl">
            Tentang Thesora
          </h1>
          <div className="mx-auto mt-5 flex items-center justify-center gap-3" aria-hidden="true">
            <span className="h-px w-10 bg-gold-400/70" />
            <span className="size-1.5 rotate-45 bg-gold-500" />
            <span className="h-px w-10 bg-gold-400/70" />
          </div>
          <div className="mx-auto mt-8 max-w-3xl space-y-5 text-justify text-base leading-8 text-brand-700 sm:leading-8">
            {paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          </div>
          <div className="mx-auto mt-10 flex justify-center" aria-hidden="true">
            <svg viewBox="0 0 64 24" className="h-6 w-16 text-gold-600/70" fill="none">
              <path d="M2 12h22M40 12h22" stroke="currentColor" strokeWidth="1" />
              <path d="M27 7l5 5-5 5-5-5 5-5Z" stroke="currentColor" strokeWidth="1" />
              <circle cx="32" cy="12" r="1.5" fill="currentColor" />
            </svg>
          </div>
        </div>
      </section>
    </PublicLayout>
  )
}
