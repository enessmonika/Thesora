import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { AUTH_EXPIRED_EVENT, clearAuthToken, clearStoredAuth, getAuthToken, setAuthToken } from '../services/api.js'
import * as authService from '../services/authService.js'
import { bindNotificationRealtimeLifecycle, startNotificationRealtime, stopNotificationRealtime } from '../services/notificationRealtime.js'

const AuthContext = createContext(null)
const PROFILE_STORAGE_KEY = 'thesora.auth.profile'

function normalizeUser(profile) {
  if (!profile || typeof profile !== 'object') return null
  return {
    id: profile.id,
    name: profile.name,
    fullName: profile.full_name ?? profile.fullName ?? null,
    role: profile.role,
    mustChangePassword: Boolean(profile.must_change_password ?? profile.mustChangePassword),
    studentNumber: profile.student_number ?? profile.studentNumber ?? null,
    studyProgram: profile.study_program ?? profile.studyProgram ?? null,
    faculty: profile.faculty ?? null,
    cohortYear: profile.cohort_year ?? profile.cohortYear ?? null,
    dateOfBirth: profile.date_of_birth ?? profile.dateOfBirth ?? null,
    profilePhotoUrl: profile.profile_photo_url ?? profile.profilePhotoUrl ?? null,
  }
}

function profileFromLoginResponse(data) {
  const user = data?.user
  if (!user || typeof user !== 'object') return null
  return {
    id: user.id,
    name: user.name,
    fullName: null,
    role: user.role,
    mustChangePassword: Boolean(data?.must_change_password),
    studentNumber: null,
    studyProgram: null,
    faculty: null,
    cohortYear: null,
    dateOfBirth: null,
  }
}

function readStoredProfile() {
  try {
    const raw = sessionStorage.getItem(PROFILE_STORAGE_KEY)
    if (!raw) return null
    return normalizeUser(JSON.parse(raw))
  } catch {
    return null
  }
}

function writeStoredProfile(profile) {
  try {
    if (profile) sessionStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile))
    else sessionStorage.removeItem(PROFILE_STORAGE_KEY)
  } catch {
    // ignore
  }
}

function clearStoredProfile() {
  try {
    sessionStorage.removeItem(PROFILE_STORAGE_KEY)
  } catch {
    // ignore
  }
}

function isMustChangePasswordError(error) {
  const status = error?.response?.status
  const detail = error?.response?.data?.detail
  return status === 403 && typeof detail === 'string' && detail.toLowerCase().includes('wajib mengganti password')
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getAuthToken())
  const [user, setUser] = useState(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isInitializing, setIsInitializing] = useState(() => Boolean(getAuthToken()))
  const [profilePhotoVersion, setProfilePhotoVersion] = useState(0)

  const logout = useCallback(() => {
    stopNotificationRealtime()
    clearStoredAuth()
    setToken(null)
    setUser(null)
  }, [])

  const applySession = useCallback((nextToken, profile) => {
    const normalized = normalizeUser(profile)
    setAuthToken(nextToken)
    setToken(nextToken)
    setUser(normalized)
    writeStoredProfile(normalized)
    startNotificationRealtime()
  }, [])

  useEffect(() => {
    bindNotificationRealtimeLifecycle()
  }, [])

  useEffect(() => {
    function handleAuthExpired() {
      // Sesi kedaluwarsa/invalid: bersihkan state agar ProtectedRoute redirect ke /login.
      stopNotificationRealtime()
      setToken(null)
      setUser(null)
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired)
  }, [])

  useEffect(() => {
    let active = true

    async function restoreSession() {
      const existingToken = getAuthToken()
      if (!existingToken) {
        if (active) setIsInitializing(false)
        return
      }

      setAuthToken(existingToken)
      if (active) setToken(existingToken)

      try {
        const profile = await authService.getMe()
        if (!active) return
        const normalized = normalizeUser(profile)
        setUser(normalized)
        writeStoredProfile(normalized)
        startNotificationRealtime()
      } catch (error) {
        if (!active) return

        if (isMustChangePasswordError(error)) {
          const stored = readStoredProfile()
          if (stored?.id && stored?.role) {
            const restored = { ...stored, mustChangePassword: true }
            setUser(restored)
            writeStoredProfile(restored)
            startNotificationRealtime()
            return
          }
        }

        clearAuthToken()
        clearStoredProfile()
        setToken(null)
        setUser(null)
      } finally {
        if (active) setIsInitializing(false)
      }
    }

    restoreSession()
    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (identifier, password) => {
    setIsLoading(true)
    try {
      const data = await authService.login(identifier, password)
      const nextToken = data?.access_token
      if (!nextToken) {
        throw new Error('Respons login tidak valid.')
      }

      // Gunakan respons login untuk sesi awal.
      // Tidak perlu panggil /api/auth/me di sini; must_change_password
      // tidak memblokir akses. Fitur ganti password tersedia di Profil Mahasiswa.
      const profile = profileFromLoginResponse(data)
      if (!profile?.id || !profile?.role) {
        throw new Error('Respons login tidak valid.')
      }

      setAuthToken(nextToken)
      setToken(nextToken)
      setUser(profile)
      writeStoredProfile(profile)
      startNotificationRealtime()
      return { ok: true, profile }
    } catch (error) {
      clearAuthToken()
      clearStoredProfile()
      setToken(null)
      setUser(null)
      throw error
    } finally {
      setIsLoading(false)
    }
  }, [])

  const refreshMe = useCallback(async () => {
    if (!token) return null
    const profile = await authService.getMe()
    const normalized = normalizeUser(profile)
    setUser(normalized)
    writeStoredProfile(normalized)
    return normalized
  }, [token])

  const bumpProfilePhotoVersion = useCallback(() => {
    setProfilePhotoVersion((v) => v + 1)
  }, [])

  const value = useMemo(() => ({
    token,
    user,
    isAuthenticated: Boolean(token && user),
    isLoading,
    isInitializing,
    profilePhotoVersion,
    login,
    logout,
    refreshMe,
    bumpProfilePhotoVersion,
  }), [token, user, isLoading, isInitializing, profilePhotoVersion, login, logout, refreshMe, bumpProfilePhotoVersion])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.')
  }
  return context
}
