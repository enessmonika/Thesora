import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import PasswordInput from '../../components/common/PasswordInput.jsx'
import { useAuth } from '../../contexts/AuthContext.jsx'

function getErrorMessage(error) {
  const status = error?.response?.status
  const detail = error?.response?.data?.detail

  if (!error?.response) {
    return 'Server tidak dapat dihubungi. Periksa koneksi atau pastikan backend berjalan.'
  }
  if (status === 401) {
    return typeof detail === 'string' && detail ? detail : 'Identifier atau password tidak valid.'
  }
  if (status === 403) {
    return typeof detail === 'string' && detail ? detail : 'Akses ditolak.'
  }
  if (status === 429) {
    return typeof detail === 'string' && detail ? detail : 'Terlalu banyak percobaan login. Silakan coba lagi nanti.'
  }
  if (status === 422) {
    return 'Data login tidak valid. Periksa NIM/NIP dan password.'
  }
  if (status >= 500) {
    return 'Layanan autentikasi sedang bermasalah. Silakan coba lagi.'
  }
  return 'Login gagal. Silakan coba lagi.'
}

function destinationForUser(user) {
  if (!user) return '/login'
  if (user.role === 'mahasiswa') return '/mahasiswa'
  if (user.role === 'kaprodi') return '/kaprodi'
  return '/login'
}

function UserIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <path d="M12 12.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5Z" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5 19.25c0-3.2 2.8-5.75 7-5.75s7 2.55 7 5.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function LockIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <rect x="5" y="10" width="14" height="10" rx="2.2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 10V7.5a4 4 0 1 1 8 0V10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

export default function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { login, isAuthenticated, user, isLoading, isInitializing } = useAuth()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  useEffect(() => {
    if (!isInitializing && isAuthenticated && user) {
      navigate(destinationForUser(user), { replace: true })
    }
  }, [isInitializing, isAuthenticated, user, navigate])

  const sessionMessage = location.state?.message

  async function handleSubmit(event) {
    event.preventDefault()
    setErrorMessage('')
    setSuccessMessage('')

    const normalizedIdentifier = identifier.trim()
    if (!normalizedIdentifier || !password) {
      setErrorMessage('NIM/NIP dan password wajib diisi.')
      return
    }

    try {
      const result = await login(normalizedIdentifier, password)
      const profile = result.profile
      setSuccessMessage('Login berhasil. Mengalihkan...')
      navigate(destinationForUser(profile), { replace: true })
    } catch (error) {
      // Jangan log password/token/error sensitif ke console.
      setErrorMessage(getErrorMessage(error))
    }
  }

  if (isInitializing) {
    return (
      <div className="relative flex min-h-svh items-center justify-center bg-brand-950 px-4 py-10">
        <p className="text-sm text-[#F1F1F2]/80">Memulihkan sesi...</p>
      </div>
    )
  }

  if (isAuthenticated && user) {
    return <Navigate to={destinationForUser(user)} replace />
  }

  return (
    <div className="relative flex min-h-svh items-center justify-center overflow-hidden bg-brand-950 px-4 py-10 sm:px-6 sm:py-14">
      {/* Background: foto kampus (Pexels, disetujui pemilik proyek). Bukan gedung institusi Thesora.
          Foto: "Exterior of a University" — Egor Komarov (Pexels) — https://www.pexels.com/photo/exterior-of-a-university-12702956/ — Pexels License */}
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
          <h1 className="text-center font-serif text-3xl font-semibold tracking-tight text-[#FEFEFE] sm:text-[2rem]">
            Login Thesora
          </h1>
          <p className="mx-auto mt-3 max-w-[320px] text-center text-sm leading-7 text-[#F1F1F2]/82">
            Masuk untuk melanjutkan pengelolaan dan bimbingan skripsi.
          </p>

          {sessionMessage ? (
            <div className="mt-6 rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm leading-6 text-[#F1F1F2]">
              {sessionMessage}
            </div>
          ) : null}

          {errorMessage ? (
            <div className="mt-6 rounded-xl border border-red-200/60 bg-red-50/90 px-4 py-3 text-sm leading-6 text-red-700" role="alert">
              {errorMessage}
            </div>
          ) : null}

          {successMessage ? (
            <div className="mt-6 rounded-xl border border-emerald-200/60 bg-emerald-50/90 px-4 py-3 text-sm leading-6 text-emerald-700">
              {successMessage}
            </div>
          ) : null}

          <form className="mt-7 space-y-5" onSubmit={handleSubmit} noValidate>
            <div>
              <label htmlFor="identifier" className="mb-2 block text-sm font-medium text-[#FEFEFE]">
                NIM / NIP
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-brand-500">
                  <UserIcon className="size-5" />
                </span>
                <input
                  id="identifier"
                  name="identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full rounded-xl border border-white/30 bg-[#FEFEFE]/92 py-3 pl-11 pr-12 text-sm text-[#282829] placeholder:text-brand-400 shadow-[inset_0_1px_2px_rgba(40,40,41,0.04)] transition-colors focus:border-[#D4BE93] focus:bg-[#FEFEFE]"
                  placeholder="Masukkan NIM atau NIP"
                  disabled={isLoading}
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="mb-2 block text-sm font-medium text-[#FEFEFE]">
                Password
              </label>
              <PasswordInput
                id="password"
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Masukkan password (minimal 8 karakter)"
                disabled={isLoading}
                required
                leftIcon={<LockIcon className="size-5" />}
                inputClassName="w-full rounded-xl border border-white/30 bg-[#FEFEFE]/92 py-3 pr-12 text-sm text-[#282829] placeholder:text-brand-400 shadow-[inset_0_1px_2px_rgba(40,40,41,0.04)] transition-colors focus:border-[#D4BE93] focus:bg-[#FEFEFE]"
              />
              <div className="mt-2 text-right">
                <Link to="/forgot-password" className="text-xs font-semibold text-[#F1F1F2]/85 hover:text-[#D4BE93]">
                  Lupa Password?
                </Link>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4BE93] px-4 py-3.5 text-sm font-semibold text-[#282829] transition-colors hover:bg-[#ddcaa5] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isLoading ? 'Memproses...' : 'Masuk'}
              {!isLoading ? <span aria-hidden="true">→</span> : null}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
