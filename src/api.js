const STORAGE_KEY_TOKEN = 'mip_auth_token'
const STORAGE_KEY_SERVER = 'mip_server_url'
const STORAGE_KEY_USER = 'mip_user_email'
const STORAGE_KEY_BRAND = 'mip_brand_name'

let cachedToken = null
let cachedServer = null
let cachedUser = null
let cachedBrand = null

let _SecureStore = null
let _AsyncStorage = null

let _onAuthExpired = null

export function onAuthExpired(callback) {
  _onAuthExpired = callback
}

async function _getSecureStore() {
  if (!_SecureStore) {
    try {
      const mod = await import('expo-secure-store')
      _SecureStore = mod.default
    } catch { return null }
  }
  return _SecureStore
}

async function _getAsyncStorage() {
  if (!_AsyncStorage) {
    try {
      const mod = await import('@react-native-async-storage/async-storage')
      _AsyncStorage = mod.default
    } catch { return null }
  }
  return _AsyncStorage
}

export async function initFromStorage() {
  // Try SecureStore first
  try {
    const ss = await _getSecureStore()
    if (ss) {
      cachedToken = await ss.getItemAsync(STORAGE_KEY_TOKEN)
      cachedServer = await ss.getItemAsync(STORAGE_KEY_SERVER)
      cachedUser = await ss.getItemAsync(STORAGE_KEY_USER)
      cachedBrand = await ss.getItemAsync(STORAGE_KEY_BRAND)
      if (cachedToken) return
    }
  } catch (e) { console.warn('SecureStore read error:', e) }
  // Fallback to AsyncStorage
  try {
    const as = await _getAsyncStorage()
    if (as) {
      cachedToken = await as.getItem(STORAGE_KEY_TOKEN)
      cachedServer = await as.getItem(STORAGE_KEY_SERVER)
      cachedUser = await as.getItem(STORAGE_KEY_USER)
      cachedBrand = await as.getItem(STORAGE_KEY_BRAND)
    }
  } catch (e) { console.warn('AsyncStorage read error:', e) }
}

export function getToken() { return cachedToken }
export function getServer() { return cachedServer || '' }
export function getUser() { return cachedUser }
export function getBrand() { return cachedBrand }

async function saveToStorage(token, server, user, brand) {
  if (token !== undefined) cachedToken = token
  if (server !== undefined) cachedServer = server
  if (user !== undefined) cachedUser = user
  if (brand !== undefined) cachedBrand = brand
  // Write to both stores for reliability
  try {
    const ss = await _getSecureStore()
    if (ss) {
      if (token !== undefined) await ss.setItemAsync(STORAGE_KEY_TOKEN, token || '').catch(() => {})
      if (server !== undefined) await ss.setItemAsync(STORAGE_KEY_SERVER, server || '').catch(() => {})
      if (user !== undefined) await ss.setItemAsync(STORAGE_KEY_USER, user || '').catch(() => {})
      if (brand !== undefined) await ss.setItemAsync(STORAGE_KEY_BRAND, brand || '').catch(() => {})
    }
  } catch (e) { console.warn('SecureStore write error:', e) }
  try {
    const as = await _getAsyncStorage()
    if (as) {
      if (token !== undefined) await as.setItem(STORAGE_KEY_TOKEN, token || '').catch(() => {})
      if (server !== undefined) await as.setItem(STORAGE_KEY_SERVER, server || '').catch(() => {})
      if (user !== undefined) await as.setItem(STORAGE_KEY_USER, user || '').catch(() => {})
      if (brand !== undefined) await as.setItem(STORAGE_KEY_BRAND, brand || '').catch(() => {})
    }
  } catch (e) { console.warn('AsyncStorage write error:', e) }
}

export async function login(server, user, password) {
  const url = `${server.replace(/\/+$/, '')}/api/mobile/login`
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user, password }),
  })
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Error de autenticación') }
  const data = await res.json()
  await saveToStorage(data.token, server, user, data.brand || '')
  return data
}

export async function logout() {
  cachedToken = null
  cachedServer = null
  cachedUser = null
  cachedBrand = null
  try {
    const ss = await _getSecureStore()
    if (ss) {
      await ss.deleteItemAsync(STORAGE_KEY_TOKEN).catch(() => {})
      await ss.deleteItemAsync(STORAGE_KEY_SERVER).catch(() => {})
      await ss.deleteItemAsync(STORAGE_KEY_USER).catch(() => {})
      await ss.deleteItemAsync(STORAGE_KEY_BRAND).catch(() => {})
    }
  } catch {}
  try {
    const as = await _getAsyncStorage()
    if (as) {
      await as.removeItem(STORAGE_KEY_TOKEN).catch(() => {})
      await as.removeItem(STORAGE_KEY_SERVER).catch(() => {})
      await as.removeItem(STORAGE_KEY_USER).catch(() => {})
      await as.removeItem(STORAGE_KEY_BRAND).catch(() => {})
    }
  } catch {}
}

