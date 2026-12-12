import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { getMySubmissions } from '../../services/thesisSubmissionService.js'
import { getMySupervisorAssignment } from '../../services/lecturerService.js'
import { getAcademicCardImages } from '../../services/academicCardImageService.js'
import { fetchMyProfilePhotoBlob } from '../../services/profileService.js'
import { API_BASE_URL } from '../../services/api.js'
import { DocIcon, UsersIcon } from '../../components/common/icons.jsx'

const STATUS_LABELS = {
  menunggu_peninjauan: 'Menunggu pemeriksaan',
  diterima: 'Diterima',
  ditolak: 'Ditolak',
  ditetapkan: 'Pembimbing ditetapkan',
}
const STATUS_STYLES = {
  menunggu_peninjauan: 'bg-amber-50 text-amber-800 ring-amber-200',
  diterima: 'bg-blue-50 text-blue-700 ring-blue-200',
  ditolak: 'bg-red-50 text-red-700 ring-red-200',
  ditetapkan: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
}

// Aset lokal terverifikasi (frontend/public/images). Digunakan sebagai gambar utama/fallback
// agar kartu tidak bergantung pada metadata upload backend yang mungkin belum ada.
const CARD_IMAGE_FALLBACKS = {
  submission: '/images/submission-illustration.jpg', // close-up menulis/menyusun proposal penelitian
  thesis: '/images/thesis-research.jpg', // buku akademik & referensi penelitian
  supervisor: '/images/supervisor-guidance.jpg', // konsultasi/diskusi akademik
  progress: '/images/thesis-progress.jpg', // menyusun catatan/memantau perkembangan
}
function formatDateTime(value) {
  if (!value) return null
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return null
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d)
}
function formatDate(value) {
  if (!value) return null
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return null
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }).format(d)
}

function initials(name) {
  if (!name) return 'M'
  const parts = String(name).trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '')).toUpperCase() || 'M'
}

