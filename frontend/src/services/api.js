import axios from 'axios'

const FALLBACK_BASE_URL = 'http://127.0.0.1:8000'
const TOKEN_STORAGE_KEY = 'thesora.auth.token'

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
  (error) => Promise.reject(error),
)

export default api
