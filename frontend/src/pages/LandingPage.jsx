import { Link } from 'react-router-dom'
import PublicLayout from '../components/layout/PublicLayout.jsx'
import { ArrowRightIcon } from '../components/common/icons.jsx'

const aboutParagraphs = [
  'Thesora merupakan platform manajemen dan bimbingan skripsi yang dirancang untuk membantu perguruan tinggi dalam mengelola proses pengajuan judul, penetapan dosen pembimbing, pengaturan kuota bimbingan, hingga pemantauan perkembangan penyusunan skripsi mahasiswa secara terintegrasi. Platform ini dikembangkan sebagai solusi untuk mendukung proses administrasi akademik agar berjalan lebih terstruktur, transparan, dan efisien.',
  'Melalui Thesora, mahasiswa dapat mengajukan judul skripsi secara daring serta memperoleh informasi mengenai hasil penetapan dosen pembimbing. Di sisi lain, Kaprodi dapat mengelola pengajuan mahasiswa, menentukan dosen pembimbing pertama dan kedua, serta mempertimbangkan ketersediaan kuota bimbingan setiap dosen dalam proses penugasan.',
  'Thesora juga dirancang untuk membantu mengurangi kendala administrasi yang sering muncul dalam pengelolaan bimbingan skripsi, seperti pencatatan pengajuan yang tersebar, kesulitan memantau penugasan pembimbing, dan pengelolaan kuota yang belum terpusat. Dengan pengelolaan data melalui satu platform, setiap tahapan administrasi diharapkan dapat dilakukan secara lebih sistematis dan mudah dipantau.',
  'Dengan demikian, Thesora tidak hanya berfungsi sebagai media pengajuan judul skripsi, tetapi juga sebagai sarana pendukung pengelolaan administrasi bimbingan skripsi yang menghubungkan kebutuhan mahasiswa dan pengelolaan akademik.',
]

export default function LandingPage() {
  return (
    <PublicLayout showNavbar={false} showFooter={false}>
      <section id="beranda" className="relative min-h-[100svh] scroll-mt-24 overflow-hidden bg-brand-950 text-white">
        {/* Background: foto kampus (Pexels, disetujui pemilik proyek). Bukan gedung institusi Thesora.
            Foto: "Exterior of a University" — Egor Komarov (Pexels) — https://www.pexels.com/photo/exterior-of-a-university-12702956/ — Pexels License */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <img
            src="/images/hero-campus.jpg"
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-center"
            draggable="false"
            decoding="async"
            fetchPriority="high"
          />
          <div className="absolute inset-0 bg-[#282829]/62" />
          <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(40,40,41,0.55)_0%,rgba(40,40,41,0.35)_35%,rgba(40,40,41,0.72)_100%)]" />
          <div className="absolute inset-x-0 bottom-0 h-40 bg-[linear-gradient(to_top,rgba(40,40,41,0.88),transparent)]" />
        </div>

        <div className="relative mx-auto flex min-h-[100svh] max-w-5xl flex-col items-center justify-center px-4 pb-20 pt-12 text-center sm:px-6 lg:px-8">
          <img
            src="/images/thesora-hero-logo-transparent.png"
            alt="Thesora"
            className="mx-auto mb-10 h-[60px] w-auto max-w-[200px] object-contain sm:mb-12 sm:h-[72px] sm:max-w-[240px] lg:h-[84px]"
            draggable="false"
            decoding="async"
          />
          <h1 className="mx-auto max-w-2xl font-serif text-[24px] font-bold leading-[1.2] tracking-tight text-white sm:text-[28px] sm:leading-[1.18] lg:text-[32px] lg:leading-[1.16]">
            <span className="block">Platform Manajemen dan</span>
            <span className="block">Bimbingan Skripsi</span>
          </h1>
          <p className="mx-auto mt-7 max-w-2xl text-base leading-8 text-brand-100/85 sm:text-[17px]">
            Platform terintegrasi untuk mengelola pengajuan judul, penugasan pembimbing, kuota bimbingan, serta pemantauan progres skripsi.
          </p>
          <div className="mt-10 flex justify-center">
            <Link
              to="/login"
              className="inline-flex min-w-[170px] items-center justify-center gap-2 bg-gold-500 px-7 py-3.5 text-sm font-semibold text-brand-950 transition-colors hover:bg-gold-400/90"
            >
              Ajukan Skripsi
              <ArrowRightIcon className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      <section id="tentang" className="scroll-mt-24 bg-white px-4 py-20 sm:px-6 sm:py-24 lg:px-8">
        <div className="mx-auto max-w-4xl">
          <p className="text-center text-[11px] font-semibold uppercase tracking-[0.24em] text-brand-900">Pengenalan</p>
          <h2 className="mx-auto mt-5 max-w-3xl text-center font-serif text-3xl font-semibold tracking-tight text-brand-900 sm:text-4xl">
            Tentang Thesora
          </h2>
          <div className="mx-auto mt-5 flex items-center justify-center gap-3" aria-hidden="true">
            <span className="h-px w-10 bg-gold-400/70" />
            <span className="size-1.5 rotate-45 bg-gold-500" />
            <span className="h-px w-10 bg-gold-400/70" />
          </div>
          <div className="mx-auto mt-8 max-w-3xl space-y-5 text-justify text-base leading-8 text-brand-700 sm:leading-8">
            {aboutParagraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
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
