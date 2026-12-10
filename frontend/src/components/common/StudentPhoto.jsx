import { useEffect, useState } from 'react'
import { fetchKaprodiStudentPhotoBlob } from '../../services/kaprodiService.js'

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('')
}

/**
 * Kaprodi student photo; uses existing `students.profile_photo_path` storage
 * through an authorized Kaprodi read-only endpoint. Falls back to initials.
 */
export default function StudentPhoto({ studentId, photoUrl, name, size = 'md', className = '' }) {
  const [src, setSrc] = useState(null)
  const [failed, setFailed] = useState(false)
  const sizeClass = size === 'sm' ? 'size-10' : size === 'lg' ? 'size-24' : 'size-12'

  useEffect(() => {
    let active = true
    let objectUrl = null
    setSrc(null); setFailed(false)
    if (!photoUrl || !studentId) return undefined

    async function load() {
      try {
        const blob = await fetchKaprodiStudentPhotoBlob(studentId, Date.now())
        if (!active) return
        if (!blob || (blob.size === 0)) { setFailed(true); return }
        objectUrl = URL.createObjectURL(blob)
        setSrc(objectUrl)
      } catch {
        if (active) setFailed(true)
      }
    }
    load()
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [studentId, photoUrl])

  if (!src || failed) {
    return (
      <div className={`${sizeClass} shrink-0 overflow-hidden rounded-full bg-[#F3EBDD] ring-1 ring-[#DDD0BE] ${className}`} aria-hidden="true">
        <div className="flex h-full w-full items-center justify-center text-xs font-bold text-brand-700">{initials(name)}</div>
      </div>
    )
  }
  return <img src={src} alt={name ? `Foto profil ${name}` : 'Foto profil mahasiswa'} className={`${sizeClass} shrink-0 rounded-full object-cover object-center bg-brand-50 ${className}`} />
}
