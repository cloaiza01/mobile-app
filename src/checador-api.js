import * as SecureStore from 'expo-secure-store'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { getUser as getMailUser, loadUserPassword, getToken as getMailToken, getServer as getMailServer } from './api'

export const CHECADOR_SERVER = 'https://checador.mipremiumx.com'

const STORAGE_KEY_TOKEN = 'klix_auth_token'
const STORAGE_KEY_SERVER = 'klix_server_url'
const STORAGE_KEY_USER = 'klix_user_email'
const STORAGE_KEY_PASS = 'klix_user_pass'

let cachedToken = null
let cachedServer = null
let cachedUser = null
let _onAuthExpired = null

export function onAuthExpired(cb) { _onAuthExpired = cb }

export async function initFromStorage() {
  try {
    cachedToken = await SecureStore.getItemAsync(STORAGE_KEY_TOKEN)
    cachedServer = await SecureStore.getItemAsync(STORAGE_KEY_SERVER)
    cachedUser = await SecureStore.getItemAsync(STORAGE_KEY_USER)
    if (cachedToken) return
  } catch {}
  try {
    cachedToken = await AsyncStorage.getItem(STORAGE_KEY_TOKEN)
    cachedServer = await AsyncStorage.getItem(STORAGE_KEY_SERVER)
    cachedUser = await AsyncStorage.getItem(STORAGE_KEY_USER)
  } catch {}
}

export function getToken() { return cachedToken }
export function getServer() { return cachedServer || '' }
export function getUser() { return cachedUser }

export async function saveToStorage(token, server, user) {
  if (token !== undefined) cachedToken = token
  if (server !== undefined) cachedServer = server
  if (user !== undefined) cachedUser = user
  try {
    if (token !== undefined) await SecureStore.setItemAsync(STORAGE_KEY_TOKEN, token || '')
    if (server !== undefined) await SecureStore.setItemAsync(STORAGE_KEY_SERVER, server || '')
    if (user !== undefined) await SecureStore.setItemAsync(STORAGE_KEY_USER, user || '')
  } catch {}
  try {
    if (token !== undefined) await AsyncStorage.setItem(STORAGE_KEY_TOKEN, token || '')
    if (server !== undefined) await AsyncStorage.setItem(STORAGE_KEY_SERVER, server || '')
    if (user !== undefined) await AsyncStorage.setItem(STORAGE_KEY_USER, user || '')
  } catch {}
}

export async function login(server, user, password) {
  const url = `${server.replace(/\/+$/, '')}/api/mobile/login`
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user, password })
  })
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Error de autenticación') }
  const data = await res.json()
  await saveToStorage(data.token, server, user)
  return data
}

export async function logout() {
  try { await unregisterPushToken() } catch {}
  cachedToken = null; cachedServer = null; cachedUser = null
  try { await SecureStore.deleteItemAsync(STORAGE_KEY_TOKEN) } catch {}
  try { await SecureStore.deleteItemAsync(STORAGE_KEY_SERVER) } catch {}
  try { await SecureStore.deleteItemAsync(STORAGE_KEY_USER) } catch {}
  try { await AsyncStorage.removeItem(STORAGE_KEY_TOKEN) } catch {}
  try { await AsyncStorage.removeItem(STORAGE_KEY_SERVER) } catch {}
  try { await AsyncStorage.removeItem(STORAGE_KEY_USER) } catch {}
}

/** Borra solo el token (para re-loguear sin tocar la sesión de correo). */
export async function clearSession() {
  cachedToken = null
  try { await SecureStore.deleteItemAsync(STORAGE_KEY_TOKEN) } catch {}
  try { await AsyncStorage.removeItem(STORAGE_KEY_TOKEN) } catch {}
}

async function savePassword(pass) {
  if (!pass) return
  try { await SecureStore.setItemAsync(STORAGE_KEY_PASS, pass) } catch {}
  try { await AsyncStorage.setItem(STORAGE_KEY_PASS, pass) } catch {}
}

async function loadPassword() {
  try { const p = await SecureStore.getItemAsync(STORAGE_KEY_PASS); if (p) return p } catch {}
  try { return await AsyncStorage.getItem(STORAGE_KEY_PASS) } catch {}
  return null
}

/**
 * Asegura sesión contra checador.mipremiumx.com.
 * Orden de credenciales:
 *   1. contraseña propia del checador ya guardada (klix_user_pass)
 *   2. contraseña del correo (SecureStore/AsyncStorage mip_user_pass)
 * Si ninguna es aceptada por el checador se lanza NO_PASSWORD para que la
 * pantalla pida UNA sola vez y quede guardada (a partir de ahí es automático).
 * Lanza:
 *   'NO_SESSION'  -> no hay sesión de correo en la app
 *   'NO_PASSWORD' -> no hay contraseña válida guardada
 */
