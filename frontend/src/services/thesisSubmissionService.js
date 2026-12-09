import api from './api.js'

export async function getMySubmissions() {
  const response = await api.get('/api/thesis-submissions/my')
  return response.data
}

export async function createSubmission(payload) {
  const response = await api.post('/api/thesis-submissions', payload)
  return response.data
}
