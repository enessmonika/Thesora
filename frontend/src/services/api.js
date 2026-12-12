import axios from 'axios'

// Same-origin: pada build produksi, frontend disajikan FastAPI sehingga API
// memakai origin yang sama. Pada mode dev, Vite mem-proxy /api ke backend.
const FALLBACK_BASE_URL = ''
const TOKEN_STORAGE_KEY = 'thesora.auth.token'
const PROFILE_STORAGE_KEY = 'thesora.auth.profile'
export const AUTH_EXPIRED_EVENT = 'thesora:auth-expired'
export const AUTH_EXPIRED_MESSAGE = 'Sesi login Anda sudah berakhir. Silakan login kembali.'

let authExpiredNotified = false

/**
 * Base URL backend FastAPI, dibaca dari environment variable Vite.
 * Nilai fallback hanya untuk menjaga pengembangan lokal tetap berjalan
 * ketika file .env belum dibuat.
 */
export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.trim() || FALLBACK_BASE_URL

function readStoredToken() {
  try {
    const value = sessionStorage.getItem(TOKEN_STORAGE_KEY)
    return typeof value === 'string' && value.trim() ? value : null
  } catch {
    return null
  }
}

// Token runtime disimpan di memori; dipulihkan dari sessionStorage saat refresh.
let authToken = readStoredToken()

export function setAuthToken(token) {
  authToken = typeof token === 'string' && token.trim() ? token : null
  authExpiredNotified = false
  try {
    if (authToken) sessionStorage.setItem(TOKEN_STORAGE_KEY, authToken)
    else sessionStorage.removeItem(TOKEN_STORAGE_KEY)
  } catch {
    // Jika storage tidak tersedia, token tetap aktif di memori selama tab hidup.
  }
}

export function getAuthToken() {
  return authToken
}

export function clearAuthToken() {
  authToken = null
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY)
  } catch {
    // ignore
  }
}

export function clearStoredAuth() {
  clearAuthToken()
  try {
    sessionStorage.removeItem(PROFILE_STORAGE_KEY)
  } catch {
    // ignore
  }
}

function notifyAuthExpired() {
  if (authExpiredNotified) return
  // Hanya tangani jika memang ada sesi/token yang dianggap aktif.
  const hadToken = Boolean(getAuthToken())
  const hadProfile = (() => {
    try { return Boolean(sessionStorage.getItem(PROFILE_STORAGE_KEY)) } catch { return false }
  })()
  if (!hadToken && !hadProfile) return

  authExpiredNotified = true
  clearStoredAuth()
  try {
    window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT, { detail: { message: AUTH_EXPIRED_MESSAGE } }))
  } catch {
    // ignore
  }
}

/**
 * Instance Axios terpusat. Semua pemanggilan API frontend Thesora
 * harus menggunakan instance ini agar konfigurasi tetap konsisten.
 */
const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    Accept: 'application/json',
  },
})

api.interceptors.request.use((config) => {
  const token = getAuthToken()
  if (token) {
    config.headers = config.headers ?? {}
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status
    const requestUrl = String(error?.config?.url || '')
    const isAuthRequest = requestUrl.includes('/api/auth/login')
      || requestUrl.includes('/api/auth/register')
      || requestUrl.includes('/api/auth/forgot-password')

    // 401 pada request terproteksi = sesi/token tidak valid/kedaluwarsa.
    // Tidak ada refresh-token di Thesora, jadi bersihkan sesi dan arahkan ke /login.
    if (status === 401 && !isAuthRequest) {
      notifyAuthExpired()
    }

    return Promise.reject(error)
  },
)

export default api