async function api(path, options = {}) {
  const token = cachedToken
  if (!token) throw new Error('No autenticado')
  const server = cachedServer
  if (!server) throw new Error('Servidor no configurado')
  const url = `${server.replace(/\/+$/, '')}${path.startsWith('/') ? path : '/' + path}`
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
      ...options.headers,
    },
  })
  if (res.status === 401) {
    if (_onAuthExpired) _onAuthExpired()
    throw new Error('Sesión expirada')
  }
  if (!res.ok) { try { const e = await res.json(); throw new Error(e.error || `Error ${res.status}`) } catch (e) { if (e.message.startsWith('Error') || e.message.includes('expir')) throw e; throw new Error(`Error ${res.status}`) } }
  return res.json()
}

export function getEmails(page = 1) {
  return api(`/api/mailbox/inbox?email=${encodeURIComponent(cachedUser || '')}&page=${page}&limit=50`)
}

export function getSentEmails(page = 1) {
  return api(`/api/mailbox/sent?email=${encodeURIComponent(cachedUser || '')}&page=${page}&limit=50`)
}

export function getStarredEmails(page = 1) {
  return api(`/api/mailbox/starred?email=${encodeURIComponent(cachedUser || '')}&page=${page}&limit=50`)
}

export function getArchivedEmails(page = 1) {
  return api(`/api/mailbox/archived?email=${encodeURIComponent(cachedUser || '')}&page=${page}&limit=50`)
}

export function getTrashEmails(page = 1) {
  return api(`/api/mailbox/trash?email=${encodeURIComponent(cachedUser || '')}&page=${page}&limit=50`)
}

export function getSpamEmails(page = 1) {
  return api(`/api/mailbox/spam?email=${encodeURIComponent(cachedUser || '')}&page=${page}&limit=50`)
}

export function restoreEmail(id) {
  return api(`/api/mailbox/${id}/restore`, { method: 'POST' })
}

export function deleteEmail(id) {
  return api(`/api/mailbox/${id}`, { method: 'DELETE' })
}

export function getEmailDetail(id) {
  return api(`/api/mailbox/${id}`)
}

export function sendEmail(from, to, subject, html, text, bcc) {
  return api('/api/mailbox/send', {
    method: 'POST',
    body: JSON.stringify({ from, to, subject, html, text, bcc }),
  })
}

export function emptyTrash(email) {
  return api('/api/mailbox/trash/empty', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

export function markRead(id) {
  return api(`/api/mailbox/${id}/read`, { method: 'POST' })
}

export function toggleStar(id) {
  return api(`/api/mailbox/${id}/star`, { method: 'POST' })
}

export function trashEmail(id) {
  return api(`/api/mailbox/${id}/trash`, { method: 'POST' })
}

export function getCalendarEvents(start, end) {
  return api(`/api/calendar?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`)
}

export function createCalendarEvent(event) {
  return api('/api/calendar', {
    method: 'POST',
    body: JSON.stringify(event),
  })
}

export function updateCalendarEvent(id, data) {
  return api(`/api/calendar/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  })
}

export function deleteCalendarEvent(id) {
  return api(`/api/calendar/${id}`, { method: 'DELETE' })
}

export function getContacts(query = '', group = '') {
  let path = '/api/contacts'
  const params = []
  if (query) params.push('query=' + encodeURIComponent(query))
  if (group) params.push('group=' + encodeURIComponent(group))
  if (params.length) path += '?' + params.join('&')
  return api(path)
}

export function getContactDetail(id) {
  return api(`/api/contacts/${id}`)
}

export function createContact(contact) {
  return api('/api/contacts', { method: 'POST', body: JSON.stringify(contact) })
}

export function updateContact(id, data) {
  return api(`/api/contacts/${id}`, { method: 'PUT', body: JSON.stringify(data) })
}

export function deleteContact(id) {
  return api(`/api/contacts/${id}`, { method: 'DELETE' })
}

export function getContactGroups() {
  return api('/api/contacts/groups')
}

export function importContacts(contacts) {
  return api('/api/contacts/import', { method: 'POST', body: JSON.stringify({ contacts }) })
}

export function registerPushToken(pushToken) {
  return api('/api/mobile/register-push', {
    method: 'POST',
    body: JSON.stringify({ pushToken }),
  })
}

export function unregisterPushToken(pushToken) {
  return api('/api/mobile/unregister-push', {
    method: 'POST',
    body: JSON.stringify({ pushToken }),
  })
}
