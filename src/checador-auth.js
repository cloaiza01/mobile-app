import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { initFromStorage, getToken, getUser, getServer, login as apiLogin, logout as apiLogout, onAuthExpired } from './api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [isLoading, setIsLoading] = useState(true)
  const [token, setToken] = useState(null)
  const [user, setUser] = useState(null)
  const [server, setServer] = useState('')
  const loggingOutRef = React.useRef(false)

  const doLogout = useCallback(async () => {
    if (loggingOutRef.current) return
    loggingOutRef.current = true
    onAuthExpired(null)
    try { await apiLogout() } catch {}
    setToken(null)
    setUser(null)
    setServer('')
    loggingOutRef.current = false
  }, [])

  useEffect(() => { onAuthExpired(doLogout) }, [doLogout])

  useEffect(() => {
    ;(async () => {
      await initFromStorage()
      setToken(getToken() || null)
      setUser(getUser() || null)
      setServer(getServer() || '')
      setIsLoading(false)
    })()
  }, [])

  const login = async (serverUrl, email, password) => {
    const data = await apiLogin(serverUrl, email, password)
    setToken(data.token)
    setUser(email)
    setServer(serverUrl)
    return data
  }

  return (
    <AuthContext.Provider value={{ isLoading, token, user, server, login, logout: doLogout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
