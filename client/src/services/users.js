import api from './api'

export async function me() {
  const response = await api.get('/users/me')
  return response.data.data
}

export async function updateMe(details) {
  const response = await api.patch('/users/me', details)
  return response.data.data
}

export async function changePassword(details) {
  const response = await api.patch('/users/me/password', details)
  return response.data.data
}

export async function search(query, config = {}) {
  const response = await api.get('/users/search', {
    ...config,
    params: { q: query },
  })
  return response.data.data
}

export async function publicProfile(id) {
  const response = await api.get(`/users/${id}/public`)
  return response.data.data
}
