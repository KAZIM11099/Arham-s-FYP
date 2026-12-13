import api from './api'

export async function create(details) {
  const response = await api.post('/complaints', details)
  return response.data.data
}

export async function mine(params = {}) {
  const response = await api.get('/complaints/mine', { params })
  return response.data.data
}
