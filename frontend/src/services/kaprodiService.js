import api from './api.js'

export async function getKaprodiSubmissions() {
  const response = await api.get('/api/kaprodi/thesis-submissions')
  return response.data
}
