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
    <div className="relative flex min-h-svh items-center justify-center overflow-hidden bg-brand-950 px-4 py-10 sm:px-6 sm:py-14">
      {/* Background: foto kampus (Pexels, disetujui pemilik proyek). Bukan gedung institusi Thesora.
          Foto: "Exterior of a University" - Egor Komarov (Pexels) - https://www.pexels.com/photo/exterior-of-a-university-12702956/ - Pexels License */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <img
          src="/images/hero-campus.jpg"
          alt=""
          className="absolute inset-0 h-full w-full object-cover object-center"
          draggable="false"
          decoding="async"
          fetchPriority="high"
        />
        <div className="absolute inset-0 bg-[#282829]/58" />
        <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(40,40,41,0.42)_0%,rgba(40,40,41,0.28)_40%,rgba(40,40,41,0.68)_100%)]" />
      </div>

      <div className="relative z-10 w-full max-w-[440px]">
        <div className="rounded-2xl border border-white/25 bg-white/18 px-6 py-8 shadow-[0_20px_60px_rgba(0,0,0,0.28)] backdrop-blur-md sm:px-8 sm:py-9">
          <div className="flex justify-center">
            <img
              src="/images/thesora-hero-logo-transparent.png"
              alt="Logo Thesora"
              className="h-auto w-[120px] max-w-full object-contain sm:w-[136px]"
              draggable="false"
              decoding="async"
            />
          </div>
          <h1 className="mt-4 text-center font-serif text-3xl font-semibold tracking-tight text-[#FEFEFE] sm:text-[2rem]">
            Reset Password
          </h1>
          <p className="mx-auto mt-3 max-w-[320px] text-center text-sm leading-7 text-[#F1F1F2]/82">
            Atur password baru Kaprodi untuk melanjutkan akses ke Thesora.
          </p>

          {error ? (
            <div className="mt-6 rounded-xl border border-red-200/60 bg-red-50/90 px-4 py-3 text-sm leading-6 text-red-700" role="alert">
              {error}
            </div>
          ) : null}

          <form className="mt-7 space-y-5" onSubmit={handleSubmit} noValidate>
            <label className="block">
              <span className="mb-2 block text-sm font-medium text-[#FEFEFE]">Password Baru</span>
              <PasswordInput
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Min. 8 karakter + huruf besar + kecil + angka"
                disabled={submitting}
                inputClassName="w-full rounded-xl border border-white/30 bg-[#FEFEFE]/92 py-3 pr-12 text-sm text-[#282829] placeholder:text-brand-400 shadow-[inset_0_1px_2px_rgba(40,40,41,0.04)] transition-colors focus:border-[#D4BE93] focus:bg-[#FEFEFE]"
              />
            </label>

            <label className="block">
              <span className="mb-2 block text-sm font-medium text-[#FEFEFE]">Konfirmasi Password Baru</span>
              <PasswordInput
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Ulangi password baru"
                disabled={submitting}
                inputClassName="w-full rounded-xl border border-white/30 bg-[#FEFEFE]/92 py-3 pr-12 text-sm text-[#282829] placeholder:text-brand-400 shadow-[inset_0_1px_2px_rgba(40,40,41,0.04)] transition-colors focus:border-[#D4BE93] focus:bg-[#FEFEFE]"
              />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4BE93] px-4 py-3.5 text-sm font-semibold text-[#282829] transition-colors hover:bg-[#ddcaa5] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {submitting ? 'Menyimpan...' : 'Simpan Password Baru'}
              {!submitting ? <span aria-hidden="true"></span> : null}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-[#F1F1F2]/82">
            <Link to="/login" className="font-semibold text-[#F1F1F2]/90 hover:text-[#D4BE93]">
              Kembali ke Login
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
