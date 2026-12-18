import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { initFromStorage, getToken, getUser, getServer, getBrand, getLogoUrl, login as apiLogin, logout as apiLogout, onAuthExpired, getProfile } from './api'
import { ensureAuth as ensureChecadorAuth } from './checador-api'
import { resetPushState, unregisterCurrentPush } from './useNotifications'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [isLoading, setIsLoading] = useState(true)
  const [token, setToken] = useState(null)
  const [user, setUser] = useState(null)
  const [server, setServer] = useState('')
  const [brand, setBrand] = useState('')
  const [logoUrl, setLogoUrl] = useState('')
  const [signature, setSignature] = useState('')
  const [signatureHtml, setSignatureHtml] = useState('')
  const [appPermissions, setAppPermissions] = useState('')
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
    setSignature('')
    setSignatureHtml('')
    setAppPermissions('')
    loggingOutRef.current = false
  }, [])

  useEffect(() => {
    onAuthExpired(doLogout)
  }, [doLogout])

  useEffect(() => {
    ;(async () => {
      try {
        // Limpiar sesión si la versión de la app cambió (evita tokens viejos)
        try {
          const asMod = await import('@react-native-async-storage/async-storage')
          const AsyncStorage = asMod.default || asMod
          const lastVer = await AsyncStorage.getItem('app_version')
          if (lastVer !== '2.0.0') {
            // Borrar todo el storage para empezar limpio
            await AsyncStorage.clear()
            // También borrar SecureStore
            try {
              const ssMod = await import('expo-secure-store')
              const ss = ssMod.default || ssMod
              const keys = ['mip_auth_token', 'mip_server_url', 'mip_user_email', 'mip_user_pass', 'mip_brand_name', 'mip_logo_url', 'klix_auth_token', 'klix_server_url', 'klix_user_email', 'klix_user_pass']
              for (const k of keys) { try { await ss.deleteItemAsync(k) } catch {} }
            } catch {}
          }
          await AsyncStorage.setItem('app_version', '2.0.0')
        } catch (e) { console.warn('Version clear error:', e?.message) }
        await initFromStorage()
        const t = getToken()
        setToken(t || null)
        setUser(getUser() || null)
        setServer(getServer() || '')
        setBrand(getBrand() || '')
        setLogoUrl(getLogoUrl() || '')
        // Cargar firma del perfil (webmail) al restaurar la sesión
        if (t) {
          try { await loadProfile() } catch {}
          // Decodificar appPermissions del JWT para filtrar pestañas segun los checks del servidor.
          try {
            const payload = t.split('.')[1]
            const decoded = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
            if (decoded.appPermissions) setAppPermissions(String(decoded.appPermissions))
          } catch {}
        }
      } catch (e) { console.warn('Auth init error:', e?.message) }
      setIsLoading(false)
    })()
  }, [])

  async function loadProfile() {
    try {
      const p = await getProfile()
      if (p) {
        setSignature(p.signature || '')
        setSignatureHtml(p.signatureHtml || '')
      }
    } catch {}
  }

  const login = async (serverUrl, email, password) => {
    resetPushState()
    const data = await apiLogin(serverUrl, email, password)
    setToken(data.token)
    setUser(email)
    setServer(serverUrl)
    setBrand(data.brand || '')
    setLogoUrl(data.logoUrl || '')
    if (data.appPermissions) setAppPermissions(String(data.appPermissions))
    // SSO checador: si el servidor devolvió un token del checador, lo guardamos
    // para que la pestaña del checador nunca pida contraseña.
    if (data.checadorToken) {
      try {
        const { saveToStorage } = await import('./checador-api')
        await saveToStorage(data.checadorToken, data.checadorServer || 'https://checador.mipremiumx.com', email)
      } catch {}
    }
    // Cargar firma del mail (perfil) para mostrarla en Ajustes y usarla en la app.
    await loadProfile()
    // Pre-autentica el checador en segundo plano (ya quedó con token).
    ensureChecadorAuth().catch(() => {})
    return data
  }

  const logout = async () => {
    await doLogout()
  }

  const updateSignature = (newSig, newHtml) => {
    setSignature(newSig || '')
    if (newHtml !== undefined) setSignatureHtml(newHtml || '')
  }

  return (
    <AuthContext.Provider value={{ isLoading, token, user, server, brand, logoUrl, signature, signatureHtml, appPermissions, login, logout, loadProfile, updateSignature }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}

export function useSignature() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useSignature must be used within AuthProvider')
  return { signature: ctx.signature, signatureHtml: ctx.signatureHtml, refreshSignature: ctx.loadProfile, updateSignature: ctx.updateSignature }
}
