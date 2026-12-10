import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import PasswordInput from '../../components/common/PasswordInput.jsx'
import { useAuth } from '../../contexts/AuthContext.jsx'
import { changePassword } from '../../services/authService.js'

function getErrorMessage(error) {
  const status = error?.response?.status
  const detail = error?.response?.data?.detail
  if (!error?.response) return 'Server tidak dapat dihubungi. Periksa koneksi backend.'
  if (status === 400) return typeof detail === 'string' && detail ? detail : 'Permintaan tidak valid.'
  if (status === 401) return 'Sesi tidak valid. Silakan login kembali.'
  if (status === 403) return typeof detail === 'string' && detail ? detail : 'Akses ditolak.'
  if (status === 422) return 'Data tidak valid. Periksa input password.'
  if (status >= 500) return 'Terjadi masalah pada server. Silakan coba lagi.'
  return 'Gagal memperbarui password.'
}

export default function ChangePasswordPage() {
  const navigate = useNavigate()
  const { user, isAuthenticated, isInitializing, logout, refreshMe } = useAuth()
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' })
  const [errorMessage, setErrorMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (isInitializing) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <p className="text-sm text-brand-600">Memulihkan sesi...</p>
      </div>
    )
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setErrorMessage('')

    if (!form.currentPassword || !form.newPassword || !form.confirmPassword) {
      setErrorMessage('Semua field password wajib diisi.')
      return
    }

    if (form.newPassword.length < 8) {
      setErrorMessage('Password baru minimal 8 karakter.')
      return
    }

    if (form.newPassword !== form.confirmPassword) {
      setErrorMessage('Konfirmasi password baru tidak cocok.')
      return
    }

    setIsSubmitting(true)
    try {
      await changePassword({
        current_password: form.currentPassword,
        new_password: form.newPassword,
        confirm_password: form.confirmPassword,
      })
      const updated = await refreshMe()
      if (updated?.role === 'mahasiswa') navigate('/mahasiswa', { replace: true })
      else if (updated?.role === 'kaprodi') navigate('/kaprodi', { replace: true })
      else navigate('/login', { replace: true })
    } catch (error) {
      const status = error?.response?.status
      if (status === 401) {
        logout()
        navigate('/login', { replace: true, state: { message: 'Sesi Anda berakhir. Silakan login kembali.' } })
        return
      }
      setErrorMessage(getErrorMessage(error))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="grid overflow-hidden border border-brand-200 bg-white lg:grid-cols-[1fr_1fr]">
        <div className="border-b border-brand-200 bg-brand-900 px-6 py-10 text-white sm:px-10 sm:py-12 lg:border-b-0 lg:border-r lg:border-brand-800 lg:px-12 lg:py-14">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gold-300">
            Keamanan Akun
          </p>
          <h1 className="mt-5 font-serif text-3xl font-semibold leading-tight tracking-tight text-white sm:text-4xl">
            Ganti Password
          </h1>
          <p className="mt-5 max-w-md text-sm leading-7 text-brand-100/85 sm:text-base">
            Perbarui password akun Anda. Sesi login tetap aktif; fitur ini juga tersedia di Profil Mahasiswa.
          </p>

          <div className="mt-10 border-t border-white/15 pt-8">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gold-300/90">Ketentuan Password</p>
            <ul className="mt-4 space-y-3 text-sm leading-7 text-brand-100/85">
              <li className="flex gap-3">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-gold-400" aria-hidden="true" />
                <span>Password baru minimal 8 karakter.</span>
              </li>
              <li className="flex gap-3">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-gold-400" aria-hidden="true" />
                <span>Password baru harus berbeda dari password saat ini.</span>
              </li>
              <li className="flex gap-3">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-gold-400" aria-hidden="true" />
                <span>Konfirmasi password harus sama dengan password baru.</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="px-6 py-10 sm:px-10 sm:py-12 lg:px-12 lg:py-14">
          <div className="max-w-md">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-500">Formulir Pembaruan</p>
            <h2 className="mt-3 font-serif text-2xl font-semibold tracking-tight text-brand-900">Perbarui Password</h2>
            <p className="mt-2 text-sm leading-7 text-brand-600">
              Masukkan password saat ini dan password baru Anda.
            </p>

            {errorMessage ? (
              <div className="mt-6 border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert">
                {errorMessage}
              </div>
            ) : null}

            <form className="mt-8 space-y-5" onSubmit={handleSubmit} noValidate>
              <div>
                <label htmlFor="currentPassword" className="mb-2 block text-sm font-medium text-brand-800">Password saat ini</label>
                <PasswordInput
                  id="currentPassword"
                  name="currentPassword"
                  autoComplete="current-password"
                  value={form.currentPassword}
                  onChange={(e) => setForm((p) => ({ ...p, currentPassword: e.target.value }))}
                  disabled={isSubmitting}
                  required
                />
              </div>

              <div>
                <label htmlFor="newPassword" className="mb-2 block text-sm font-medium text-brand-800">Password baru</label>
                <PasswordInput
                  id="newPassword"
                  name="newPassword"
                  autoComplete="new-password"
                  value={form.newPassword}
                  onChange={(e) => setForm((p) => ({ ...p, newPassword: e.target.value }))}
                  disabled={isSubmitting}
                  required
                />
                <p className="mt-2 text-xs leading-5 text-brand-500">Minimal 8 karakter.</p>
              </div>

              <div>
                <label htmlFor="confirmPassword" className="mb-2 block text-sm font-medium text-brand-800">Konfirmasi password baru</label>
                <PasswordInput
                  id="confirmPassword"
                  name="confirmPassword"
                  autoComplete="new-password"
                  value={form.confirmPassword}
                  onChange={(e) => setForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                  disabled={isSubmitting}
                  required
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex w-full items-center justify-center bg-brand-900 px-4 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {isSubmitting ? 'Memproses...' : 'Simpan password baru'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}
