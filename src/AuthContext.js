import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { initFromStorage, getToken, getUser, getServer, getBrand, getLogoUrl, login as apiLogin, logout as apiLogout, onAuthExpired } from './api'
import { resetPushState, unregisterCurrentPush } from './useNotifications'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [isLoading, setIsLoading] = useState(true)
  const [token, setToken] = useState(null)
  const [user, setUser] = useState(null)
  const [server, setServer] = useState('')
  const [brand, setBrand] = useState('')
  const [logoUrl, setLogoUrl] = useState('')
  const loggingOutRef = React.useRef(false)

  const doLogout = useCallback(async () => {
    if (loggingOutRef.current) return
    loggingOutRef.current = true
    onAuthExpired(null)
    try {
      await unregisterCurrentPush()
    } catch {}
    await apiLogout()
    resetPushState()
    setToken(null)
    setUser(null)
    setServer('')
    setBrand('')
    setLogoUrl('')
    loggingOutRef.current = false
  }, [])

  useEffect(() => {
    onAuthExpired(doLogout)
  }, [doLogout])

  useEffect(() => {
    ;(async () => {
      await initFromStorage()
      const t = getToken()
      setToken(t || null)
      setUser(getUser() || null)
      setServer(getServer() || '')
      setBrand(getBrand() || '')
      setLogoUrl(getLogoUrl() || '')
      setIsLoading(false)
    })()
  }, [])

  const login = async (serverUrl, email, password) => {
    resetPushState()
    const data = await apiLogin(serverUrl, email, password)
    setToken(data.token)
    setUser(email)
    setServer(serverUrl)
    setBrand(data.brand || '')
    setLogoUrl(data.logoUrl || '')
    return data
  }

  const logout = async () => {
    await doLogout()
  }

  return (
    <AuthContext.Provider value={{ isLoading, token, user, server, brand, logoUrl, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
