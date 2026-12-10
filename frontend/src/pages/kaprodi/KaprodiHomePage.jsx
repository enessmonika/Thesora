import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import StudentPhoto from '../../components/common/StudentPhoto.jsx'
import { CalendarIcon } from '../../components/common/icons.jsx'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { fetchKaprodiProfilePhotoBlob, getKaprodiProfile, getKaprodiSubmissions } from '../../services/kaprodiService.js'
import { getAcademicCardImages, uploadAcademicCardImage } from '../../services/academicCardImageService.js'
import { API_BASE_URL } from '../../services/api.js'

const STATUS_LABELS = {
  menunggu_peninjauan: 'Menunggu peninjauan',
  ditolak: 'Ditolak',
  ditetapkan: 'Ditetapkan',
}

// Selaras dengan badge status pada Dashboard Mahasiswa.
const STATUS_STYLES = {
  menunggu_peninjauan: 'bg-amber-50 text-amber-800 ring-amber-200',
  ditolak: 'bg-red-50 text-red-700 ring-red-200',
  ditetapkan: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
}

function applyImageFallback(event, fallbackSrc) {
  if (!fallbackSrc) return
  const image = event.currentTarget
  if (!image) return
  let fallbackUrl
  try { fallbackUrl = new URL(fallbackSrc, window.location.href).href } catch { fallbackUrl = fallbackSrc }
  if (image.src === fallbackUrl) return
  image.src = fallbackSrc
}

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('')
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
  const style = STATUS_STYLES[status] ?? 'bg-brand-50 text-brand-700 ring-brand-200'
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${style}`}>
      {label}
    </span>
  )
}

// Kartu ringkasan mengikuti pola kartu Ringkasan Akademik Dashboard Mahasiswa.
function SummaryItem({ label, value, note }) {
  return (
    <div className="min-w-0 rounded-2xl border border-brand-100 bg-white p-4 shadow-soft">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-500">{label}</p>
      <p className="mt-2 font-serif text-2xl font-semibold leading-none text-brand-900">{value}</p>
      {note ? <p className="mt-2 text-xs leading-5 text-brand-500">{note}</p> : null}
    </div>
  )
}

// Field identitas mengikuti tipografi kartu Profil Mahasiswa.
function ProfileField({ label, value, strong = false }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] leading-4 text-brand-500">{label}</p>
      <p className={`mt-0.5 text-sm leading-5 break-words ${strong ? 'font-semibold' : 'font-medium'} text-brand-900`}>
        {value || 'Belum tersedia'}
      </p>
    </div>
  )
}

export default function KaprodiHomePage() {
  const navigate = useNavigate()
  const { user, logout, profilePhotoVersion } = useAuth()
  const [submissions, setSubmissions] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [photoUrl, setPhotoUrl] = useState(null)
  const [kaprodiEmail, setKaprodiEmail] = useState('')
  const [kaprodiProfilePhotoUrl, setKaprodiProfilePhotoUrl] = useState(null)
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

  // Identitas Kaprodi dari profil Kaprodi existing; tidak mengubah data profil.
  useEffect(() => {
    let active = true
    async function loadKaprodiProfile() {
      try {
        const profile = await getKaprodiProfile()
        if (!active) return
        setKaprodiEmail(profile?.email || '')
        setKaprodiProfilePhotoUrl(profile?.profile_photo_url || null)
      } catch {
        if (active) { setKaprodiEmail(''); setKaprodiProfilePhotoUrl(null) }
      }
    }
    loadKaprodiProfile()
    return () => { active = false }
  }, [profilePhotoVersion])

  // Foto profil Kaprodi dari backend Kaprodi; fallback inisial jika belum tersedia/gagal.
  useEffect(() => {
    let active = true
    let objectUrl = null
    async function loadPhoto() {
      if (!user?.profilePhotoUrl && !kaprodiProfilePhotoUrl) {
        if (active) setPhotoUrl(null)
        return
      }
      try {
        const blob = await fetchKaprodiProfilePhotoBlob(`${profilePhotoVersion || 0}-${Date.now()}`)
        if (!active) return
        objectUrl = URL.createObjectURL(blob)
        setPhotoUrl(objectUrl)
      } catch {
        if (active) setPhotoUrl(null)
      }
    }
    loadPhoto()
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [user?.profilePhotoUrl, kaprodiProfilePhotoUrl, profilePhotoVersion])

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
    <div className="space-y-6 overflow-x-hidden">
      {errorMessage ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{errorMessage}</div> : null}

      {/* Kartu identitas Kaprodi — pola kartu Profil Mahasiswa (layout disamakan dengan Mahasiswa). */}
      <section className="rounded-2xl border border-brand-100 bg-white shadow-soft">
        <div className="border-b border-brand-100 px-4 py-2 sm:px-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Informasi Akun</p>
        </div>
        <div className="px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-5 sm:gap-[68px]">
            <div className="relative shrink-0 self-start">
              <div className="block size-[104px] overflow-hidden rounded-xl border border-brand-100 bg-brand-50 ring-1 ring-brand-100 sm:size-[110px]">
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt="Foto profil Kaprodi"
                    className="h-full w-full object-cover object-center bg-brand-50"
                    onError={() => setPhotoUrl(null)}
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-brand-100 to-brand-50 text-brand-500">
                    <div className="flex size-9 items-center justify-center rounded-full bg-white text-sm font-bold text-brand-700 ring-1 ring-brand-100">
                      {initials(user?.name || user?.fullName)}
                    </div>
                    <span className="mt-1 px-1 text-center text-[9px] font-medium leading-tight">Foto belum tersedia</span>
                  </div>
                )}
              </div>
            </div>

            <div className="min-w-0 self-start py-0.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] leading-4 text-brand-500">Kaprodi</p>
              <div className="mt-2 grid max-w-3xl grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
                <ProfileField label="Nama" value={user?.fullName || user?.name} strong />
                <ProfileField label="Email" value={user?.email || kaprodiEmail} />
                <ProfileField label="Peran" value="Ketua Program Studi" />
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h3 className="font-serif text-xl font-semibold text-brand-900">Ringkasan Akademik</h3>
        </div>
        <p className="text-sm text-brand-500">Status terkini pengajuan tugas akhir mahasiswa.</p>
      </div>

      <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryItem label="Total Pengajuan" value={isLoading ? '—' : stats.total} note="Seluruh pengajuan yang tercatat." />
        <SummaryItem label="Menunggu Peninjauan" value={isLoading ? '—' : stats.menunggu} note="Pengajuan yang belum diputuskan." />
        <SummaryItem label="Ditolak" value={isLoading ? '—' : stats.ditolak} note="Pengajuan dengan status ditolak." />
        <SummaryItem label="Ditetapkan" value={isLoading ? '—' : stats.ditetapkan} note="Pengajuan yang telah ditetapkan." />
      </div>

      <section className="min-w-0 rounded-2xl border border-brand-100 bg-white shadow-soft">
        <div className="flex flex-col gap-2 border-b border-brand-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h3 className="font-serif text-lg font-semibold text-brand-900">Pengajuan Mahasiswa</h3>
            <p className="mt-1 text-xs text-brand-500">Daftar pengajuan tugas akhir yang tercatat di sistem.</p>
          </div>
          {!isLoading && !errorMessage ? (
            <span className="text-xs font-semibold text-brand-500">{submissions.length} pengajuan</span>
          ) : null}
        </div>

        <div>
          {isLoading ? (
            <div className="px-5 py-5 sm:px-6">
              <div className="rounded-xl border border-brand-100 bg-brand-50/40 px-4 py-10 text-center text-sm text-brand-600">Memuat data pengajuan...</div>
            </div>
          ) : null}

          {!isLoading && !errorMessage && submissions.length === 0 ? (
            <div className="px-5 py-5 sm:px-6">
              <div className="rounded-xl border border-dashed border-brand-200 bg-brand-50/30 px-4 py-10 text-center">
                <p className="text-sm font-semibold text-brand-900">Belum ada pengajuan masuk</p>
                <p className="mt-2 text-sm leading-6 text-brand-500">Saat mahasiswa mengajukan judul tugas akhir, data pengajuan akan muncul di sini.</p>
              </div>
            </div>
          ) : null}

          {!isLoading && !errorMessage && submissions.length > 0 ? (
            <ul className="divide-y divide-brand-100">
              {submissions.map((item) => (
                <li key={item.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:gap-4 sm:px-6">
                  <StudentPhoto studentId={item.student_id} photoUrl={item.profile_photo_url} name={item.full_name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-brand-900 break-words">{item.full_name || 'Belum tersedia'}</p>
                        <p className="mt-1 text-xs text-brand-500">{item.student_number || 'Belum tersedia'}</p>
                      </div>
                      <div className="sm:ml-4 sm:shrink-0">
                        <StatusBadge status={item.status} />
                      </div>
                    </div>
                    <p className="mt-2 text-sm font-medium leading-6 text-brand-800 break-words">{item.title || 'Judul belum tersedia'}</p>
                    {item.research_description ? (
                      <p className="mt-1 text-xs leading-5 text-brand-500 line-clamp-2">{item.research_description}</p>
                    ) : null}
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-brand-500">
                      <span>{item.study_program || 'Program studi belum tersedia'}</span>
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarIcon className="size-3.5" />
                        {formatDate(item.submitted_at)}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>

      {/* Fungsi khusus Kaprodi: pengelolaan gambar kartu Ringkasan Akademik mahasiswa. */}
      <section className="min-w-0 rounded-2xl border border-brand-100 bg-white shadow-soft">
        <div className="flex flex-col gap-2 border-b border-brand-100 px-5 py-4 sm:flex-row sm:items-end sm:justify-between sm:px-6">
          <div>
            <h3 className="font-serif text-lg font-semibold text-brand-900">Gambar Ringkasan Akademik</h3>
            <p className="mt-1 text-xs leading-5 text-brand-500">Kaprodi dapat mengganti gambar ilustrasi pada 4 kartu Ringkasan Akademik. Mahasiswa hanya dapat melihat gambar.</p>
          </div>
        </div>
        <div className="px-5 py-5 sm:px-6">
          {cardError ? <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800" role="alert">{cardError}</div> : null}
          <div className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {cardDefs.map((card) => {
              const draft = cardDrafts[card.key]
              const notice = cardNotice[card.key]
              const saving = !!cardSaving[card.key]
              const previewSrc = draft?.preview || cardSrc(card.key)
              return (
                <div key={card.key} className="min-w-0 overflow-hidden rounded-xl border border-brand-100 bg-white">
                  <div className="aspect-[16/9] w-full overflow-hidden bg-brand-100">
                    <img
                      src={previewSrc}
                      alt={card.title}
                      className="h-full w-full object-cover"
                      loading="lazy"
                      onError={(e) => applyImageFallback(e, card.defaultImage)}
                    />
                  </div>
                  <div className="space-y-3 p-4">
                    <div>
                      <p className="text-sm font-semibold text-brand-900">{card.title}</p>
                      <p className="mt-1 text-xs text-brand-500">{cardImages[card.key] ? 'Gambar tersimpan di server.' : 'Menggunakan gambar default lokal.'}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <label className="inline-flex cursor-pointer items-center rounded-lg border border-brand-200 bg-white px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-50">
                        Ganti Gambar
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value=''; onPickCardFile(card.key, f); }} />
                      </label>
                      <button type="button" onClick={() => saveCardImage(card.key)} disabled={!draft || saving} className="inline-flex items-center rounded-lg border border-brand-900 bg-brand-900 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Menyimpan...' : 'Simpan'}</button>
                      <button type="button" onClick={() => cancelCardDraft(card.key)} disabled={!draft || saving} className="inline-flex items-center rounded-lg border border-brand-200 bg-white px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-50">Batal</button>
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
