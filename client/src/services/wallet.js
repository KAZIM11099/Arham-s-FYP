import api from './api'

export async function balance() {
  const response = await api.get('/wallet')
  return response.data.data
}

export async function topUp(amount) {
  const response = await api.post('/wallet/topup', { amount })
  return response.data.data
}

export async function topUps(params = {}) {
  const response = await api.get('/wallet/topups', { params })
  return response.data.data
}
