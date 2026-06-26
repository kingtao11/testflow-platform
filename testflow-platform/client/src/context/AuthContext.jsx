import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { authAPI } from '../api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  const fetchUser = useCallback(async () => {
    const token = localStorage.getItem('testflow_token')
    if (!token) {
      setLoading(false)
      return
    }
    try {
      const { data: res } = await authAPI.getMe()
      setUser(res.data)
    } catch {
      localStorage.removeItem('testflow_token')
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchUser()
  }, [fetchUser])

  const login = async (credentials) => {
    const { data: res } = await authAPI.login(credentials)
    const token = res.data.token
    const user = res.data.user
    localStorage.setItem('testflow_token', token)
    setUser(user)
    return res.data
  }

  const logout = () => {
    localStorage.removeItem('testflow_token')
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
