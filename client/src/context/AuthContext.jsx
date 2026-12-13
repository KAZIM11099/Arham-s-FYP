import { useCallback, useEffect, useMemo, useState } from 'react'
import AuthContext from './authContextValue'
import * as authService from '../services/auth'
import { me } from '../services/users'
import { connectSocket, disconnectSocket } from '../services/socket'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [token, setToken] = useState(() => localStorage.getItem('token'))
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('token')))

  const refreshUser = useCallback(async () => {
    const currentUser = await me()
    setUser(currentUser)
    return currentUser
  }, [])

  useEffect(() => {
    if (token) connectSocket(token)
    else disconnectSocket()
  }, [token])

  useEffect(() => {
    let active = true

    if (!token) return () => {
      active = false
    }

    me()
      .then((currentUser) => {
        if (active) setUser(currentUser)
      })
      .catch(() => {
        if (active) setUser(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [token])

  const saveSession = useCallback((session) => {
    localStorage.setItem('token', session.token)
    setToken(session.token)
    setUser(session.user)
    return session.user
  }, [])

  const login = useCallback(async (credentials) => {
    const session = await authService.login(credentials)
    return saveSession(session)
  }, [saveSession])

  const register = useCallback(async (details) => {
    const session = await authService.register(details)
    return saveSession(session)
  }, [saveSession])

  const logout = useCallback(() => {
    disconnectSocket()
    localStorage.removeItem('token')
    setToken(null)
    setUser(null)
    setLoading(false)
  }, [])

  const value = useMemo(() => ({
    user,
    token,
    loading,
    login,
    register,
    logout,
    refreshUser,
  }), [user, token, loading, login, register, logout, refreshUser])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
