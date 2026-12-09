import api from './api.js'

export async function getAcademicCardImages() {
  const res = await api.get('/api/academic-card-images')
  return Array.isArray(res.data) ? res.data : []
}

export async function uploadAcademicCardImage(cardKey, file) {
  const form = new FormData()
  form.append('file', file)
  const res = await api.post(`/api/academic-card-images/${cardKey}`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return res.data
}

export async function deleteAcademicCardImage(cardKey) {
  const res = await api.delete(`/api/academic-card-images/${cardKey}`)
  return res.data
}
