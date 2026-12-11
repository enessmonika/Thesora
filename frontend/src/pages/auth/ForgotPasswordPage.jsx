import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import PasswordInput from '../../components/common/PasswordInput.jsx'
import { resetKaprodiPassword } from '../../services/authService.js'

function extractError(error, fallback = 'Gagal memperbarui password. Silakan coba lagi.') {
  const detail = error?.response?.data?.detail
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail) && typeof detail[0]?.msg === 'string') return detail[0].msg
  if (error?.response?.status === 429) return 'Terlalu banyak permintaan reset password. Silakan coba lagi nanti.'
  if (error?.response?.status === 403) return 'Anda tidak diizinkan mengubah password akun ini.'
  if (!error?.response) return 'Server tidak dapat dihubungi. Periksa koneksi dan coba lagi.'
  return fallback
}

export default function ForgotPasswordPage() {
  const navigate = useNavigate()
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    if (submitting) return
    setError('')

    if (!newPassword || !confirmPassword) {
      setError('Password baru dan konfirmasi wajib diisi.')
      return
    }
    if (newPassword.length < 8) {
      setError('Password baru minimal 8 karakter.')
      return
    }
    if (!/[a-z]/.test(newPassword) || !/[A-Z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setError('Password baru harus mengandung huruf besar, huruf kecil, dan angka.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password tidak sama.')
      return
    }

    setSubmitting(true)
    try {
      const result = await resetKaprodiPassword({ newPassword, confirmPassword })
      setNewPassword('')
      setConfirmPassword('')
      navigate('/login', { replace: true, state: { message: result?.message || 'Password berhasil diperbarui. Silakan login.' } })
    } catch (err) {
      setError(extractError(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-8 sm:px-6 sm:py-10">
      <section className="rounded-2xl border border-brand-100 bg-white px-5 py-6 shadow-soft sm:px-8 sm:py-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-500">Kaprodi</p>
        <h1 className="mt-1 font-serif text-2xl font-semibold tracking-tight text-brand-900">Reset Password Kaprodi</h1>

        {error ? <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert">{error}</div> : null}

        <form className="mt-5 space-y-4" onSubmit={handleSubmit} noValidate>
          <label className="block">
            <span className="mb-2 block text-sm font-medium text-brand-800">Password Baru</span>
            <PasswordInput value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" placeholder="Min. 8 karakter + huruf besar + kecil + angka" disabled={submitting} inputClassName="w-full rounded-xl border border-brand-200 bg-white px-3 py-2.5 pr-12 text-sm text-brand-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:bg-brand-50" />
          </label>
          <label className="block">
            <span className="mb-2 block text-sm font-medium text-brand-800">Konfirmasi Password Baru</span>
            <PasswordInput value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" placeholder="Ulangi password baru" disabled={submitting} inputClassName="w-full rounded-xl border border-brand-200 bg-white px-3 py-2.5 pr-12 text-sm text-brand-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:bg-brand-50" />
          </label>
          <button type="submit" disabled={submitting} className="inline-flex w-full items-center justify-center rounded-xl bg-brand-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60">{submitting ? 'Menyimpan...' : 'Simpan Password Baru'}</button>
        </form>

        <p className="mt-4 text-center text-sm text-brand-600"><Link to="/login" className="font-semibold text-brand-800 hover:text-brand-900">Kembali ke Login</Link></p>
      </section>
    </div>
  )
}
