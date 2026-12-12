import api from './api.js'

export async function getKaprodiNotificationRecipientOptions() {
  const response = await api.get('/api/kaprodi/notifications/recipients/options')
  return response.data
}

export async function createKaprodiNotification(payload) {
  const response = await api.post('/api/kaprodi/notifications', payload)
  return response.data
}

export async function getKaprodiNotifications(params = {}) {
  const response = await api.get('/api/kaprodi/notifications', { params })
  return response.data
}

export async function getKaprodiNotificationDetail(notificationId) {
  const response = await api.get(`/api/kaprodi/notifications/${notificationId}`)
  return response.data
}

export async function getKaprodiUnreadCount() {
  const response = await api.get('/api/kaprodi/notifications/unread-count')
  return response.data
}

export async function markKaprodiNotificationRead(notificationId) {
  const response = await api.patch(`/api/kaprodi/notifications/${notificationId}/read`)
  return response.data
}

export async function markAllKaprodiNotificationsRead() {
  const response = await api.patch('/api/kaprodi/notifications/read-all')
  return response.data
}

export async function getMahasiswaNotifications(params = {}) {
  const response = await api.get('/api/mahasiswa/notifications', { params })
  return response.data
}

export async function getMahasiswaUnreadCount() {
  const response = await api.get('/api/mahasiswa/notifications/unread-count')
  return response.data
}

export async function markMahasiswaNotificationRead(notificationId) {
  const response = await api.patch(`/api/mahasiswa/notifications/${notificationId}/read`)
  return response.data
}

export async function markAllMahasiswaNotificationsRead() {
  const response = await api.patch('/api/mahasiswa/notifications/read-all')
  return response.data
}
