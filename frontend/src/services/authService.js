import api from './api.js'

export async function login(identifier, password) {
  const response = await api.post('/api/auth/login', { identifier, password })
  return response.data
}

export async function getMe() {
  const response = await api.get('/api/auth/me')
  return response.data
}

export async function changePassword(payload) {
  const response = await api.post('/api/auth/change-password', payload)
  return response.data
}

export async function resetKaprodiPassword({ newPassword, confirmPassword }) {
  const response = await api.post('/api/kaprodi/password-reset/direct-reset', {
    new_password: newPassword,
    confirm_password: confirmPassword,
  })
  return response.data
}
