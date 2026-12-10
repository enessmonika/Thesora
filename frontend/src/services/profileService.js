import api from './api.js'

export async function uploadMyProfilePhoto(file) {
  const formData = new FormData()
  formData.append('file', file)
  const response = await api.post('/api/profile/photo', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return response.data
}

export async function fetchMyProfilePhotoBlob(version) {
  const response = await api.get('/api/profile/photo/me', {
    responseType: 'blob',
    // Cache-busting: URL unik memastikan browser tidak memakai foto profil lama.
    params: { v: version ?? Date.now() },
  })
  return response.data
}
