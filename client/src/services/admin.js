import api from './api'

async function get(path, params) {
  const response = await api.get(path, { params })
  return response.data.data
}

async function patch(path, data) {
  const response = await api.patch(path, data)
  return response.data.data
}

export function getStats() {
  return get('/admin/stats')
}

export function getAdminBadges() {
  return get('/admin/badges')
}

export function pingAdmin() {
  return get('/admin/ping')
}

export function getCharts(params = {}) {
  return get('/admin/stats/charts', params)
}

export function listTransactions(params = {}) {
  return get('/admin/transactions', params)
}

export function getTransaction(id) {
  return get(`/admin/transactions/${id}`)
}

export function decideTransaction(id, data) {
  return patch(`/admin/transactions/${id}`, data)
}

export function listUsers(params = {}) {
  return get('/admin/users', params)
}

export function getUser(id) {
  return get(`/admin/users/${id}`)
}

export function updateUserStatus(id, data) {
  return patch(`/admin/users/${id}/status`, data)
}

export function listComplaints(params = {}) {
  return get('/admin/complaints', params)
}

export function decideComplaint(id, data) {
  return patch(`/admin/complaints/${id}`, data)
}

export function listReviews(params = {}) {
  return get('/admin/reviews', params)
}

export async function hideReview(id) {
  const response = await api.patch(`/admin/reviews/${id}/hide`)
  return response.data.data
}

export function getFraudConfig() {
  return get('/admin/fraud-config')
}

export function getAiLabels() {
  return get('/admin/ai/labels')
}

export function startAiRetrain(data) {
  return api.post('/admin/ai/retrain', data).then((response) => response.data.data)
}

export function getAiRetrainStatus() {
  return get('/admin/ai/retrain/status')
}

export function getAiModels() {
  return get('/admin/ai/models')
}

export function promoteAiModel(version) {
  return api.post('/admin/ai/promote', { version }).then((response) => response.data.data)
}

export function rollbackAiModel() {
  return api.post('/admin/ai/rollback').then((response) => response.data.data)
}

export function getAiModelEvents() {
  return get('/admin/ai/events')
}

export async function recalculateAllTrust() {
  const response = await api.post('/admin/trust/recalculate-all')
  return response.data.data
}

export async function recalculateUserTrust(userId) {
  const response = await api.post(`/admin/trust/recalculate/${userId}`)
  return response.data.data
}
