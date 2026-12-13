import api from './api'

export async function create(details) {
  const response = await api.post('/reviews', details)
  return response.data.data
}

export async function received(userId, params = {}) {
  const response = await api.get(`/reviews/user/${userId}`, { params })
  return response.data.data
}

export async function mine(params = {}) {
  const response = await api.get('/reviews/mine', { params })
  return response.data.data
}
