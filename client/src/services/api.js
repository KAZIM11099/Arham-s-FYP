import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const responseData = error.response?.data
    const fieldErrors = responseData?.data?.errors || responseData?.errors

    if (error.response?.status === 401) {
      localStorage.removeItem('token')
      if (window.location.pathname !== '/login') {
        window.location.assign('/login')
      }
    }

    if (Array.isArray(fieldErrors) && fieldErrors.length > 0) {
      const messages = fieldErrors.map((fieldError) => {
        if (typeof fieldError === 'string') return fieldError
        const message = fieldError.message || 'Invalid value'
        return fieldError.field ? `${fieldError.field}: ${message}` : message
      })
      const serverMessage = responseData?.message
      error.message = serverMessage
        ? `${serverMessage}: ${messages.join('; ')}`
        : messages.join('; ')
    } else if (responseData?.message) {
      error.message = responseData.message
    } else if (!error.response) {
      error.message = 'Unable to reach the server. Check your connection and try again.'
    } else {
      error.message = 'Something went wrong. Please try again.'
    }

    return Promise.reject(error)
  },
)

export default api
