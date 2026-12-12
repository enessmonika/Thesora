import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import PasswordInput from '../../components/common/PasswordInput.jsx'
import { useAuth } from '../../contexts/AuthContext.jsx'
import {
  fetchKaprodiProfilePhotoBlob,
  getKaprodiProfile,
  updateKaprodiProfile,
  uploadKaprodiProfilePhoto,
} from '../../services/kaprodiService.js'

function valueOrFallback(value) {
  if (value === null || value === undefined) return 'Belum tersedia'
  const text = String(value).trim()
  return text ? text : 'Belum tersedia'
}

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('')
}

function ReadonlyField({ label, value }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] leading-4 text-brand-500">{label}</p>
      <p className="mt-1 text-sm leading-6 font-medium text-brand-900 break-words">{valueOrFallback(value)}</p>
    </div>
  )
}

export default function ProfilKaprodiPage() {
  const { refreshMe, bumpProfilePhotoVersion } = useAuth()

  const [profile, setProfile] = useState(null)
  const [profileLoading, setProfileLoading] = useState(true)
  const [profileError, setProfileError] = useState('')

  const [nameDraft, setNameDraft] = useState('')
  const [nipDraft, setNipDraft] = useState('')
  const [emailDraft, setEmailDraft] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
  const [profileMessage, setProfileMessage] = useState('')
  const [profileMessageType, setProfileMessageType] = useState('success')
  const [settingsOpen, setSettingsOpen] = useState(false)

  const [photoUrl, setPhotoUrl] = useState(null)
  const [photoLoading, setPhotoLoading] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [photoVersion, setPhotoVersion] = useState(0)

  const [menuOpen, setMenuOpen] = useState(false)
  const [showUploadAction, setShowUploadAction] = useState(false)
  const [photoUploading, setPhotoUploading] = useState(false)
  const [photoMessage, setPhotoMessage] = useState('')
  const [photoMessageType, setPhotoMessageType] = useState('success')
  const [photoViewOpen, setPhotoViewOpen] = useState(false)
  const [cropOpen, setCropOpen] = useState(false)

  const [currentPasswordDraft, setCurrentPasswordDraft] = useState('')
  const [newPasswordDraft, setNewPasswordDraft] = useState('')
  const [confirmPasswordDraft, setConfirmPasswordDraft] = useState('')
  const [cropSrc, setCropSrc] = useState(null)
  const [cropFileName, setCropFileName] = useState('profile-photo.jpg')
  const [cropMime, setCropMime] = useState('image/jpeg')
  const [cropZoom, setCropZoom] = useState(1)
  const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 })
  const [cropBase, setCropBase] = useState({ scale: 1, w: 0, h: 0 })

  const cropDragRef = useRef(null)
  const cropImgRef = useRef(null)
  const cropBoxRef = useRef(null)
  const photoUploadingRef = useRef(false)
  const photoMessageTimeoutRef = useRef(null)
  const nameMessageTimeoutRef = useRef(null)
  const fileRef = useRef(null)
  const cameraBtnRef = useRef(null)
  const uploadPopoverRef = useRef(null)
  const [popoverPos, setPopoverPos] = useState({ top: 0, left: 0 })

  const CROP_SIZE = 280
  const OUTPUT_SIZE = 512
  const getCropBoxSize = () => cropBoxRef.current?.clientWidth || CROP_SIZE

  useEffect(() => {
    let active = true

    async function loadProfile() {
      setProfileLoading(true)
      setProfileError('')
      try {
        const data = await getKaprodiProfile()
        if (!active) return
        setProfile(data)
        setNameDraft(data?.name ?? '')
        setNipDraft(data?.nip ?? '')
        setEmailDraft(data?.email ?? '')
      } catch (err) {
        if (!active) return
        const status = err?.response?.status
        if (status === 403) {
          setProfileError('Akses ditolak. Halaman ini hanya untuk akun Kaprodi.')
          return
        }
        setProfileError(
          err?.response
            ? 'Gagal memuat profil Kaprodi. Silakan coba lagi.'
            : 'Server tidak dapat dihubungi. Periksa koneksi backend.',
        )
      } finally {
        if (active) setProfileLoading(false)
      }
    }

    loadProfile()
    return () => { active = false }
  }, [])

  useEffect(() => () => {
    if (photoMessageTimeoutRef.current) clearTimeout(photoMessageTimeoutRef.current)
    if (nameMessageTimeoutRef.current) clearTimeout(nameMessageTimeoutRef.current)
  }, [])

  function showPhotoMessage(message, type = 'success') {
    if (photoMessageTimeoutRef.current) clearTimeout(photoMessageTimeoutRef.current)
    setPhotoMessage(message)
    setPhotoMessageType(type)
    photoMessageTimeoutRef.current = setTimeout(() => {
      setPhotoMessage('')
      photoMessageTimeoutRef.current = null
    }, 5500)
  }

  function showProfileMessage(message, type = 'success') {
    if (nameMessageTimeoutRef.current) clearTimeout(nameMessageTimeoutRef.current)
    setProfileMessage(message)
    setProfileMessageType(type)
    nameMessageTimeoutRef.current = setTimeout(() => {
      setProfileMessage('')
      nameMessageTimeoutRef.current = null
    }, 5500)
  }

  // Muat foto profil Kaprodi dari endpoint akun Kaprodi sendiri (bukan foto mahasiswa).
  useEffect(() => {
    let active = true
    const objectUrls = []

    async function loadPhoto() {
      if (!profile?.profile_photo_url) {
        setPhotoUrl(null)
        setPhotoError('')
        return
      }
      setPhotoLoading(true)
      setPhotoError('')
      try {
        const blob = await fetchKaprodiProfilePhotoBlob(`${photoVersion}-${Date.now()}`)
        if (!active) return
        const nextUrl = URL.createObjectURL(blob)
        objectUrls.push(nextUrl)
        setPhotoUrl(nextUrl)
      } catch (err) {
        if (!active) return
        console.warn('[kaprodi-profile-photo] Gagal memuat foto profil.', {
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
  }, [profile?.profile_photo_url, photoVersion])

  const trimmedName = nameDraft.trim()
  const trimmedNip = nipDraft.trim()
  const trimmedEmail = emailDraft.trim()
  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)
  const profileChanged =
    trimmedName !== (profile?.name ?? '').trim() ||
    trimmedNip !== (profile?.nip ?? '').trim() ||
    trimmedEmail.toLowerCase() !== (profile?.email ?? '').trim().toLowerCase()
  const canSaveProfile =
    !savingProfile &&
    trimmedName.length > 0 &&
    trimmedNip.length > 0 &&
    isEmailValid &&
    profileChanged

  function extractErrorMessage(err, fallback) {
    const detail = err?.response?.data?.detail
    if (typeof detail === 'string' && detail.trim()) return detail
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0]
      const field = Array.isArray(first?.loc) ? first.loc[first.loc.length - 1] : null
      if (typeof first?.msg === 'string' && first.msg.trim()) {
        return field ? `${field}: ${first.msg}` : first.msg
      }
    }
    if (!err?.response) return 'Server tidak dapat dihubungi. Silakan coba lagi.'
    return fallback
  }

  function resetPasswordDrafts() {
    setCurrentPasswordDraft('')
    setNewPasswordDraft('')
    setConfirmPasswordDraft('')
  }

  function openProfileSettings() {
    clearMessagesOnProfileOpen()
    setNameDraft(profile?.name ?? '')
    setNipDraft(profile?.nip ?? '')
    setEmailDraft(profile?.email ?? '')
    resetPasswordDrafts()
    setSettingsOpen(true)
  }

  function clearMessagesOnProfileOpen() {
    setProfileMessage('')
    setProfileMessageType('success')
  }

  async function handleSaveProfile(e) {
    e?.preventDefault?.()
    if (savingProfile) return
    if (!trimmedName) { showProfileMessage('Nama tampilan tidak boleh kosong.', 'error'); return }
    if (!trimmedNip) { showProfileMessage('NIP wajib diisi.', 'error'); return }
    if (!isEmailValid) { showProfileMessage('Format email tidak valid.', 'error'); return }

    const changingPassword = newPasswordDraft !== ''
    if (changingPassword) {
      if (!currentPasswordDraft) { showProfileMessage('Password saat ini wajib diisi.', 'error'); return }
      if (newPasswordDraft.length < 8) { showProfileMessage('Password baru minimal 8 karakter.', 'error'); return }
      if (newPasswordDraft !== confirmPasswordDraft) { showProfileMessage('Konfirmasi password tidak sama.', 'error'); return }
    }

    setSavingProfile(true)
    setProfileMessage('')
    try {
      const payload = {
        name: trimmedName,
        nip: trimmedNip,
        email: trimmedEmail.toLowerCase(),
        current_password: changingPassword ? currentPasswordDraft : '',
        new_password: changingPassword ? newPasswordDraft : '',
        confirm_password: changingPassword ? confirmPasswordDraft : '',
      }
      const updated = await updateKaprodiProfile(payload)
      setProfile((prev) => ({ ...prev, ...updated }))
      setNameDraft(updated?.name ?? trimmedName)
      setNipDraft(updated?.nip ?? trimmedNip)
      setEmailDraft(updated?.email ?? trimmedEmail.toLowerCase())
      resetPasswordDrafts()
      try { await refreshMe() } catch { /* data profil sudah tersimpan di server */ }
      setSettingsOpen(false)
      showProfileMessage('Perubahan profil berhasil disimpan.', 'success')
    } catch (err) {
      showProfileMessage(extractErrorMessage(err, 'Gagal menyimpan profil. Silakan coba lagi.'), 'error')
    } finally {
      setSavingProfile(false)
    }
  }
  function handleCancelProfile() {
    setNameDraft(profile?.name ?? '')
    setNipDraft(profile?.nip ?? '')
    setEmailDraft(profile?.email ?? '')
    resetPasswordDrafts()
    setProfileMessage('')
    setSettingsOpen(false)
  }

  function updatePopoverPos() {
    const btn = cameraBtnRef.current
    if (!btn) return
    const r = btn.getBoundingClientRect()
    setPopoverPos({ top: r.bottom + 10, left: Math.max(8, r.left - 8) })
  }

  function handlePhotoPick() {
    if (photoUploadingRef.current) return
    setMenuOpen((v) => !v)
  }
  function handleCameraToggle() {
    if (photoUploadingRef.current) return
    setMenuOpen(false)
    setShowUploadAction((v) => {
      const next = !v
      if (next) requestAnimationFrame(updatePopoverPos)
      return next
    })
  }

  useEffect(() => {
    if (!showUploadAction) return
    updatePopoverPos()
    function handleOutside(e) {
      const t = e.target
      if (cameraBtnRef.current?.contains(t) || uploadPopoverRef.current?.contains(t)) return
      setShowUploadAction(false)
    }
    function handleReposition() { updatePopoverPos() }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('touchstart', handleOutside)
    window.addEventListener('resize', handleReposition)
    window.addEventListener('scroll', handleReposition, true)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('touchstart', handleOutside)
      window.removeEventListener('resize', handleReposition)
      window.removeEventListener('scroll', handleReposition, true)
    }
  }, [showUploadAction])

  function handleUploadPick() {
    if (photoUploadingRef.current) return
    setMenuOpen(false)
    if (photoMessageTimeoutRef.current) clearTimeout(photoMessageTimeoutRef.current)
    setPhotoMessage('')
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
    const box = getCropBoxSize()
    const scale = (base.scale || 1) * zoom
    const drawW = (base.w || 0) * scale
    const drawH = (base.h || 0) * scale
    const maxX = Math.max(0, (drawW - box) / 2)
    const maxY = Math.max(0, (drawH - box) / 2)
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
    const box = getCropBoxSize()
    // "contain" agar foto utuh terlihat di awal (tidak langsung terpotong);
    // pengguna bisa zoom-in dan geser posisi sesuai kebutuhan.
    const scale = Math.min(box / w, box / h)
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

    setPhotoMessage('')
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
      const box = getCropBoxSize()
      const scale = cropBase.scale * cropZoom
      const drawW = cropBase.w * scale
      const drawH = cropBase.h * scale
      const drawX = (box - drawW) / 2 + cropOffset.x
      const drawY = (box - drawH) / 2 + cropOffset.y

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
      const ratio = OUTPUT_SIZE / box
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
    setPhotoMessage('')
    try {
      const blob = await buildCroppedBlob()
      const ext = cropMime === 'image/png' ? 'png' : cropMime === 'image/webp' ? 'webp' : 'jpg'
      const safeName = (cropFileName || 'profile-photo').replace(/\.[^.]+$/, '') + '.' + ext
      const file = new File([blob], safeName, { type: blob.type || cropMime || 'image/jpeg' })
      await uploadKaprodiProfilePhoto(file)
      try {
        const updated = await getKaprodiProfile()
        setProfile(updated)
      } catch { /* foto sudah tersimpan; profil lama tetap ditampilkan */ }
      try { await refreshMe() } catch { /* upload sudah tersimpan */ }
      setPhotoVersion((v) => v + 1)
      bumpProfilePhotoVersion()
      showPhotoMessage('Foto profil berhasil diperbarui.', 'success')
      setShowUploadAction(false)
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

  const displayName = profile?.name || ''

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-brand-100 bg-white shadow-soft overflow-hidden">
        <div className="relative border-b border-brand-100 px-5 py-4 pr-14 sm:px-6 sm:pr-16">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Akun</p>
          <h2 className="mt-1 font-serif text-2xl font-semibold tracking-tight text-brand-900">Profil Kaprodi</h2>
          <button
            type="button"
            onClick={openProfileSettings}
            disabled={profileLoading}
            className="absolute right-4 top-4 inline-flex size-9 items-center justify-center rounded-lg text-brand-600 hover:bg-[#F7F2EA] hover:text-brand-900 disabled:opacity-50 sm:right-5"
            aria-label="Pengaturan profil"
            title="Pengaturan profil"
          >
            <SettingsIcon className="size-4" />
          </button>
        </div>

        <div className="px-5 py-5 sm:px-6 sm:py-6">
          {profileError ? (
            <div className="mb-5 border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert">
              {profileError}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-6 md:grid-cols-[auto_minmax(0,1fr)] md:items-start">
            <div className="flex flex-col items-start">
              <div className="relative shrink-0 self-start">
                <button
                  type="button"
                  onClick={handlePhotoPick}
                  disabled={photoUploading || profileLoading}
                  aria-label="Foto profil"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  className="relative block size-[120px] overflow-hidden rounded-full border border-brand-100 bg-brand-50 ring-1 ring-brand-100 aspect-square disabled:cursor-wait sm:size-[132px]"
                >
                  {photoUrl ? (
                    <img src={photoUrl} alt="Foto profil Kaprodi" className="block h-full w-full object-cover object-center bg-brand-50" />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-brand-100 to-brand-50 text-brand-500">
                      <div className="flex size-12 items-center justify-center rounded-full bg-white text-base font-bold text-brand-700 ring-1 ring-brand-100">
                        {initials(displayName)}
                      </div>
                      <span className="mt-2 px-3 text-center text-[11px] font-medium leading-tight">
                        {photoLoading ? 'Memuat foto...' : 'Foto belum tersedia'}
                      </span>
                    </div>
                  )}
                  {photoUploading ? (
                    <span className="absolute inset-0 z-10 flex items-center justify-center rounded-full bg-white/60 backdrop-blur-[1px]" role="status" aria-live="polite">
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
                  ref={cameraBtnRef}
                  type="button"
                  onClick={handleCameraToggle}
                  disabled={photoUploading || profileLoading}
                  className={`absolute -bottom-2 -right-2 z-20 inline-flex size-8 items-center justify-center rounded-full text-white shadow-card ring-[3px] ring-white transition-colors duration-200 motion-reduce:transition-none disabled:cursor-wait disabled:opacity-70 ${showUploadAction ? 'bg-brand-700 hover:bg-brand-800' : 'bg-brand-900 hover:bg-brand-800'}`}
                  aria-label={showUploadAction ? 'Sembunyikan opsi unggah foto' : 'Tampilkan opsi unggah foto'}
                  aria-expanded={showUploadAction}
                  aria-haspopup="dialog"
                  aria-controls="kaprodi-photo-upload-action"
                  title={showUploadAction ? 'Tutup opsi unggah foto' : 'Unggah foto'}
                >
                  <CameraIcon className="size-4" />
                </button>
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handlePhotoChange} />
              </div>
              {typeof document !== 'undefined'
                ? createPortal(
                    <div
                      ref={uploadPopoverRef}
                      id="kaprodi-photo-upload-action"
                      role="dialog"
                      aria-label="Opsi unggah foto"
                      aria-hidden={!showUploadAction}
                      style={{ position: 'fixed', top: popoverPos.top, left: popoverPos.left, zIndex: 60 }}
                      className={`origin-top-left transition-all duration-200 motion-reduce:transition-none ${showUploadAction ? 'opacity-100 translate-y-0 scale-100 ease-out' : 'opacity-0 -translate-y-1 scale-95 pointer-events-none ease-in'}`}
                    >
                      <div className="rounded-xl border border-brand-100 bg-white p-1.5 shadow-[0_10px_28px_rgba(77,45,24,0.14)] ring-1 ring-black/5">
                        <button
                          type="button"
                          onClick={() => { setShowUploadAction(false); handleUploadPick() }}
                          disabled={photoUploading || profileLoading || !showUploadAction}
                          tabIndex={showUploadAction ? 0 : -1}
                          className="inline-flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold text-brand-800 transition-colors duration-200 hover:bg-[#F7F2EA] active:bg-[#EFE6D8] motion-reduce:transition-none disabled:cursor-wait disabled:opacity-60"
                        >
                          <CameraIcon className="size-4 text-brand-700" />
                          {photoUploading ? 'Mengunggah...' : 'Unggah Foto'}
                        </button>
                      </div>
                    </div>,
                    document.body,
                  )
                : null}
              {photoError ? <p className="mt-2 max-w-[220px] text-xs text-brand-500">{photoError}</p> : null}
              {photoMessage ? (
                <div className={`mt-2 w-full max-w-[220px] rounded-lg border px-3 py-1.5 text-xs leading-5 ${photoMessageType === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-[#DDD0BE] bg-[#F7F2EA] text-brand-700'}`} role={photoMessageType === 'error' ? 'alert' : 'status'} aria-live={photoMessageType === 'error' ? 'assertive' : 'polite'}>
                  {photoMessage}
                </div>
              ) : null}
            </div>

            <div className="min-w-0">
              <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
                <ReadonlyField label="Nama" value={profile?.name} />
                <ReadonlyField label="NIP" value={profile?.nip} />
                <ReadonlyField label="Email" value={profile?.email} />
                <ReadonlyField label="Peran" value="Kaprodi" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {settingsOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1f120b]/75 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Pengaturan Profil Kaprodi" onClick={() => { if (!savingProfile) handleCancelProfile() }}>
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-brand-100 bg-white p-5 shadow-card sm:p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-serif text-lg font-semibold text-brand-900">Pengaturan Profil Kaprodi</h3>
                <p className="mt-1 text-xs leading-5 text-brand-500">Perbarui identitas akun dan, jika diperlukan, password login.</p>
              </div>
              <button type="button" onClick={handleCancelProfile} disabled={savingProfile} className="inline-flex size-8 items-center justify-center rounded-lg text-brand-500 hover:bg-[#F7F2EA] disabled:opacity-50" aria-label="Tutup">x</button>
            </div>

            {profileMessage ? (
              <div className={`mt-4 rounded-lg border px-3 py-2 text-sm leading-6 ${profileMessageType === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-[#DDD0BE] bg-[#F7F2EA] text-brand-700'}`} role={profileMessageType === 'error' ? 'alert' : 'status'}>
                {profileMessage}
              </div>
            ) : null}

            <form className="mt-5 space-y-4" onSubmit={handleSaveProfile} noValidate>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-brand-800">Nama Kaprodi</span>
                <input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} disabled={savingProfile} maxLength={150} className="w-full rounded-xl border border-brand-200 px-3 py-2.5 text-sm text-brand-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:bg-brand-50" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-brand-800">NIP</span>
                <input value={nipDraft} onChange={(e) => setNipDraft(e.target.value)} disabled={savingProfile} maxLength={50} className="w-full rounded-xl border border-brand-200 px-3 py-2.5 text-sm text-brand-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:bg-brand-50" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-brand-800">Email</span>
                <input type="email" value={emailDraft} onChange={(e) => setEmailDraft(e.target.value)} disabled={savingProfile} maxLength={191} className="w-full rounded-xl border border-brand-200 px-3 py-2.5 text-sm text-brand-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:bg-brand-50" />
              </label>

              <div className="rounded-xl border border-brand-100 bg-[#FCFAF6] p-4">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-brand-500">Ganti password <span className="normal-case tracking-normal">(opsional)</span></p>
                <div className="mt-3 space-y-3">
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-medium text-brand-800">Password Saat Ini</span>
                    <PasswordInput id="currentPassword" name="currentPassword" autoComplete="current-password" value={currentPasswordDraft} onChange={(e) => setCurrentPasswordDraft(e.target.value)} disabled={savingProfile} placeholder="Wajib jika password baru diisi" inputClassName="w-full rounded-xl border border-brand-200 bg-white px-3 py-2.5 pr-12 text-sm text-brand-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:bg-brand-50" />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-medium text-brand-800">Password Baru</span>
                    <PasswordInput id="newPassword" name="newPassword" autoComplete="new-password" value={newPasswordDraft} onChange={(e) => setNewPasswordDraft(e.target.value)} disabled={savingProfile} placeholder="Kosongkan jika tidak mengubah password" inputClassName="w-full rounded-xl border border-brand-200 bg-white px-3 py-2.5 pr-12 text-sm text-brand-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:bg-brand-50" />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-medium text-brand-800">Konfirmasi Password Baru</span>
                    <PasswordInput id="confirmPassword" name="confirmPassword" autoComplete="new-password" value={confirmPasswordDraft} onChange={(e) => setConfirmPasswordDraft(e.target.value)} disabled={savingProfile} placeholder="Ulangi password baru" inputClassName="w-full rounded-xl border border-brand-200 bg-white px-3 py-2.5 pr-12 text-sm text-brand-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:bg-brand-50" />
                  </label>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <button type="button" onClick={handleCancelProfile} disabled={savingProfile} className="rounded-lg border border-brand-200 px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50">Batal</button>
                <button type="submit" disabled={savingProfile} className="rounded-lg bg-brand-900 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60">{savingProfile ? 'Menyimpan...' : 'Simpan Perubahan'}</button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {photoViewOpen && photoUrl ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1f120b]/75 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Lihat Foto" onClick={() => setPhotoViewOpen(false)}>
          <div className="relative max-h-[90vh] max-w-[90vw]" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => setPhotoViewOpen(false)} className="absolute -right-3 -top-3 inline-flex size-9 items-center justify-center rounded-full bg-white text-lg font-semibold text-brand-900 shadow-card hover:bg-[#F7F2EA]" aria-label="Tutup foto">
              x
            </button>
            <img src={photoUrl} alt="Foto profil Kaprodi" className="max-h-[85vh] max-w-[90vw] rounded-xl object-contain shadow-card" />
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
                ref={cropBoxRef}
                className="relative overflow-hidden rounded-xl border border-brand-100 bg-[#F7F2EA] touch-none select-none"
                style={{ width: `min(${CROP_SIZE}px, 100%)`, aspectRatio: '1 / 1', cursor: photoUploading ? 'wait' : 'grab' }}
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
                {/* Mask lingkaran: area di luar lingkaran diredupkan agar preview sesuai avatar final */}
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{ background: 'radial-gradient(circle closest-side at 50% 50%, transparent 99.5%, rgba(247,242,234,0.72) 100%)' }}
                  aria-hidden="true"
                ></div>
                <div className="pointer-events-none absolute inset-[6%] rounded-full ring-2 ring-white/90 shadow-[0_0_0_1px_rgba(28,18,11,0.12)]" aria-hidden="true"></div>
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

function SettingsIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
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
