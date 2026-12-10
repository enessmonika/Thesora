import { useEffect, useRef, useState } from 'react'
import PasswordInput from '../../components/common/PasswordInput.jsx'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { changePassword } from '../../services/authService.js'
import { fetchMyProfilePhotoBlob, uploadMyProfilePhoto } from '../../services/profileService.js'

function valueOrFallback(value) {
  if (value === null || value === undefined) return 'Belum tersedia'
  const text = String(value).trim()
  return text ? text : 'Belum tersedia'
}

function formatDate(value) {
  if (!value) return null
  const raw = String(value).trim()
  if (!raw) return null
  // Terima ISO date (YYYY-MM-DD) dari backend; tampilkan format Indonesia.
  const d = new Date(raw.length <= 10 ? `${raw}T00:00:00` : raw)
  if (Number.isNaN(d.getTime())) return raw
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
}

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('')
}

function Field({ label, value }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] leading-4 text-brand-500">{label}</p>
      <p className="mt-1 text-sm leading-6 font-medium text-brand-900 break-words">{valueOrFallback(value)}</p>
    </div>
  )
}

const EMPTY_PASSWORD_FORM = { currentPassword: '', newPassword: '', confirmPassword: '' }

export default function ProfilMahasiswaPage() {
  const { user, refreshMe, bumpProfilePhotoVersion } = useAuth()
  const [photoUrl, setPhotoUrl] = useState(null)
  const [photoLoading, setPhotoLoading] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [photoVersion, setPhotoVersion] = useState(0)

  const [passwordForm, setPasswordForm] = useState(EMPTY_PASSWORD_FORM)
  const [passwordError, setPasswordError] = useState('')
  const [passwordNotice, setPasswordNotice] = useState('')
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [passwordExpanded, setPasswordExpanded] = useState(false)

  const [menuOpen, setMenuOpen] = useState(false)
  const [photoUploading, setPhotoUploading] = useState(false)
  const [photoMessage, setPhotoMessage] = useState('')
  const [photoMessageType, setPhotoMessageType] = useState('success')
  const [photoViewOpen, setPhotoViewOpen] = useState(false)
  const [cropOpen, setCropOpen] = useState(false)
  const [cropSrc, setCropSrc] = useState(null)
  const [cropFileName, setCropFileName] = useState('profile-photo.jpg')
  const [cropMime, setCropMime] = useState('image/jpeg')
  const [cropZoom, setCropZoom] = useState(1)
  const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 })
  const [cropBase, setCropBase] = useState({ scale: 1, w: 0, h: 0 })
  const cropDragRef = useRef(null)
  const cropImgRef = useRef(null)
  const photoUploadingRef = useRef(false)
  const photoMessageTimeoutRef = useRef(null)
  const fileRef = useRef(null)

  const CROP_SIZE = 280
  const OUTPUT_SIZE = 512

  useEffect(() => {
    // Muat identitas terbaru dari sumber yang sama dengan dashboard (/api/auth/me).
    refreshMe().catch(() => {
      // Jika gagal, tampilkan data sesi yang sudah ada tanpa mengubah auth.
    })
  }, [refreshMe])

  useEffect(() => {
    let active = true
    const objectUrls = []

    async function loadPhoto() {
      if (!user?.profilePhotoUrl) {
        setPhotoUrl(null)
        setPhotoError('')
        return
      }
      setPhotoLoading(true)
      setPhotoError('')
      try {
        const blob = await fetchMyProfilePhotoBlob(`${photoVersion}-${Date.now()}`)
        if (!active) return
        const nextUrl = URL.createObjectURL(blob)
        objectUrls.push(nextUrl)
        setPhotoUrl(nextUrl)
      } catch (err) {
        if (!active) return
        console.warn('[profile-photo] Gagal memuat foto profil pada halaman profil.', {
          status: err?.response?.status ?? null,
        })
        setPhotoUrl(null)
        setPhotoError('Foto profil tidak dapat dimuat saat ini.')
      } finally {
        if (active) setPhotoLoading(false)
      }
    }

    loadPhoto()
    return () => {
      active = false
      for (const url of objectUrls) URL.revokeObjectURL(url)
    }
  }, [user?.profilePhotoUrl, photoVersion])

  useEffect(() => () => {
    if (photoMessageTimeoutRef.current) clearTimeout(photoMessageTimeoutRef.current)
  }, [])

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

  async function handlePasswordChange(event) {
    event.preventDefault()
    if (passwordSaving) return
    setPasswordError('')
    setPasswordNotice('')

    const currentPassword = passwordForm.currentPassword
    const newPassword = passwordForm.newPassword
    const confirmPassword = passwordForm.confirmPassword

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError('Semua field password wajib diisi.')
      return
    }
    if (newPassword.length < 8) {
      setPasswordError('Password baru minimal 8 karakter.')
      return
    }
    if (newPassword === currentPassword) {
      setPasswordError('Password baru harus berbeda dari password saat ini.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Konfirmasi password baru tidak sama dengan password baru.')
      return
    }

    setPasswordSaving(true)
    try {
      await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      })
      setPasswordForm({ ...EMPTY_PASSWORD_FORM })
      setPasswordError('')
      setPasswordNotice('Password berhasil diperbarui.')
      setPasswordExpanded(false)
      try { await refreshMe() } catch { /* Password sudah berhasil; sesi login tetap aktif. */ }
    } catch (error) {
      const detail = error?.response?.data?.detail
      if (typeof detail === 'string' && detail.trim()) setPasswordError(detail)
      else if (!error?.response) setPasswordError('Server tidak dapat dihubungi. Periksa koneksi backend.')
      else if (error?.response?.status === 401) setPasswordError('Sesi tidak valid. Silakan login kembali.')
      else setPasswordError('Gagal memperbarui password. Periksa password saat ini dan coba lagi.')
    } finally {
      setPasswordSaving(false)
    }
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
    if (!photoUrl) return
    setMenuOpen(false)
    setPhotoViewOpen(true)
  }

  function closeCrop() {
    if (cropSrc) URL.revokeObjectURL(cropSrc)
    setCropOpen(false)
    setCropSrc(null)
    setCropZoom(1)
    setCropOffset({ x: 0, y: 0 })
    setCropBase({ scale: 1, w: 0, h: 0 })
    cropDragRef.current = null
  }

  function clampOffset(next, zoom = cropZoom, base = cropBase) {
    const scale = (base.scale || 1) * zoom
    const drawW = (base.w || 0) * scale
    const drawH = (base.h || 0) * scale
    const maxX = Math.max(0, (drawW - CROP_SIZE) / 2)
    const maxY = Math.max(0, (drawH - CROP_SIZE) / 2)
    return {
      x: Math.min(maxX, Math.max(-maxX, next.x)),
      y: Math.min(maxY, Math.max(-maxY, next.y)),
    }
  }

  function handleCropImageLoad(e) {
    const img = e.currentTarget
    cropImgRef.current = img
    const w = img.naturalWidth || 1
    const h = img.naturalHeight || 1
    const scale = Math.max(CROP_SIZE / w, CROP_SIZE / h)
    setCropBase({ scale, w, h })
    setCropZoom(1)
    setCropOffset({ x: 0, y: 0 })
  }

  function handleCropPointerDown(e) {
    if (!cropSrc) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    cropDragRef.current = { x: e.clientX, y: e.clientY, ox: cropOffset.x, oy: cropOffset.y }
  }
  function handleCropPointerMove(e) {
    const drag = cropDragRef.current
    if (!drag) return
    const next = { x: drag.ox + (e.clientX - drag.x), y: drag.oy + (e.clientY - drag.y) }
    setCropOffset(clampOffset(next))
  }
  function handleCropPointerUp(e) {
    cropDragRef.current = null
    e.currentTarget.releasePointerCapture?.(e.pointerId)
  }
  function handleCropZoomChange(value) {
    const nextZoom = Number(value)
    setCropZoom(nextZoom)
    setCropOffset((prev) => clampOffset(prev, nextZoom, cropBase))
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

    clearPhotoMessage()
    setMenuOpen(false)
    if (cropSrc) URL.revokeObjectURL(cropSrc)
    setCropFileName(file.name || 'profile-photo')
    setCropMime(file.type || 'image/jpeg')
    setCropSrc(URL.createObjectURL(file))
    setCropZoom(1)
    setCropOffset({ x: 0, y: 0 })
    setCropOpen(true)
  }

  function buildCroppedBlob() {
    return new Promise((resolve, reject) => {
      const img = cropImgRef.current
      if (!img || !cropBase.w || !cropBase.h) {
        reject(new Error('Gambar belum siap.'))
        return
      }
      const scale = cropBase.scale * cropZoom
      const drawW = cropBase.w * scale
      const drawH = cropBase.h * scale
      const drawX = (CROP_SIZE - drawW) / 2 + cropOffset.x
      const drawY = (CROP_SIZE - drawH) / 2 + cropOffset.y

      const canvas = document.createElement('canvas')
      canvas.width = OUTPUT_SIZE
      canvas.height = OUTPUT_SIZE
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('Gagal memproses gambar.'))
        return
      }
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE)
      const ratio = OUTPUT_SIZE / CROP_SIZE
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, drawX * ratio, drawY * ratio, drawW * ratio, drawH * ratio)

      const mime = ['image/jpeg', 'image/png', 'image/webp'].includes(cropMime) ? cropMime : 'image/jpeg'
      const quality = mime === 'image/png' ? undefined : 0.92
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('Gagal menyiapkan foto.'))
          return
        }
        resolve(blob)
      }, mime, quality)
    })
  }

  async function handleCropSave() {
    if (photoUploadingRef.current) return
    photoUploadingRef.current = true
    setPhotoUploading(true)
    clearPhotoMessage()
    try {
      const blob = await buildCroppedBlob()
      const ext = cropMime === 'image/png' ? 'png' : cropMime === 'image/webp' ? 'webp' : 'jpg'
      const safeName = (cropFileName || 'profile-photo').replace(/\.[^.]+$/, '') + '.' + ext
      const file = new File([blob], safeName, { type: blob.type || cropMime || 'image/jpeg' })
      await uploadMyProfilePhoto(file)
      try { await refreshMe() } catch { /* upload sudah tersimpan */ }
      setPhotoVersion((v) => v + 1)
      bumpProfilePhotoVersion()
      showPhotoMessage('Foto profil berhasil diperbarui.', 'success')
      closeCrop()
    } catch (err) {
      const detail = err?.response?.data?.detail
      let msg = 'Gagal menyimpan foto profil. Foto lama tetap tersimpan. Silakan coba lagi.'
      if (typeof detail === 'string' && detail.trim()) msg = detail
      else if (!err?.response) msg = 'Server tidak dapat dihubungi. Foto lama tetap tersimpan. Silakan coba lagi.'
      showPhotoMessage(msg, 'error')
    } finally {
      photoUploadingRef.current = false
      setPhotoUploading(false)
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-brand-100 bg-white shadow-soft overflow-hidden">
        <div className="border-b border-brand-100 px-5 py-4 sm:px-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Profil Mahasiswa</p>
          <h2 className="mt-1 font-serif text-2xl font-semibold tracking-tight text-brand-900">Identitas Mahasiswa</h2>
          <p className="mt-1 text-sm text-brand-600">Data ini diambil dari akun Anda yang sedang login.</p>
        </div>

        <div className="px-5 py-5 sm:px-6 sm:py-6">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-[auto_minmax(0,1fr)] md:items-start">
            <div className="flex flex-col items-start">
              <div className="relative shrink-0 self-start">
                <button
                  type="button"
                  onClick={handlePhotoPick}
                  disabled={photoUploading}
                  aria-label="Foto profil"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  className="block size-[120px] overflow-hidden rounded-2xl border border-brand-100 bg-brand-50 ring-1 ring-brand-100 disabled:cursor-wait sm:size-[132px]"
                >
                  {photoUrl ? (
                    <img src={photoUrl} alt="Foto profil mahasiswa" className="h-full w-full object-cover object-center bg-brand-50" />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-brand-100 to-brand-50 text-brand-500">
                      <div className="flex size-12 items-center justify-center rounded-full bg-white text-base font-bold text-brand-700 ring-1 ring-brand-100">
                        {initials(user?.fullName || user?.name)}
                      </div>
                      <span className="mt-2 px-2 text-center text-[11px] font-medium leading-tight">
                        {photoLoading ? 'Memuat foto...' : 'Foto belum tersedia'}
                      </span>
                    </div>
                  )}
                  {photoUploading ? (
                    <span className="absolute inset-0 flex items-center justify-center bg-white/60 backdrop-blur-[1px]" role="status" aria-live="polite">
                      <span className="size-6 animate-spin rounded-full border-2 border-brand-200 border-t-brand-800" aria-hidden="true"></span>
                      <span className="sr-only">Mengunggah foto...</span>
                    </span>
                  ) : null}
                </button>

                {menuOpen && !photoUploading ? (
                  <div role="menu" aria-label="Menu foto profil" className="absolute left-0 top-full z-30 mt-2 w-36 rounded-xl border border-[#DDD0BE] bg-white p-1.5 shadow-card">
                    <button type="button" role="menuitem" onClick={handleUploadPick} className="flex w-full items-center rounded-lg px-3 py-2 text-left text-xs font-semibold text-brand-800 hover:bg-[#F7F2EA]">
                      Unggah Foto
                    </button>
                    {photoUrl ? (
                      <button type="button" role="menuitem" onClick={handlePhotoView} className="mt-1 flex w-full items-center rounded-lg px-3 py-2 text-left text-xs font-semibold text-brand-800 hover:bg-[#F7F2EA]">
                        Lihat Foto
                      </button>
                    ) : null}
                  </div>
                ) : null}

                <button
                  type="button"
                  onClick={handlePhotoPick}
                  disabled={photoUploading}
                  className="absolute -bottom-2 -right-2 inline-flex size-8 items-center justify-center rounded-full bg-brand-900 text-white shadow-card ring-[3px] ring-white hover:bg-brand-800 disabled:cursor-wait disabled:opacity-70"
                  aria-label="Menu foto profil"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                >
                  <CameraIcon className="size-4" />
                </button>
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handlePhotoChange} />
              </div>
              {photoError ? <p className="mt-2 max-w-[180px] text-xs text-brand-500">{photoError}</p> : null}
              {photoMessage ? (
                <div className={`mt-2 w-full max-w-[220px] rounded-lg border px-3 py-1.5 text-xs leading-5 ${photoMessageType === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-[#DDD0BE] bg-[#F7F2EA] text-brand-700'}`} role={photoMessageType === 'error' ? 'alert' : 'status'} aria-live={photoMessageType === 'error' ? 'assertive' : 'polite'}>
                  {photoMessage}
                </div>
              ) : null}
            </div>

            <div className="min-w-0">
              <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
                <Field label="Nama Lengkap" value={user?.fullName || user?.name} />
                <Field label="NIM" value={user?.studentNumber} />
                <Field label="Fakultas" value={user?.faculty} />
                <Field label="Program Studi" value={user?.studyProgram} />
                <Field label="Angkatan" value={user?.cohortYear} />
                <Field label="Tanggal Lahir" value={formatDate(user?.dateOfBirth)} />
                <Field label="Peran" value={user?.role === 'mahasiswa' ? 'Mahasiswa' : (user?.role || null)} />
              </div>

            </div>
          </div>
        </div>
      </section>

      {/* Keamanan Akun mahasiswa: Ganti Password collapsible pada Profil. */}
      <section className="overflow-hidden rounded-2xl border border-brand-100 bg-white shadow-soft">
        <div className="p-5 sm:p-6">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Keamanan Akun</p>

          <button
            type="button"
            onClick={() => {
              if (!passwordExpanded) setPasswordNotice('')
              setPasswordExpanded((open) => !open)
              setPasswordError('')
            }}
            aria-expanded={passwordExpanded}
            aria-controls="profile-password-panel"
            className="flex w-full items-center gap-4 rounded-xl border border-brand-100 bg-[#FCFAF6] px-4 py-4 text-left transition hover:border-brand-200 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-100"
          >
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-900/5 text-brand-800 ring-1 ring-brand-100" aria-hidden="true">
              <PasswordLockIcon className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-serif text-lg font-semibold tracking-tight text-brand-900">Ganti Password</span>
              <span className="mt-1 block text-sm leading-6 text-brand-500">Perbarui kata sandi akun mahasiswa Anda.</span>
            </span>
            <ChevronDownIcon className={`size-5 shrink-0 text-brand-500 transition-transform ${passwordExpanded ? 'rotate-180' : ''}`} />
          </button>

          {passwordNotice ? <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-700" role="status">{passwordNotice}</div> : null}

          {passwordExpanded ? (
            <div id="profile-password-panel" className="mt-4 space-y-4 border-t border-brand-100 pt-4">
              {user?.mustChangePassword ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-800" role="status">
                  Kata sandi awal dibuat otomatis berdasarkan tanggal lahir mahasiswa. Anjuran: ganti kata sandi awal dengan kata sandi pribadi minimal 8 karakter.
                </div>
              ) : (
                <p className="rounded-xl border border-brand-100 bg-[#FCFAF6] px-4 py-3 text-xs leading-5 text-brand-500">
                  Anjuran: kata sandi awal berdasarkan tanggal lahir tetap mudah diketahui; ganti dengan kata sandi pribadi minimal 8 karakter.
                </p>
              )}

              {passwordError ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert">{passwordError}</div> : null}

              <form className="min-w-0 space-y-4" onSubmit={handlePasswordChange} noValidate>
                <div>
                  <label htmlFor="profile-current-password" className="mb-2 block text-sm font-medium text-brand-800">Password Saat Ini</label>
                  <PasswordInput
                    id="profile-current-password"
                    name="currentPassword"
                    autoComplete="current-password"
                    value={passwordForm.currentPassword}
                    onChange={(e) => setPasswordForm((p) => ({ ...p, currentPassword: e.target.value }))}
                    disabled={passwordSaving}
                    required
                  />
                </div>

                <div>
                  <label htmlFor="profile-new-password" className="mb-2 block text-sm font-medium text-brand-800">Password Baru</label>
                  <PasswordInput
                    id="profile-new-password"
                    name="newPassword"
                    autoComplete="new-password"
                    value={passwordForm.newPassword}
                    onChange={(e) => setPasswordForm((p) => ({ ...p, newPassword: e.target.value }))}
                    disabled={passwordSaving}
                    required
                  />
                </div>

                <div>
                  <label htmlFor="profile-confirm-password" className="mb-2 block text-sm font-medium text-brand-800">Konfirmasi Password Baru</label>
                  <PasswordInput
                    id="profile-confirm-password"
                    name="confirmPassword"
                    autoComplete="new-password"
                    value={passwordForm.confirmPassword}
                    onChange={(e) => setPasswordForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                    disabled={passwordSaving}
                    required
                  />
                </div>

                <p className="text-xs leading-5 text-brand-500">Minimal 8 karakter; password baru harus berbeda dari password saat ini.</p>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => { setPasswordExpanded(false); setPasswordError('') }}
                    disabled={passwordSaving}
                    className="inline-flex items-center rounded-lg border border-brand-200 px-4 py-2.5 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-60"
                  >
                    Batal
                  </button>
                  <button type="submit" disabled={passwordSaving} className="inline-flex items-center rounded-lg bg-brand-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60">
                    {passwordSaving ? 'Menyimpan...' : 'Simpan Password'}
                  </button>
                </div>
              </form>
            </div>
          ) : null}
        </div>
      </section>

      


      {photoViewOpen && photoUrl ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1f120b]/75 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Lihat Foto" onClick={() => setPhotoViewOpen(false)}>
          <div className="relative max-h-[90vh] max-w-[90vw]" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => setPhotoViewOpen(false)} className="absolute -right-3 -top-3 inline-flex size-9 items-center justify-center rounded-full bg-white text-lg font-semibold text-brand-900 shadow-card hover:bg-[#F7F2EA]" aria-label="Tutup foto">
              x
            </button>
            <img src={photoUrl} alt="Foto profil mahasiswa" className="max-h-[85vh] max-w-[90vw] rounded-xl object-contain shadow-card" />
          </div>
        </div>
      ) : null}

      {cropOpen && cropSrc ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1f120b]/75 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Sesuaikan foto profil" onClick={() => { if (!photoUploading) closeCrop() }}>
          <div className="w-full max-w-md rounded-2xl border border-brand-100 bg-white p-5 shadow-card" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-serif text-lg font-semibold text-brand-900">Sesuaikan Foto Profil</h3>
                <p className="mt-1 text-xs leading-5 text-brand-500">Posisikan foto pada area persegi (1:1). Geser untuk mengatur posisi, gunakan zoom bila perlu.</p>
              </div>
              <button type="button" onClick={closeCrop} disabled={photoUploading} className="inline-flex size-8 items-center justify-center rounded-lg text-brand-500 hover:bg-[#F7F2EA] disabled:opacity-50" aria-label="Tutup">x</button>
            </div>

            <div className="mt-4 flex justify-center">
              <div
                className="relative overflow-hidden rounded-2xl border border-brand-100 bg-[#F7F2EA] touch-none select-none"
                style={{ width: CROP_SIZE, height: CROP_SIZE, cursor: photoUploading ? 'wait' : 'grab' }}
                onPointerDown={handleCropPointerDown}
                onPointerMove={handleCropPointerMove}
                onPointerUp={handleCropPointerUp}
                onPointerLeave={handleCropPointerUp}
              >
                <img
                  ref={cropImgRef}
                  src={cropSrc}
                  alt="Pratinjau foto profil"
                  onLoad={handleCropImageLoad}
                  draggable="false"
                  className="absolute left-1/2 top-1/2 max-w-none select-none"
                  style={{
                    width: cropBase.w ? cropBase.w * cropBase.scale * cropZoom : 'auto',
                    height: cropBase.h ? cropBase.h * cropBase.scale * cropZoom : 'auto',
                    transform: `translate(calc(-50% + ${cropOffset.x}px), calc(-50% + ${cropOffset.y}px))`,
                  }}
                />
                <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-brand-900/10"></div>
              </div>
            </div>

            <div className="mt-4">
              <label className="flex items-center justify-between gap-3 text-xs font-medium text-brand-700">
                <span>Zoom</span>
                <span className="text-brand-500">{Math.round(cropZoom * 100)}%</span>
              </label>
              <input
                type="range"
                min="1"
                max="3"
                step="0.01"
                value={cropZoom}
                onChange={(e) => handleCropZoomChange(e.target.value)}
                disabled={photoUploading}
                className="mt-2 w-full accent-[#6f4a2d]"
              />
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button type="button" onClick={closeCrop} disabled={photoUploading} className="rounded-lg border border-brand-200 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50">Batal</button>
              <button type="button" onClick={handleCropSave} disabled={photoUploading} className="rounded-lg bg-brand-900 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60">
                {photoUploading ? 'Menyimpan...' : 'Simpan Foto'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function PasswordLockIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      <path d="M12 14v3" />
    </svg>
  )
}

function ChevronDownIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

function CameraIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  )
}
