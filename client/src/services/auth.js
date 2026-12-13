import api from './api'
import { getDeviceId } from '../utils/device'

export async function register(details) {
  const response = await api.post('/auth/register', {
    ...details,
    deviceId: getDeviceId(),
  })
  return response.data.data
}

export async function login(credentials) {
  const response = await api.post('/auth/login', {
    ...credentials,
    deviceId: getDeviceId(),
  })
  return response.data.data
}
