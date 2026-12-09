import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import PageHeader from '../../components/common/PageHeader.jsx'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { getKaprodiSubmissions } from '../../services/kaprodiService.js'
import { getAcademicCardImages, uploadAcademicCardImage } from '../../services/academicCardImageService.js'
import { API_BASE_URL } from '../../services/api.js'

const STATUS_LABELS = {
  menunggu_peninjauan: 'Menunggu peninjauan',
  ditolak: 'Ditolak',
  ditetapkan: 'Ditetapkan',
}

const STATUS_STYLES = {
  menunggu_peninjauan: 'border-amber-200 bg-amber-50 text-amber-800',
  ditolak: 'border-red-200 bg-red-50 text-red-700',
  ditetapkan: 'border-emerald-200 bg-emerald-50 text-emerald-700',
}

function formatDate(value) {
  if (!value) return '-'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function StatusBadge({ status }) {
  const label = STATUS_LABELS[status] ?? status ?? '-'
  const style = STATUS_STYLES[status] ?? 'border-brand-200 bg-brand-50 text-brand-700'
  return (
    <span className={`inline-flex items-center border px-2.5 py-1 text-xs font-medium ${style}`}>
      {label}
    </span>
  )
}

function SummaryItem({ label, value, note }) {
  return (
    <div className="border border-brand-200 bg-white px-5 py-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-500">{label}</p>
      <p className="mt-2 font-serif text-2xl font-semibold text-brand-900">{value}</p>
      {note ? <p className="mt-2 text-xs leading-5 text-brand-500">{note}</p> : null}
    </div>
  )
}

export default function KaprodiHomePage() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const [submissions, setSubmissions] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [cardImages, setCardImages] = useState({})
  const [cardLoading, setCardLoading] = useState(true)
  const [cardError, setCardError] = useState('')
  const [cardDrafts, setCardDrafts] = useState({}) // {key: {file, preview, name}}
  const [cardSaving, setCardSaving] = useState({})
  const [cardNotice, setCardNotice] = useState({})

  const cardDefs = [
    { key: 'submission', title: 'Pengajuan Judul', defaultImage: '/images/submission-illustration.jpg' },
    { key: 'thesis', title: 'Tugas Akhir', defaultImage: '/images/thesis-research.jpg' },
    { key: 'supervisor', title: 'Dosen Pembimbing', defaultImage: '/images/supervisor-guidance.jpg' },
    { key: 'progress', title: 'Progres Bimbingan', defaultImage: '/images/thesis-progress.jpg' },
  ]
  function cardSrc(key) {
    const row = cardImages[key]
    if (row && row.image_url) return API_BASE_URL + row.image_url
    const def = cardDefs.find((d) => d.key === key)
    return def ? def.defaultImage : ''
  }
  async function loadCardImages() {
    setCardLoading(true)
    setCardError('')
    try {
      const rows = await getAcademicCardImages()
      const map = {}
      for (const row of rows) { if (row && row.card_key) map[row.card_key] = row }
      setCardImages(map)
    } catch (err) {
      const status = err?.response?.status
      if (status === 401) { logout(); navigate('/login', { replace: true, state: { message: 'Sesi Anda berakhir. Silakan login kembali.' } }); return }
      setCardError('Gagal memuat gambar kartu. Gambar default lokal ditampilkan.')
    } finally {
      setCardLoading(false)
    }
  }
  function onPickCardFile(key, file) {
    if (!file) return
    const allowed = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowed.includes(file.type)) { setCardNotice((p) => ({ ...p, [key]: { type: 'error', text: 'Format tidak didukung. Gunakan JPG, PNG, atau WebP.' } })); return }
    if (file.size > 2 * 1024 * 1024) { setCardNotice((p) => ({ ...p, [key]: { type: 'error', text: 'Ukuran file melebihi 2 MB.' } })); return }
    const reader = new FileReader()
    reader.onload = () => {
      setCardDrafts((p) => ({ ...p, [key]: { file, preview: String(reader.result || ''), name: file.name } }))
      setCardNotice((p) => ({ ...p, [key]: { type: 'info', text: 'Preview siap. Klik Simpan untuk mengganti gambar.' } }))
    }
    reader.readAsDataURL(file)
  }
  function cancelCardDraft(key) {
    setCardDrafts((p) => { const n = { ...p }; delete n[key]; return n })
    setCardNotice((p) => { const n = { ...p }; delete n[key]; return n })
  }
  async function saveCardImage(key) {
    const draft = cardDrafts[key]
    if (!draft?.file) return
    setCardSaving((p) => ({ ...p, [key]: true }))
    setCardNotice((p) => ({ ...p, [key]: { type: 'info', text: 'Mengunggah gambar...' } }))
    try {
      const saved = await uploadAcademicCardImage(key, draft.file)
      setCardImages((p) => ({ ...p, [key]: saved }))
      setCardDrafts((p) => { const n = { ...p }; delete n[key]; return n })
      setCardNotice((p) => ({ ...p, [key]: { type: 'success', text: 'Gambar berhasil disimpan.' } }))
    } catch (err) {
      const status = err?.response?.status
      const detail = err?.response?.data?.detail
      if (status === 401) { logout(); navigate('/login', { replace: true, state: { message: 'Sesi Anda berakhir. Silakan login kembali.' } }); return }
      if (status === 403) { setCardNotice((p) => ({ ...p, [key]: { type: 'error', text: 'Akses ditolak. Hanya Kaprodi yang dapat mengganti gambar kartu.' } })); return }
      setCardNotice((p) => ({ ...p, [key]: { type: 'error', text: (typeof detail === 'string' && detail) ? detail : 'Gagal menyimpan gambar. Coba lagi.' } }))
    } finally {
      setCardSaving((p) => ({ ...p, [key]: false }))
    }
  }

  useEffect(() => {
    let active = true

    async function loadSubmissions() {
      setIsLoading(true)
      setErrorMessage('')
      try {
        const data = await getKaprodiSubmissions()
        if (!active) return
        setSubmissions(Array.isArray(data) ? data : [])
      } catch (error) {
        if (!active) return
        const status = error?.response?.status
        if (status === 401) {
          logout()
          navigate('/login', { replace: true, state: { message: 'Sesi Anda berakhir. Silakan login kembali.' } })
          return
        }
        if (status === 403) {
          setErrorMessage('Akses ditolak. Pastikan Anda login sebagai kaprodi.')
          return
        }
        if (!error?.response) {
          setErrorMessage('Server tidak dapat dihubungi. Periksa koneksi backend.')
          return
        }
        setErrorMessage('Gagal memuat data pengajuan. Silakan coba lagi.')
      } finally {
        if (active) setIsLoading(false)
      }
    }

    loadSubmissions()
    loadCardImages()
    return () => { active = false }
  }, [logout, navigate])

  const stats = useMemo(() => {
    const total = submissions.length
    const menunggu = submissions.filter((s) => s.status === 'menunggu_peninjauan').length
    const ditolak = submissions.filter((s) => s.status === 'ditolak').length
    const ditetapkan = submissions.filter((s) => s.status === 'ditetapkan').length
    return { total, menunggu, ditolak, ditetapkan }
  }, [submissions])

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Portal Kaprodi"
        title="Dashboard Kaprodi"
        description="Ringkasan akun dan daftar pengajuan tugas akhir mahasiswa yang masuk ke program studi."
      />

      <div className="grid gap-6 lg:grid-cols-[1.35fr_0.95fr]">
        <section className="border border-brand-200 bg-white">
          <div className="border-b border-brand-100 px-6 py-5 sm:px-7">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Informasi Akun</p>
            <h2 className="mt-2 font-serif text-2xl font-semibold tracking-tight text-brand-900">{user?.name || '-'}</h2>
          </div>
          <dl className="grid gap-px bg-brand-100 sm:grid-cols-2">
            <div className="bg-white px-6 py-5 sm:px-7">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-500">Peran</dt>
              <dd className="mt-2 text-sm font-medium text-brand-900">Ketua Program Studi</dd>
            </div>
            <div className="bg-white px-6 py-5 sm:px-7">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-500">Email</dt>
              <dd className="mt-2 text-sm font-medium text-brand-900 break-words">{user?.email || '-'}</dd>
            </div>
          </dl>
        </section>

        <section className="border border-brand-200 bg-brand-50/50 px-6 py-6 sm:px-7">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Ruang Kerja</p>
          <h2 className="mt-2 font-serif text-xl font-semibold text-brand-900">Pengajuan Mahasiswa</h2>
          <p className="mt-3 text-sm leading-7 text-brand-600">
            Halaman ini menampilkan pengajuan tugas akhir yang tercatat di sistem. Data diperbarui saat halaman dimuat.
          </p>
          <p className="mt-4 text-xs leading-5 text-brand-500">
            Ringkasan dan daftar di bawah bersumber dari data pengajuan yang tersedia.
          </p>
        </section>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryItem label="Total Pengajuan" value={isLoading ? '—' : stats.total} note="Seluruh pengajuan yang tercatat." />
        <SummaryItem label="Menunggu Peninjauan" value={isLoading ? '—' : stats.menunggu} note="Pengajuan yang belum diputuskan." />
        <SummaryItem label="Ditolak" value={isLoading ? '—' : stats.ditolak} note="Pengajuan dengan status ditolak." />
        <SummaryItem label="Ditetapkan" value={isLoading ? '—' : stats.ditetapkan} note="Pengajuan yang telah ditetapkan." />
      </div>

      <section className="border border-brand-200 bg-white">
        <div className="flex flex-col gap-2 border-b border-brand-100 px-6 py-5 sm:flex-row sm:items-end sm:justify-between sm:px-7">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Daftar Pengajuan</p>
            <h2 className="mt-2 font-serif text-xl font-semibold text-brand-900">Pengajuan Tugas Akhir</h2>
          </div>
          {!isLoading && !errorMessage ? (
            <p className="text-xs text-brand-500">{submissions.length} pengajuan</p>
          ) : null}
        </div>

        <div className="px-6 py-6 sm:px-7">
          {errorMessage ? (
            <div className="border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert">
              {errorMessage}
            </div>
          ) : null}

          {isLoading ? (
            <div className="border border-brand-100 bg-brand-50/40 px-4 py-10 text-center text-sm text-brand-600">
              Memuat data pengajuan...
            </div>
          ) : null}

          {!isLoading && !errorMessage && submissions.length === 0 ? (
            <div className="border border-dashed border-brand-200 bg-brand-50/30 px-4 py-10 text-center">
              <p className="text-sm font-medium text-brand-800">Belum ada pengajuan masuk</p>
              <p className="mt-2 text-sm leading-6 text-brand-500">
                Saat mahasiswa mengajukan judul tugas akhir, data pengajuan akan muncul di sini.
              </p>
            </div>
          ) : null}

          {!isLoading && !errorMessage && submissions.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="min-w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-brand-200 text-[11px] uppercase tracking-[0.12em] text-brand-500">
                    <th className="px-3 py-3 font-semibold">Mahasiswa</th>
                    <th className="px-3 py-3 font-semibold">Judul</th>
                    <th className="px-3 py-3 font-semibold">Status</th>
                    <th className="px-3 py-3 font-semibold">Tanggal Pengajuan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-100">
                  {submissions.map((item) => (
                    <tr key={item.id} className="align-top">
                      <td className="px-3 py-4">
                        <p className="font-medium text-brand-900">{item.full_name}</p>
                        <p className="mt-1 text-xs text-brand-500">{item.student_number}</p>
                        {item.study_program ? (
                          <p className="mt-1 text-xs text-brand-500">{item.study_program}</p>
                        ) : null}
                      </td>
                      <td className="px-3 py-4">
                        <p className="font-medium leading-6 text-brand-900">{item.title}</p>
                        {item.research_description ? (
                          <p className="mt-1 max-w-2xl text-xs leading-5 text-brand-500 line-clamp-2">
                            {item.research_description}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-3 py-4">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="px-3 py-4 whitespace-nowrap text-brand-700">{formatDate(item.submitted_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </section>

      <section className="border border-brand-200 bg-white">
        <div className="flex flex-col gap-2 border-b border-brand-100 px-6 py-5 sm:flex-row sm:items-end sm:justify-between sm:px-7">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Pengelolaan Konten</p>
            <h2 className="mt-2 font-serif text-xl font-semibold text-brand-900">Gambar Ringkasan Akademik</h2>
            <p className="mt-2 text-sm leading-6 text-brand-600">Kaprodi dapat mengganti gambar ilustrasi pada 4 kartu Ringkasan Akademik. Mahasiswa hanya dapat melihat gambar.</p>
          </div>
        </div>
        <div className="px-6 py-6 sm:px-7">
          {cardError ? <div className="mb-4 border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800" role="alert">{cardError}</div> : null}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {cardDefs.map((card) => {
              const draft = cardDrafts[card.key]
              const notice = cardNotice[card.key]
              const saving = !!cardSaving[card.key]
              const previewSrc = draft?.preview || cardSrc(card.key)
              return (
                <div key={card.key} className="border border-brand-200 bg-white">
                  <div className="aspect-[4/3] w-full overflow-hidden bg-brand-100">
                    <img src={previewSrc} alt={card.title} className="h-full w-full object-cover" loading="lazy" />
                  </div>
                  <div className="space-y-3 p-4">
                    <div>
                      <p className="text-sm font-semibold text-brand-900">{card.title}</p>
                      <p className="mt-1 text-xs text-brand-500">{cardImages[card.key] ? 'Gambar tersimpan di server.' : 'Menggunakan gambar default lokal.'}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <label className="inline-flex cursor-pointer items-center border border-brand-200 bg-white px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-50">
                        Ganti Gambar
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value=''; onPickCardFile(card.key, f); }} />
                      </label>
                      <button type="button" onClick={() => saveCardImage(card.key)} disabled={!draft || saving} className="inline-flex items-center border border-brand-900 bg-brand-900 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Menyimpan...' : 'Simpan'}</button>
                      <button type="button" onClick={() => cancelCardDraft(card.key)} disabled={!draft || saving} className="inline-flex items-center border border-brand-200 bg-white px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50">Batal</button>
                    </div>
                    {draft?.name ? <p className="text-[11px] text-brand-500 break-words">File: {draft.name}</p> : null}
                    {notice ? <p className={notice.type === 'error' ? 'text-[11px] leading-5 text-red-700' : notice.type === 'success' ? 'text-[11px] leading-5 text-emerald-700' : 'text-[11px] leading-5 text-brand-600'}>{notice.text}</p> : null}
                  </div>
                </div>
              )
            })}
          </div>
          {cardLoading ? <p className="mt-4 text-xs text-brand-500">Memuat metadata gambar...</p> : null}
        </div>
      </section>
    </div>
  )
}
