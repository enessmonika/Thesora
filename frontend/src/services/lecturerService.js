import api from './api.js'

export async function getStudentLecturers() {
  const response = await api.get('/api/mahasiswa/lecturers')
  return response.data
}

export async function getRegisteredLecturersForStudent() {
  const response = await api.get('/api/mahasiswa/lecturers/registered')
  return response.data
}

export async function registerSupervisors(payload) {
  const response = await api.post('/api/mahasiswa/supervisor-registrations', payload)
  return response.data
}

export async function getMySupervisorAssignment() {
  const response = await api.get('/api/mahasiswa/supervisor-assignment')
  return response.data
}

export async function getMySupervisorSelection() {
  const response = await api.get('/api/mahasiswa/supervisor-selection')
  return response.data
}


export async function getKaprodiLecturers() {
  const response = await api.get('/api/kaprodi/lecturers')
  return response.data
}

export async function createKaprodiLecturer(payload) {
  const response = await api.post('/api/kaprodi/lecturers', payload)
  return response.data
}

export async function updateKaprodiLecturer(id, payload) {
  const response = await api.put(`/api/kaprodi/lecturers/${id}`, payload)
  return response.data
}

export async function getKaprodiLecturerMonitoring() {
  const response = await api.get('/api/kaprodi/lecturers/monitoring/summary')
  return response.data
}

export async function getKaprodiLecturerImportTemplate() {
  const response = await api.get('/api/kaprodi/lecturers/import-template', { responseType: 'blob' })
  return response.data
}

export async function previewKaprodiLecturerImport(file) {
  const form = new FormData()
  form.append('file', file)
  const response = await api.post('/api/kaprodi/lecturers/import-excel/preview', form)
  return response.data
}

export async function importKaprodiLecturers(file) {
  const form = new FormData()
  form.append('file', file)
  const response = await api.post('/api/kaprodi/lecturers/import-excel', form)
  return response.data
}

export async function previewSimulationLecturers() {
  const response = await api.get('/api/kaprodi/lecturers/simulation/preview')
  return response.data
}

export async function deleteSimulationLecturers() {
  const response = await api.delete('/api/kaprodi/lecturers/simulation')
  return response.data
}

export async function deleteKaprodiLecturer(id) {
  const response = await api.delete(`/api/kaprodi/lecturers/${id}`)
  return response.data
}