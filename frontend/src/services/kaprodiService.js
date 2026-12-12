import api from './api.js'

export async function getKaprodiProfile() {
  const response = await api.get('/api/kaprodi/profile')
  return response.data
}

export async function updateKaprodiProfile({ name, nip, email }) {
  const response = await api.put('/api/kaprodi/profile', { name, nip, email })
  return response.data
}

export async function uploadKaprodiProfilePhoto(file) {
  const formData = new FormData()
  formData.append('file', file)
  // Jangan set Content-Type manual; browser/Axios perlu mengatur boundary multipart otomatis.
  const response = await api.post('/api/kaprodi/profile/photo', formData)
  return response.data
}

export async function fetchKaprodiProfilePhotoBlob(version) {
  const response = await api.get('/api/kaprodi/profile/photo/me', {
    responseType: 'blob',
    params: { v: version ?? Date.now() },
  })
  return response.data
}

export async function getKaprodiSubmissions() {
  const response = await api.get('/api/kaprodi/thesis-submissions')
  return response.data
}

export async function getKaprodiStudents() {
  const response = await api.get('/api/kaprodi/students')
  return response.data
}

export async function getKaprodiStudent(studentId) {
  const response = await api.get(`/api/kaprodi/students/${studentId}`)
  return response.data
}

export async function fetchKaprodiStudentPhotoBlob(studentId, version) {
  const response = await api.get(`/api/kaprodi/students/${studentId}/photo`, {
    responseType: 'blob',
    params: { v: version ?? Date.now() },
  })
  return response.data
}

export async function createKaprodiStudent(payload) {
  const response = await api.post('/api/kaprodi/students', payload)
  return response.data
}

export async function getKaprodiStudentImportTemplate() {
  const response = await api.get('/api/kaprodi/students/import-template', { responseType: 'blob' })
  return response.data
}

export async function previewKaprodiStudentImport(file) {
  const form = new FormData()
  form.append('file', file)
  const response = await api.post('/api/kaprodi/students/import-excel/preview', form)
  return response.data
}

export async function importKaprodiStudents(file) {
  const form = new FormData()
  form.append('file', file)
  const response = await api.post('/api/kaprodi/students/import-excel', form)
  return response.data
}

export async function updateKaprodiStudent(studentId, payload) {
  const response = await api.put(`/api/kaprodi/students/${studentId}`, payload)
  return response.data
}

export async function resetKaprodiStudentPassword(studentId, payload) {
  const response = await api.post(`/api/kaprodi/students/${studentId}/reset-password`, payload)
  return response.data
}

export async function deleteKaprodiStudent(studentId) {
  const response = await api.delete(`/api/kaprodi/students/${studentId}`)
  return response.data
}

export async function getKaprodiSubmission(submissionId) {
  const response = await api.get(`/api/kaprodi/thesis-submissions/${submissionId}`)
  return response.data
}

export async function rejectKaprodiSubmission(submissionId, notes) {
  const response = await api.patch(`/api/kaprodi/thesis-submissions/${submissionId}/status`, { status: 'ditolak', notes })
  return response.data
}

export async function acceptKaprodiSubmission(submissionId) {
  const response = await api.patch(`/api/kaprodi/thesis-submissions/${submissionId}/status`, { status: 'diterima' })
  return response.data
}

export async function assignKaprodiSupervisors(submissionId, payload) {
  const response = await api.post(`/api/kaprodi/thesis-submissions/${submissionId}/assignments`, payload)
  return response.data
}
