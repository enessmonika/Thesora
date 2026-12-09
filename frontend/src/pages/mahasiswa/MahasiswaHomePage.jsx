import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { getMySubmissions } from '../../services/thesisSubmissionService.js'
import { getAcademicCardImages } from '../../services/academicCardImageService.js'
import { uploadMyProfilePhoto, fetchMyProfilePhotoBlob } from '../../services/profileService.js'
import { API_BASE_URL } from '../../services/api.js'
import { DocIcon, UsersIcon } from '../../components/common/icons.jsx'

const STATUS_LABELS = {
  menunggu_peninjauan: 'Menunggu pemeriksaan',
  ditolak: 'Ditolak',
  ditetapkan: 'Disetujui',
}
const STATUS_STYLES = {
  menunggu_peninjauan: 'bg-amber-50 text-amber-800 ring-amber-200',
  ditolak: 'bg-red-50 text-red-700 ring-red-200',
  ditetapkan: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
}

function formatDateTime(value) {
  if (!value) return '-'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '-'
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d)
}
function formatDate(value) {
  if (!value) return '-'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '-'
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
}
function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('')
}
function StatusBadge({ status, labelOverride }) {
  const label = labelOverride ?? (STATUS_LABELS[status] ?? status ?? '-')
  const style = STATUS_STYLES[status] ?? 'bg-brand-50 text-brand-700 ring-brand-200'
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${style}`}>{label}</span>
}
function Arrow({ className = 'size-4' }) {
  return <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true"><path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
}
function ClockIcon({ className = 'size-5' }) {
  return <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true"><circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.8"/><path d="M12 7v5l3 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
}
function CameraIcon({ className = 'size-4' }) {
  return <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true"><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.2-2h6.6L16.5 7h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-9Z" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="13" r="3" stroke="currentColor" strokeWidth="1.8"/></svg>
}

function EmptyIllustration() {
  return (
    <svg viewBox="0 0 120 120" className="h-full w-full" aria-hidden="true">
      <circle cx="58" cy="58" r="42" fill="#F3F7FB"/>
      <rect x="38" y="30" width="34" height="46" rx="5" fill="white" stroke="#9BB8D8" strokeWidth="2"/>
      <path d="M46 42h18M46 50h14M46 58h10" stroke="#C6D9EA" strokeWidth="2" strokeLinecap="round"/>
      <circle cx="74" cy="72" r="12" fill="#FBF7EC" stroke="#C48F2F" strokeWidth="2"/>
      <path d="M83 81l8 8" stroke="#C48F2F" strokeWidth="2.4" strokeLinecap="round"/>
    </svg>
  )
}

function SummaryCard({ title, status, description, imageSrc, imageAlt, to }) {
  const content = (
    <div className="group flex h-full flex-col overflow-hidden rounded-2xl border border-brand-100 bg-white shadow-soft transition hover:-translate-y-0.5 hover:shadow-card">
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-brand-100">
        <img src={imageSrc} alt={imageAlt} className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]" loading="lazy" />
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-brand-950/20 to-transparent"></div>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 flex-1 text-[15px] font-semibold leading-5 text-brand-900">{title}</p>
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-400 group-hover:text-brand-700">
            <Arrow />
          </span>
        </div>
        <div className="mt-2.5">
          <span className="inline-flex rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-brand-100">{status}</span>
        </div>
        {description ? <p className="mt-2.5 text-[11px] leading-4 text-brand-500">{description}</p> : null}
      </div>
    </div>
  )
  return to ? <Link to={to} className="block h-full min-w-0">{content}</Link> : <div className="min-w-0">{content}</div>
}

export default function MahasiswaHomePage() {
  const navigate = useNavigate()
  const { user, logout, refreshMe } = useAuth()
  const [submissions, setSubmissions] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [savedPhotoUrl, setSavedPhotoUrl] = useState(null)
  const [savedPhotoVersion, setSavedPhotoVersion] = useState(0)
  const [photoUploading, setPhotoUploading] = useState(false)
  const [photoMessage, setPhotoMessage] = useState('')
  const [photoMessageType, setPhotoMessageType] = useState('success')
  const [menuOpen, setMenuOpen] = useState(false)
  const [photoViewOpen, setPhotoViewOpen] = useState(false)
  const [cardImages, setCardImages] = useState({})
  const fileRef = useRef(null)
  const photoUploadingRef = useRef(false)
  const photoMessageTimeoutRef = useRef(null)

  const defaultCardImages = {
    submission: '/images/submission-illustration.jpg',
    thesis: '/images/thesis-research.jpg',
    supervisor: '/images/supervisor-guidance.jpg',
    progress: '/images/thesis-progress.jpg',
  }
  function cardImageSrc(key) {
    const row = cardImages[key]
    if (row && row.image_url) return API_BASE_URL + row.image_url
    return defaultCardImages[key]
  }

  useEffect(() => {
    let active = true
    async function loadProfile() {
      if (user?.role !== 'mahasiswa') return
      try { await refreshMe() } catch (err) {
        if (!active) return
        if (err?.response?.status === 401) {
          logout()
          navigate('/login', { replace: true, state: { message: 'Sesi Anda berakhir. Silakan login kembali.' } })
        }
      }
    }
    loadProfile()
    return () => { active = false }
  }, [user?.role, refreshMe, logout, navigate])

  // Revoke object URL foto tersimpan agar tidak bocor saat berubah / unmount.
  useEffect(() => () => {
    if (savedPhotoUrl) { try { URL.revokeObjectURL(savedPhotoUrl) } catch { /* ignore */ } }
  }, [savedPhotoUrl])

  useEffect(() => () => {
    if (photoMessageTimeoutRef.current) clearTimeout(photoMessageTimeoutRef.current)
  }, [])

  // Muat foto profil tersimpan dari backend (auth) sebagai object URL lokal.
  useEffect(() => {
    let active = true
    async function loadSavedPhoto() {
      if (!user?.profilePhotoUrl) { if (active) setSavedPhotoUrl(null); return }
      try {
        const blob = await fetchMyProfilePhotoBlob()
        if (!active) return
        const objUrl = URL.createObjectURL(blob)
        if (active) setSavedPhotoUrl(objUrl)
      } catch { /* pertahankan foto profil lama jika pengambilan ulang gagal */ }
    }
    loadSavedPhoto()
    return () => { active = false }
  }, [user?.profilePhotoUrl, savedPhotoVersion])

  useEffect(() => {
    let active = true
    async function loadCardImages() {
      try {
        const rows = await getAcademicCardImages()
        if (!active) return
        const map = {}
        for (const row of rows) { if (row && row.card_key) map[row.card_key] = row }
        setCardImages(map)
      } catch {
        // fallback ke gambar default lokal
      }
    }
    loadCardImages()
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    async function loadSubmissions() {
      setIsLoading(true)
      setErrorMessage('')
      try {
        const data = await getMySubmissions()
        if (!active) return
        setSubmissions(Array.isArray(data) ? data : [])
      } catch (error) {
        if (!active) return
        const status = error?.response?.status
        if (status === 401) { logout(); navigate('/login', { replace: true, state: { message: 'Sesi Anda berakhir. Silakan login kembali.' } }); return }
        if (status === 403) { setErrorMessage('Akses ditolak. Pastikan Anda login sebagai mahasiswa.'); return }
        if (!error?.response) { setErrorMessage('Server tidak dapat dihubungi. Periksa koneksi backend.'); return }
        setErrorMessage('Gagal memuat data dashboard. Silakan coba lagi.')
      } finally { if (active) setIsLoading(false) }
    }
    loadSubmissions()
    return () => { active = false }
  }, [logout, navigate])

  const latest = submissions[0] ?? null
  const latestStatus = latest ? (STATUS_LABELS[latest.status] ?? latest.status ?? '-') : 'Belum diajukan'
  const hasSubmission = submissions.length > 0
  const activities = useMemo(() => submissions.slice(0, 5).map((s) => ({ id: s.id, title: 'Pengajuan judul dibuat', detail: s.title, time: s.submitted_at, status: s.status })), [submissions])

  function clearPhotoMessage() {
    if (photoMessageTimeoutRef.current) {
      clearTimeout(photoMessageTimeoutRef.current)
      photoMessageTimeoutRef.current = null
    }
    setPhotoMessage('')
  }
  function showPhotoMessage(message, type = 'success') {
    if (photoMessageTimeoutRef.current) clearTimeout(photoMessageTimeoutRef.current)
    setPhotoMessage(message)
    setPhotoMessageType(type)
    photoMessageTimeoutRef.current = setTimeout(() => {
      setPhotoMessage('')
      photoMessageTimeoutRef.current = null
    }, 5500)
  }

  function handlePhotoPick() {
    if (photoUploadingRef.current) return
    setMenuOpen((v) => !v)
  }
  function handleUploadPick() {
    if (photoUploadingRef.current) return
    setMenuOpen(false)
    clearPhotoMessage()
    fileRef.current?.click()
  }
  function handlePhotoView() {
    if (!savedPhotoUrl) return
    setMenuOpen(false)
    setPhotoViewOpen(true)
  }
  async function handlePhotoChange(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || photoUploadingRef.current) return

    const allowed = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowed.includes(file.type)) {
      showPhotoMessage('Format tidak didukung. Gunakan JPG, PNG, atau WebP.', 'error')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      showPhotoMessage('Ukuran foto melebihi 2 MB. Pilih file yang lebih kecil.', 'error')
      return
    }

    photoUploadingRef.current = true
    setPhotoUploading(true)
    setMenuOpen(false)
    clearPhotoMessage()
    try {
      await uploadMyProfilePhoto(file) // endpoint permanen yang sudah ada
      try { await refreshMe() } catch { /* upload sudah tersimpan; saved photo dimuat dari backend */ }
      setSavedPhotoVersion((v) => v + 1)
      showPhotoMessage('Foto profil berhasil diperbarui.', 'success')
    } catch (err) {
      const detail = err?.response?.data?.detail
      let msg = 'Gagal menyimpan foto profil. Foto lama tetap tersimpan. Silakan coba lagi.'
      if (typeof detail === 'string' && detail.trim()) msg = detail
      else if (!err?.response) msg = 'Server tidak dapat dihubungi. Foto lama tetap tersimpan. Silakan coba lagi.'
      // Foto lama tidak dibersihkan; pengguna dapat memilih foto baru untuk mencoba lagi.
      showPhotoMessage(msg, 'error')
    } finally {
      photoUploadingRef.current = false
      setPhotoUploading(false)
      setMenuOpen(false)
    }
  }

  return (
    <div className="space-y-6 overflow-x-hidden">
      {errorMessage ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{errorMessage}</div> : null}

      {/* Row 2: Profil Mahasiswa (full/proportional width) */}
      <section className="rounded-2xl border border-brand-100 bg-white shadow-soft">
        <div className="border-b border-brand-100 px-5 py-4 sm:px-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Profil Mahasiswa</p>
        </div>
        <div className="p-5 sm:p-6">
          <div className="grid gap-6 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-start">
            <div className="flex justify-center sm:justify-start">
              <div>
                <div className="relative">
                  <button
                    type="button"
                    onClick={handlePhotoPick}
                    disabled={photoUploading}
                    aria-label="Foto profil"
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    className="block h-[120px] w-[96px] overflow-hidden rounded-xl border border-brand-100 bg-brand-50 ring-1 ring-brand-100 disabled:cursor-wait sm:h-[124px] sm:w-[100px]"
                  >
                    {savedPhotoUrl ? (
                      <img src={savedPhotoUrl} alt="Foto profil mahasiswa" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-brand-100 to-brand-50 text-brand-500">
                        <div className="flex size-11 items-center justify-center rounded-full bg-white text-base font-bold text-brand-700 ring-1 ring-brand-100">{initials(user?.name)}</div>
                        <span className="mt-2 px-1 text-center text-[10px] font-medium leading-3">Foto belum tersedia</span>
                      </div>
                    )}
                    {photoUploading ? (
                      <span className="absolute inset-0 flex items-center justify-center bg-white/60 backdrop-blur-[1px]" role="status" aria-live="polite">
                        <span className="size-5 animate-spin rounded-full border-2 border-brand-200 border-t-brand-800" aria-hidden="true"></span>
                        <span className="sr-only">Mengunggah foto...</span>
                      </span>
                    ) : null}
                  </button>

                  {menuOpen && !photoUploading ? (
                    <div role="menu" aria-label="Menu foto profil" className="absolute left-1/2 top-full z-30 mt-3 w-36 -translate-x-1/2 rounded-xl border border-[#DDD0BE] bg-white p-1.5 shadow-card">
                      <button type="button" role="menuitem" onClick={handleUploadPick} className="flex w-full items-center rounded-lg px-3 py-2 text-left text-xs font-semibold text-brand-800 hover:bg-[#F7F2EA]">
                        Unggah Foto
                      </button>
                      {savedPhotoUrl ? (
                        <button type="button" role="menuitem" onClick={handlePhotoView} disabled={photoUploading} className="mt-1 flex w-full items-center rounded-lg px-3 py-2 text-left text-xs font-semibold text-brand-800 hover:bg-[#F7F2EA] disabled:cursor-not-allowed disabled:opacity-50">
                          Lihat Foto
                        </button>
                      ) : null}
                    </div>
                  ) : null}

                  <button
                    type="button"
                    onClick={handlePhotoPick}
                    disabled={photoUploading}
                    className="absolute -bottom-2 -right-2 inline-flex size-9 items-center justify-center rounded-full bg-brand-900 text-white shadow-card ring-4 ring-white hover:bg-brand-800 disabled:cursor-wait disabled:opacity-70"
                    aria-label="Menu foto profil"
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                  >
                    <CameraIcon className="size-4" />
                  </button>
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handlePhotoChange} />
                </div>
              </div>
            </div>

            <div className="min-w-0">
              <h2 className="min-w-0 max-w-full font-serif text-lg font-semibold tracking-tight text-brand-900 sm:text-xl">{user?.name || 'Belum tersedia'}</h2>
              <div className="mt-5 grid max-w-2xl grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6">
                <div className="space-y-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-500">NIM</p>
                    <p className="mt-1.5 text-sm font-medium text-brand-900 break-words">{user?.studentNumber || 'Belum tersedia'}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-500">Fakultas</p>
                    <p className="mt-1.5 text-sm font-medium text-brand-900">Belum tersedia</p>
                  </div>
                </div>
                <div className="space-y-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-500">Program Studi</p>
                    <p className="mt-1.5 text-sm font-medium text-brand-900 break-words">{user?.studyProgram || 'Belum tersedia'}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-500">Angkatan</p>
                    <p className="mt-1.5 text-sm font-medium text-brand-900">Belum tersedia</p>
                  </div>
                </div>
              </div>

              {photoMessage ? (
                <div key={`${photoMessageType}-${photoMessage}`} className={`mt-5 w-full min-w-0 overflow-hidden rounded-lg border px-3 py-2 text-xs leading-5 ${photoMessageType === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-[#DDD0BE] bg-[#F7F2EA] text-brand-700'}`} role={photoMessageType === 'error' ? 'alert' : 'status'} aria-live={photoMessageType === 'error' ? 'assertive' : 'polite'}>
                  <style>{`@keyframes thesora-photo-toast { from { transform: translateX(100%); } to { transform: translateX(-100%); } }`}</style>
                  <span className="inline-block w-full whitespace-nowrap font-medium" style={{ animation: 'thesora-photo-toast 5.5s linear forwards' }}>
                    {photoMessage}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* Row 3 */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h3 className="font-serif text-xl font-semibold text-brand-900">Ringkasan Akademik</h3>
        </div>
        <p className="text-sm text-brand-500">Status terkini tugas akhir Anda.</p>
      </div>

      {/* Row 4: 4 cards with real images */}
      <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          title="Pengajuan Judul"
          status={isLoading ? 'Memuat...' : latestStatus}
          description={hasSubmission ? `Diajukan ${formatDate(latest?.submitted_at)}` : ''}
          imageSrc={cardImageSrc('submission')}
          imageAlt="Dokumen dan aktivitas penyusunan proposal penelitian"
          to="/mahasiswa/ajukan-judul"
        />
        <SummaryCard
          title="Tugas Akhir"
          status={isLoading ? 'Memuat...' : (latest?.status === 'ditetapkan' ? 'Tersedia' : 'Belum tersedia')}
          description={latest?.status === 'ditetapkan' ? (latest?.title || 'Judul sudah ditetapkan.') : ''}
          imageSrc={cardImageSrc('thesis')}
          imageAlt="Buku dan referensi penelitian tugas akhir"
          to="/mahasiswa/tugas-akhir"
        />
        <SummaryCard
          title="Dosen Pembimbing"
          status="0 dari 2"
          description=""
          imageSrc={cardImageSrc('supervisor')}
          imageAlt="Kegiatan diskusi dan bimbingan akademik"
          to="/mahasiswa/pembimbing"
        />
        <SummaryCard
          title="Progres Bimbingan"
          status={isLoading ? 'Memuat...' : (hasSubmission ? 'Tercatat' : 'Belum dimulai')}
          description=""
          imageSrc={cardImageSrc('progress')}
          imageAlt="Catatan perencanaan dan pemantauan progres tugas akhir"
          to="/mahasiswa/progres"
        />
      </div>

      {/* Row 5 */}
      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
        <section className="min-w-0 rounded-2xl border border-brand-100 bg-white shadow-soft">
          <div className="flex items-center justify-between gap-3 border-b border-brand-100 px-5 py-4 sm:px-6">
            <h3 className="font-serif text-lg font-semibold text-brand-900">Informasi Pembimbing</h3>
            <span className="text-xs font-semibold text-brand-500">0/2 ditetapkan</span>
          </div>
          <div className="divide-y divide-brand-100">
            {[{ label: 'Pembimbing 1' }, { label: 'Pembimbing 2' }].map((p) => (
              <div key={p.label} className="flex items-center gap-4 px-5 py-4 sm:px-6">
                <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-400 ring-1 ring-brand-200">
                  <UsersIcon className="size-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-brand-900">{p.label}</p>
                  <p className="mt-1 text-sm text-brand-500">Belum ditetapkan</p>
                </div>
                <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">Menunggu</span>
              </div>
            ))}
          </div>
          <div className="border-t border-brand-100 px-5 py-3 sm:px-6">
            <p className="text-xs leading-5 text-brand-500">Foto dan identitas dosen akan ditampilkan setelah penetapan pembimbing berhasil sesuai data sistem.</p>
          </div>
        </section>

        <section className="min-w-0 rounded-2xl border border-brand-100 bg-white shadow-soft">
          <div className="flex items-center justify-between gap-3 border-b border-brand-100 px-5 py-4 sm:px-6">
            <h3 className="font-serif text-lg font-semibold text-brand-900">Aktivitas Terbaru</h3>
            <span className="text-brand-400"><ClockIcon className="size-5" /></span>
          </div>
          <div className="px-5 py-5 sm:px-6">
            {isLoading ? (
              <div className="rounded-xl border border-brand-100 bg-brand-50/40 px-4 py-10 text-center text-sm text-brand-600">Memuat aktivitas...</div>
            ) : activities.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-6 text-center">
                <div className="w-28"><EmptyIllustration /></div>
                <p className="mt-4 text-sm font-semibold text-brand-900">Belum ada aktivitas</p>
                <p className="mt-2 max-w-sm text-sm leading-6 text-brand-500">Riwayat pengajuan, persetujuan, dan penetapan pembimbing akan tampil di sini.</p>
              </div>
            ) : (
              <ul className="space-y-3">
                {activities.map((a) => (
                  <li key={a.id} className="flex gap-3 rounded-xl border border-brand-100 px-4 py-3">
                    <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 ring-1 ring-brand-100">
                      <DocIcon className="size-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-brand-900">{a.title}</p>
                          <p className="mt-1 truncate text-sm text-brand-600">{a.detail}</p>
                        </div>
                        <div className="flex items-center gap-2 sm:shrink-0">
                          <StatusBadge status={a.status} />
                          <span className="text-xs text-brand-500">{formatDateTime(a.time)}</span>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      {photoViewOpen && savedPhotoUrl ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1f120b]/75 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Lihat Foto" onClick={() => setPhotoViewOpen(false)}>
          <div className="relative max-h-[90vh] max-w-[90vw]" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => setPhotoViewOpen(false)} className="absolute -right-3 -top-3 inline-flex size-9 items-center justify-center rounded-full bg-white text-lg font-semibold text-brand-900 shadow-card hover:bg-[#F7F2EA]" aria-label="Tutup foto">
              ×
            </button>
            <img src={savedPhotoUrl} alt="Foto profil mahasiswa" className="max-h-[85vh] max-w-[90vw] rounded-xl object-contain shadow-card" />
          </div>
        </div>
      ) : null}
    </div>
  )
}


