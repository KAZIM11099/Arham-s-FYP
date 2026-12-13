import api from './api'

export async function create(details) {
  const response = await api.post('/transactions', details)
  return response.data.data
}

export async function list(params = {}) {
  const response = await api.get('/transactions', { params })
  return response.data.data
}

export async function getById(id) {
  const response = await api.get(`/transactions/${id}`)
  return response.data.data
}

export async function verifyOtp(id, code) {
  const response = await api.post(`/transactions/${id}/verify-otp`, { code })
  return response.data.data
}

export async function cancelTransaction(id) {
  const response = await api.post(`/transactions/${id}/cancel`)
  return response.data.data
}
