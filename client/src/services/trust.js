import api from './api'

export async function me() {
  const response = await api.get('/trust/me')
  return response.data.data
}

export async function history(params = {}) {
  const response = await api.get('/trust/me/history', { params })
  return response.data.data
}

export async function levels() {
  const response = await api.get('/trust/levels')
  return response.data.data
}