function StatusBadge({ status }) {
  const label = STATUS_LABELS[status] ?? status ?? '-'
  const style = STATUS_STYLES[status] ?? 'bg-brand-50 text-brand-700 ring-brand-200'
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${style}`}>{label}</span>
}

function activityMeta(status) {
  if (status === 'ditetapkan') {
    return { title: 'Pengajuan disetujui', icon: CheckCircleIcon, tone: 'bg-emerald-50 text-emerald-700 ring-emerald-100' }
  }
  if (status === 'ditolak') {
    return { title: 'Pengajuan ditolak', icon: AlertIcon, tone: 'bg-red-50 text-red-700 ring-red-100' }
  }
  return { title: 'Pengajuan judul dibuat', icon: DocIcon, tone: 'bg-brand-50 text-brand-700 ring-brand-100' }
}

export default function MahasiswaHomePage() {
  const { user, logout, refreshMe, profilePhotoVersion } = useAuth()
  const navigate = useNavigate()
  const [submissions, setSubmissions] = useState([])
  const [assignment, setAssignment] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [cardImages, setCardImages] = useState({})
  const [savedPhotoUrl, setSavedPhotoUrl] = useState(null)

  function cardImageSrc(cardKey) {
    const image = cardImages[cardKey]
    // Gunakan file yang disajikan backend hanya jika metadata aktif ada.
    // Fallback utama: aset lokal statis terverifikasi di frontend/public/images.
    if (image?.image_path) return `${API_BASE_URL}/api/academic-card-images/${cardKey}/file`
    return CARD_IMAGE_FALLBACKS[cardKey] || CARD_IMAGE_FALLBACKS.submission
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


  // Muat foto profil tersimpan dari backend (auth) sebagai object URL lokal.
  useEffect(() => {
    let active = true
    async function loadSavedPhoto() {
      if (!user?.profilePhotoUrl) {
        if (active) setSavedPhotoUrl(null)
        return
      }
      try {
        const blob = await fetchMyProfilePhotoBlob(`${profilePhotoVersion || 0}-${Date.now()}`)
        if (!active) return
        const nextObjectUrl = URL.createObjectURL(blob)
        // Set URL baru; URL lama di-revoke oleh cleanup effect pada perubahan savedPhotoUrl.
        setSavedPhotoUrl(nextObjectUrl)
      } catch (err) {
        console.warn('[profile-photo] Gagal memuat foto profil terbaru.', {
          status: err?.response?.status ?? null,
          hasProfilePhotoUrl: Boolean(user?.profilePhotoUrl),
        })
      }
    }
    loadSavedPhoto()
    return () => {
      active = false
    }
  }, [user?.profilePhotoUrl, profilePhotoVersion])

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

  const CROP_SIZE = 280
  const OUTPUT_SIZE = 512

  useEffect(() => {
    let active = true
    async function loadSubmissions() {
      setIsLoading(true)
      setErrorMessage('')
      try {
        const [data, assignmentData] = await Promise.all([
          getMySubmissions(),
          getMySupervisorAssignment().catch(() => null),
        ])
        if (!active) return
        setSubmissions(Array.isArray(data) ? data : [])
        setAssignment(assignmentData && typeof assignmentData === 'object' ? assignmentData : null)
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
  const latestSubmittedDate = formatDate(latest?.submitted_at)

  const supervisors = useMemo(() => {
    // Sumber: penetapan final (SupervisorAssignment) milik mahasiswa login.
    const s1 = assignment?.supervisor_1 || null
    const s2 = assignment?.supervisor_2 || null
    const normalize = (slot, fallbackLabel) => {
      const assigned = Boolean(assignment && slot && (slot.id || slot.full_name))
      const name = typeof slot?.full_name === 'string' ? slot.full_name.trim() : ''
      const nip = typeof slot?.nip === 'string' && slot.nip.trim() ? slot.nip.trim()
        : (typeof slot?.lecturer_number === 'string' && slot.lecturer_number.trim() ? slot.lecturer_number.trim() : '')
      return {
        label: fallbackLabel,
        name,
        nip,
        assigned,
      }
    }
    return [
      normalize(s1, 'DOSEN PEMBIMBING 1'),
      normalize(s2, 'DOSEN PEMBIMBING 2'),
    ]
  }, [assignment])
  const assignedSupervisorCount = supervisors.filter((s) => s.assigned).length
  const hasBothSupervisors = assignedSupervisorCount === 2

  const activities = useMemo(() => {
    const items = []
    for (const s of submissions) {
      if (s?.submitted_at) {
        items.push({
          id: `submitted-${s.id}`,
          title: 'Pengajuan judul dibuat',
          detail: s.title || 'Judul tugas akhir diajukan.',
          time: s.submitted_at,
          status: 'menunggu_peninjauan',
          icon: DocIcon,
          tone: 'bg-brand-50 text-brand-700 ring-brand-100',
          badgeStatus: null,
        })
      }

      const hasDecision = s?.status === 'ditetapkan' || s?.status === 'ditolak'
      if (hasDecision) {
        const meta = activityMeta(s.status)
        const supervisorNames = [s.supervisor_1_name, s.supervisor_2_name].filter((n) => typeof n === 'string' && n.trim())
        const detailParts = []
        if (s.title) detailParts.push(s.title)
        if (s.status === 'ditetapkan' && supervisorNames.length > 0) {
          detailParts.push(`Pembimbing: ${supervisorNames.join(', ')}`)
        }
        if (s.decision_note) detailParts.push(`Catatan: ${s.decision_note}`)
        items.push({
          id: `decision-${s.id}`,
          title: s.status === 'ditetapkan' ? 'Pengajuan disetujui dan pembimbing ditetapkan' : meta.title,
          detail: detailParts.join(' • ') || (s.status === 'ditetapkan' ? 'Pengajuan disetujui.' : 'Pengajuan ditolak.'),
          time: s.reviewed_at || s.submitted_at,
          status: s.status,
          icon: meta.icon,
          tone: meta.tone,
          badgeStatus: s.status,
        })
      }
    }

    return items
      .filter((item) => item.time)
      .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
      .slice(0, 6)
  }, [submissions])


  return (
    <div className="space-y-6 overflow-x-hidden">
      {errorMessage ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{errorMessage}</div> : null}

      {/* Row 2: Profil Mahasiswa (compact horizontal) */}
      <section className="rounded-2xl border border-brand-100 bg-white shadow-soft">
        <div className="border-b border-brand-100 px-4 py-2 sm:px-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Profil Mahasiswa</p>
        </div>
        <div className="px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-5 sm:gap-[68px]">
            <div className="relative shrink-0 self-start">
              <div className="block size-[104px] overflow-hidden rounded-xl border border-brand-100 bg-brand-50 ring-1 ring-brand-100 sm:size-[110px]">
                {savedPhotoUrl ? (
                  <img src={savedPhotoUrl} alt="Foto profil mahasiswa" className="h-full w-full object-cover object-center bg-brand-50" />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-brand-100 to-brand-50 text-brand-500">
                    <div className="flex size-9 items-center justify-center rounded-full bg-white text-sm font-bold text-brand-700 ring-1 ring-brand-100">{initials(user?.name)}</div>
                    <span className="mt-1 px-1 text-center text-[9px] font-medium leading-tight">Foto belum tersedia</span>
                  </div>
                )}
              </div>
            </div>

            <div className="min-w-0 self-start py-0.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] leading-4 text-brand-500">Mahasiswa</p>
              <div className="mt-2 grid max-w-3xl grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] leading-4 text-brand-500">Nama</p>
                  <p className="mt-0.5 text-sm leading-5 font-semibold text-brand-900 break-words">{user?.fullName || 'Belum tersedia'}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] leading-4 text-brand-500">NIM</p>
                  <p className="mt-0.5 text-sm leading-5 font-medium text-brand-900 break-words">{user?.studentNumber || 'Belum tersedia'}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] leading-4 text-brand-500">Fakultas</p>
                  <p className="mt-0.5 text-sm leading-5 font-medium text-brand-900 break-words">{user?.faculty || 'Belum tersedia'}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] leading-4 text-brand-500">Prodi</p>
                  <p className="mt-0.5 text-sm leading-5 font-medium text-brand-900 break-words">{user?.studyProgram || 'Belum tersedia'}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] leading-4 text-brand-500">Angkatan</p>
                  <p className="mt-0.5 text-sm leading-5 font-medium text-brand-900 break-words">{user?.cohortYear || 'Belum tersedia'}</p>
                </div>
              </div>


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
          description={hasSubmission ? `Diajukan ${latestSubmittedDate || '-'}` : ''}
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
          status={isLoading ? 'Memuat...' : `${assignedSupervisorCount} dari 2`}
          description={assignedSupervisorCount > 0 ? `${assignedSupervisorCount} pembimbing sudah ditetapkan.` : ''}
          imageSrc={cardImageSrc('supervisor')}
          imageAlt="Kegiatan diskusi dan bimbingan akademik"
          to="/mahasiswa/pembimbing"
        />
        <SummaryCard
          title="Progres Bimbingan"
          status={isLoading ? 'Memuat...' : (hasBothSupervisors ? 'Siap dimulai' : (hasSubmission ? 'Menunggu penetapan' : 'Belum dimulai'))}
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
            <span className="text-xs font-semibold text-brand-500">{assignedSupervisorCount}/2 ditetapkan</span>
          </div>
          <div className="divide-y divide-brand-100">
            {supervisors.map((p) => (
              <div key={p.label} className="flex items-center gap-4 px-5 py-4 sm:px-6">
                <div className={`flex size-12 shrink-0 items-center justify-center rounded-full ring-1 ${p.assigned ? 'bg-brand-900 text-white ring-brand-900' : 'bg-brand-100 text-brand-400 ring-brand-200'}`}>
                  {p.assigned ? <span className="text-sm font-bold">{initials(p.name)}</span> : <UsersIcon className="size-5" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-brand-900">{p.label}</p>
                  </div>
                  <p className={`mt-1 text-sm ${p.assigned ? 'font-medium text-brand-800' : 'text-brand-500'}`}>
                    {p.assigned ? (p.name || '-') : 'Belum ditetapkan'}
                  </p>
                  <p className="mt-1 text-xs text-brand-500">
                    {p.assigned ? `NIP: ${p.nip || '-'}` : 'Menunggu penetapan oleh Kaprodi.'}
                  </p>
                  {p.assigned ? (
                    <p className="mt-1 text-xs text-brand-500">Dosen pembimbing telah ditetapkan oleh Kaprodi.</p>
                  ) : null}
                </div>
                <span className={`inline-flex shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${p.assigned ? 'bg-emerald-50 text-emerald-700 ring-emerald-200' : 'bg-amber-50 text-amber-800 ring-amber-200'}`}>
                  {p.assigned ? 'Ditetapkan' : 'Menunggu'}
                </span>
              </div>
            ))}
          </div>
          <div className="border-t border-brand-100 px-5 py-3 sm:px-6">
            <p className="text-xs leading-5 text-brand-500">
              {assignedSupervisorCount > 0
                ? 'Identitas pembimbing ditampilkan berdasarkan data penetapan yang tersedia.'
                : 'Foto dan identitas dosen akan ditampilkan setelah penetapan pembimbing berhasil sesuai data sistem.'}
            </p>
          </div>
        </section>

        <section className="min-w-0 rounded-2xl border border-brand-100 bg-white shadow-soft">
          <div className="flex items-center justify-between gap-3 border-b border-brand-100 px-5 py-4 sm:px-6">
            <div>
              <h3 className="font-serif text-lg font-semibold text-brand-900">Aktivitas Terbaru</h3>
              <p className="mt-1 text-xs text-brand-500">Riwayat terbaru dari pengajuan tugas akhir Anda.</p>
            </div>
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
              <ol className="space-y-4">
                {activities.map((a, idx) => {
                  const Icon = a.icon || DocIcon
                  const isLast = idx === activities.length - 1
                  return (
                    <li key={a.id} className="relative flex gap-3">
                      {!isLast ? <span className="absolute left-[17px] top-10 bottom-[-16px] w-px bg-brand-100" aria-hidden="true" /> : null}
                      <div className={`relative z-10 flex size-9 shrink-0 items-center justify-center rounded-full ring-1 ${a.tone}`}>
                        <Icon className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1 pb-1">
                        <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-brand-900">{a.title}</p>
                            <p className="mt-1 text-sm leading-5 text-brand-600 break-words">{a.detail}</p>
                          </div>
                          {a.badgeStatus ? <div className="sm:ml-3 sm:shrink-0"><StatusBadge status={a.badgeStatus} /></div> : null}
                        </div>
                        <p className="mt-2 text-xs text-brand-500">{formatDateTime(a.time) || 'Waktu belum tersedia'}</p>
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </div>
        </section>
      </div>


    </div>
  )
}
function ClockIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v5l3 2" />
    </svg>
  )
}function CheckCircleIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8" />
      <path d="m9 12 2 2 4-5" />
    </svg>
  )
}
function AlertIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4" />
      <path d="M12 16h.01" />
    </svg>
  )
}
function SummaryCard({ title, status, description, imageSrc, imageAlt, fallbackSrc, to }) {
  const [src, setSrc] = useState(imageSrc)

  useEffect(() => {
    setSrc(imageSrc)
  }, [imageSrc])

  return (
    <Link to={to} className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-brand-100 bg-white shadow-soft transition hover:-translate-y-0.5 hover:shadow-card focus-visible:outline-none">
      <div className="relative aspect-[16/9] overflow-hidden bg-brand-100">
        <img
          src={src}
          alt={imageAlt}
          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.02]"
          loading="lazy"
          onError={() => {
            if (fallbackSrc && src !== fallbackSrc) setSrc(fallbackSrc)
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-brand-950/10 to-transparent"></div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-500">{title}</p>
        <p className="mt-2 text-base font-semibold text-brand-900">{status}</p>
        {description ? <p className="mt-1 text-xs leading-5 text-brand-500 break-words">{description}</p> : <div className="mt-1 h-5" aria-hidden="true" />}
      </div>
    </Link>
  )
}

function EmptyIllustration() {
  return (
    <svg viewBox="0 0 200 160" fill="none" xmlns="http://www.w3.org/2000/svg" className="h-auto w-full" aria-hidden="true">
      <rect x="26" y="24" width="148" height="108" rx="10" fill="#F3F7FB" stroke="#C6D9EA" />
      <rect x="42" y="40" width="52" height="6" rx="3" fill="#C6D9EA" />
      <rect x="42" y="54" width="84" height="5" rx="2.5" fill="#DCE8F2" />
      <rect x="42" y="64" width="76" height="5" rx="2.5" fill="#DCE8F2" />
      <rect x="42" y="74" width="68" height="5" rx="2.5" fill="#DCE8F2" />
      <circle cx="138" cy="92" r="26" fill="#FBF7EC" stroke="#E0C172" strokeWidth="1.5" />
      <path d="M130 92l6 6 12-14" stroke="#C48F2F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M60 108h36" stroke="#D4A244" strokeWidth="2" strokeLinecap="round" />
      <rect x="42" y="102" width="10" height="10" rx="2" fill="#F5ECD2" stroke="#E0C172" />
    </svg>
  )
}