export async function ensureAuth() {
  await initFromStorage()
  if (cachedToken) return true
  const user = getMailUser()
  if (!user) throw new Error('NO_SESSION')

  // SSO: el correo es la identidad principal. Pedimos al servidor de correo un
  // token del checador firmado con el secreto del checador: así el checador
  // NUNCA pide contraseña (ni siquiera la primera vez).
  const mailToken = getMailToken()
  const mailServer = getMailServer()
  if (mailToken) {
    try {
      const base = (mailServer || '').replace(/\/+$/, '')
      const res = await fetch(`${base}/api/mobile/checador-token`, {
        headers: { 'Authorization': `Bearer ${mailToken}` },
      })
      if (res.ok) {
        const data = await res.json()
        if (data && data.token) {
          await saveToStorage(data.token, data.server || CHECADOR_SERVER, user)
          return true
        }
      }
    } catch {}
  }

  const tries = []
  const checPass = await loadPassword()
  if (checPass) tries.push(checPass)
  const mailPass = (await loadUserPassword()) || ''
  if (mailPass && mailPass !== checPass) tries.push(mailPass)

  for (const pass of tries) {
    try {
      await login(CHECADOR_SERVER, user, pass)
      return true
    } catch (e) {
      if (/incorrect|contrase|autenticaci|credencial/i.test((e && e.message) || '')) continue
      throw e
    }
  }
  throw new Error('NO_PASSWORD')
}

/** Login explícito con contraseña dada por el usuario (fallback). */
export async function loginWithPassword(password) {
  const user = getMailUser()
  if (!user) throw new Error('NO_SESSION')
  const data = await login(CHECADOR_SERVER, user, password)
  await savePassword(password)
  return data
}

async function api(path, options = {}) {
  const token = cachedToken
  if (!token) throw new Error('No autenticado')
  const server = cachedServer
  if (!server) throw new Error('Servidor no configurado')
  const url = `${server.replace(/\/+$/, '')}${path.startsWith('/') ? path : '/' + path}`
  let lastErr
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise(r => setTimeout(r, Math.pow(2, attempt) * 1000))
    try {
      const res = await fetch(url, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
          ...options.headers
        }
      })
      if (res.status === 401) {
        if (_onAuthExpired) _onAuthExpired()
        throw new Error('Sesión expirada')
      }
      if (!res.ok) {
        const e = await res.json().catch(() => ({}))
        throw new Error(e.error || `Error ${res.status}`)
      }
      return res.json()
    } catch (e) {
      lastErr = e
      if (e.message === 'Sesión expirada') throw e
    }
  }
  throw lastErr || new Error('Error de conexión')
}

export function getStatus() { return api('/api/attendance/status') }
export function doCheckin(data = {}) { return api('/api/attendance/checkin', { method: 'POST', body: JSON.stringify(data) }) }
export function getHistory(days = 7) { return api(`/api/attendance/history?days=${days}`) }
export function getWeeklyReport() { return api('/api/attendance/weekly') }
/**
 * Histórico real de ponches del empleado (no existe GET /history en el servidor).
 * Usa /employee-events que devuelve cada checkin con formattedTime/formattedDate.
 */
export function getEmployeeEvents(dateFrom, dateTo) {
  const email = cachedUser || ''
  return api(`/api/attendance/employee-events?email=${encodeURIComponent(email)}&dateFrom=${dateFrom}&dateTo=${dateTo}`)
}
export function getCatalogs() { return api('/api/attendance/catalogs') }
export function getDashboard(date) { return api(`/api/attendance/dashboard?dateFrom=${date}&dateTo=${date}`) }
export function getReport(from, to) { return api(`/api/attendance/report?dateFrom=${from}&dateTo=${to}`) }
export function sendEmailReport(to, subject, dateFrom, dateTo) {
  return api('/api/attendance/email-report', {
    method: 'POST',
    body: JSON.stringify({ to, subject, dateFrom, dateTo })
  })
}
export function getEmployees() { return api('/api/attendance/employees?all=true') }
export function addEmployee(data) { return api('/api/attendance/employees', { method: 'POST', body: JSON.stringify(data) }) }
export function deleteEmployee(email) { return api(`/api/attendance/employees/${encodeURIComponent(email)}`, { method: 'DELETE' }) }

export async function registerPushToken(pushToken) {
  const server = cachedServer
  const token = cachedToken
  if (!server || !token) return
  try {
    await fetch(`${server.replace(/\/+$/, '')}/api/mobile/register-push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ pushToken })
    })
  } catch {}
}

export async function unregisterPushToken() {
  const server = cachedServer
  const token = cachedToken
  if (!server || !token) return
  try {
    const ExpoNotifications = require('expo-notifications')
    const pushToken = (await ExpoNotifications.getExpoPushTokenAsync()).data
    await fetch(`${server.replace(/\/+$/, '')}/api/mobile/unregister-push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ pushToken })
    })
  } catch {}
}
