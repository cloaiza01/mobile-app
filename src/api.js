import * as FileSystem from 'expo-file-system/legacy'

const STORAGE_KEY_TOKEN = 'mip_auth_token'
const STORAGE_KEY_SERVER = 'mip_server_url'
const STORAGE_KEY_USER = 'mip_user_email'
const STORAGE_KEY_PASS = 'mip_user_pass'
const STORAGE_KEY_BRAND = 'mip_brand_name'
const STORAGE_KEY_LOGO = 'mip_logo_url'

let cachedToken = null
let cachedServer = null
let cachedUser = null
let cachedBrand = null
let cachedLogoUrl = null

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
      _SecureStore = mod.default || mod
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
      cachedLogoUrl = await ss.getItemAsync(STORAGE_KEY_LOGO)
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
      cachedLogoUrl = await as.getItem(STORAGE_KEY_LOGO)
    }
  } catch (e) { console.warn('AsyncStorage read error:', e) }
}

export function getToken() { return cachedToken }
export function getServer() { return cachedServer || '' }
export function getUser() { return cachedUser }
export function getUserPassword() {
  try { const ss = _SecureStore; if (ss) return null } catch {}
  return null
}
export function getBrand() { return cachedBrand }
export function getLogoUrl() { return cachedLogoUrl }

async function saveUserPassword(pass) {
  if (!pass) return
  // Se guarda en AMBOS almacenes: si un dispositivo no tiene SecureStore
  // disponible seguimos pudiendo reutilizarla para el checador.
  try {
    const ss = await _getSecureStore()
    if (ss) await ss.setItemAsync(STORAGE_KEY_PASS, pass)
  } catch {}
  try {
    const as = await _getAsyncStorage()
    if (as) await as.setItem(STORAGE_KEY_PASS, pass)
  } catch {}
}

export async function loadUserPassword() {
  try {
    const ss = await _getSecureStore()
    if (ss) {
      const p = await ss.getItemAsync(STORAGE_KEY_PASS)
      if (p) return p
    }
  } catch {}
  try {
    const as = await _getAsyncStorage()
    if (as) {
      const p = await as.getItem(STORAGE_KEY_PASS)
      if (p) return p
    }
  } catch {}
  return null
}

async function saveToStorage(token, server, user, brand, logoUrl) {
  if (token !== undefined) cachedToken = token
  if (server !== undefined) cachedServer = server
  if (user !== undefined) cachedUser = user
  if (brand !== undefined) cachedBrand = brand
  if (logoUrl !== undefined) cachedLogoUrl = logoUrl
  // Write to both stores for reliability
  try {
    const ss = await _getSecureStore()
    if (ss) {
      if (token !== undefined) await ss.setItemAsync(STORAGE_KEY_TOKEN, token || '').catch(() => {})
      if (server !== undefined) await ss.setItemAsync(STORAGE_KEY_SERVER, server || '').catch(() => {})
      if (user !== undefined) await ss.setItemAsync(STORAGE_KEY_USER, user || '').catch(() => {})
      if (brand !== undefined) await ss.setItemAsync(STORAGE_KEY_BRAND, brand || '').catch(() => {})
      if (logoUrl !== undefined) await ss.setItemAsync(STORAGE_KEY_LOGO, logoUrl || '').catch(() => {})
    }
  } catch (e) { console.warn('SecureStore write error:', e) }
  try {
    const as = await _getAsyncStorage()
    if (as) {
      if (token !== undefined) await as.setItem(STORAGE_KEY_TOKEN, token || '').catch(() => {})
      if (server !== undefined) await as.setItem(STORAGE_KEY_SERVER, server || '').catch(() => {})
      if (user !== undefined) await as.setItem(STORAGE_KEY_USER, user || '').catch(() => {})
      if (brand !== undefined) await as.setItem(STORAGE_KEY_BRAND, brand || '').catch(() => {})
      if (logoUrl !== undefined) await as.setItem(STORAGE_KEY_LOGO, logoUrl || '').catch(() => {})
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
  await saveToStorage(data.token, server, data.user || user, data.brand || '', data.logoUrl || '')
  await saveUserPassword(password)
  return data
}

export async function logout() {
  cachedToken = null
  cachedServer = null
  cachedUser = null
  cachedBrand = null
  cachedLogoUrl = null
  try {
    const ss = await _getSecureStore()
    if (ss) {
      await ss.deleteItemAsync(STORAGE_KEY_TOKEN).catch(() => {})
      await ss.deleteItemAsync(STORAGE_KEY_SERVER).catch(() => {})
      await ss.deleteItemAsync(STORAGE_KEY_USER).catch(() => {})
      await ss.deleteItemAsync(STORAGE_KEY_PASS).catch(() => {})
      await ss.deleteItemAsync(STORAGE_KEY_BRAND).catch(() => {})
      await ss.deleteItemAsync(STORAGE_KEY_LOGO).catch(() => {})
    }
  } catch {}
  try {
    const as = await _getAsyncStorage()
    if (as) {
      await as.removeItem(STORAGE_KEY_TOKEN).catch(() => {})
      await as.removeItem(STORAGE_KEY_SERVER).catch(() => {})
      await as.removeItem(STORAGE_KEY_USER).catch(() => {})
      await as.removeItem(STORAGE_KEY_PASS).catch(() => {})
      await as.removeItem(STORAGE_KEY_BRAND).catch(() => {})
      await as.removeItem(STORAGE_KEY_LOGO).catch(() => {})
    }
  } catch {}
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
          ...options.headers,
        },
      })
      if (res.status === 401) {
        if (_onAuthExpired && !url.includes('/nextcloud/')) _onAuthExpired()
        throw new Error('Sesión expirada')
      }
      if (!res.ok) { try { const e = await res.json(); throw new Error(e.error || `Error ${res.status}`) } catch (e) { if (e.message.startsWith('Error') || e.message.includes('expir')) throw e; throw new Error(`Error ${res.status}`) } }
      return res.json()
    } catch (e) {
      lastErr = e
      if (e.message === 'Sesión expirada') throw e
      // Network errors (DNS, timeout) — retry
      console.warn(`API attempt ${attempt + 1} failed:`, e.message)
    }
  }
  throw lastErr || new Error('Error de conexión')
}

export function sendEmail(from, to, subject, html, text, bcc, attachments, cc, inReplyTo, references, replyTo, threadId) {
  const payload = (typeof from === 'object' && from !== null)
    ? from
    : { from, to, subject, html, text, bcc, attachments, cc, inReplyTo, references, replyTo, threadId }
  return api('/api/mailbox/send', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

function filterParams(filters = {}) {
  let q = ''
  if (filters.read === 'read' || filters.read === 'unread') q += `&read=${filters.read}`
  if (filters.dateFrom) q += `&dateFrom=${encodeURIComponent(filters.dateFrom)}`
  if (filters.dateTo) q += `&dateTo=${encodeURIComponent(filters.dateTo)}`
  if (filters.search) q += `&search=${encodeURIComponent(filters.search)}`
  return q
}

// group=1 = paginación por CONVERSACIÓN (igual que el webmail): una fila por
// hilo con sus respuestas, no un correo por cada respuesta.
export function getEmails(page = 1, filters = {}) {
  return api(`/api/mailbox/inbox?email=${encodeURIComponent(cachedUser || '')}&page=${page}&limit=50&group=1${filterParams(filters)}`)
}

export function getSentEmails(page = 1, filters = {}) {
  return api(`/api/mailbox/sent?email=${encodeURIComponent(cachedUser || '')}&page=${page}&limit=50&group=1${filterParams(filters)}`)
}

export function getStarredEmails(page = 1, filters = {}) {
  return api(`/api/mailbox/starred?email=${encodeURIComponent(cachedUser || '')}&page=${page}&limit=50&group=1${filterParams(filters)}`)
}

export function getArchivedEmails(page = 1, filters = {}) {
  return api(`/api/mailbox/archived?email=${encodeURIComponent(cachedUser || '')}&page=${page}&limit=50&group=1${filterParams(filters)}`)
}

export function getTrashEmails(page = 1, filters = {}) {
  return api(`/api/mailbox/trash?email=${encodeURIComponent(cachedUser || '')}&page=${page}&limit=50${filterParams(filters)}`)
}

export function getSpamEmails(page = 1, filters = {}) {
  return api(`/api/mailbox/spam?email=${encodeURIComponent(cachedUser || '')}&page=${page}&limit=50&group=1${filterParams(filters)}`)
}

/** Historial completo de una conversación (todos los mensajes del hilo). */
export function getEmailThread(id, view = '') {
  return api(`/api/mailbox/${id}/thread?email=${encodeURIComponent(cachedUser || '')}&view=${encodeURIComponent(view)}`)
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

export function spamEmail(id) {
  return api(`/api/mailbox/${id}/spam`, { method: 'POST' })
}

export function notSpamEmail(id) {
  return api(`/api/mailbox/${id}/not-spam`, { method: 'POST' })
}

export function batchEmailAction(ids, action) {
  return api('/api/mailbox/batch', {
    method: 'POST',
    body: JSON.stringify({ ids, action }),
  })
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

export function respondToCalendarEvent(id, status) {
  return api(`/api/calendar/${id}/respond`, {
    method: 'POST',
    body: JSON.stringify({ status }),
  })
}

export function getSystemUsers() {
  return api('/api/users')
}

export function getDraftsBy(page = 1, filters = {}) {
  return api(`/api/mailbox/drafts?email=${encodeURIComponent(cachedUser || '')}&page=${page}&limit=50${filterParams(filters)}`)
}

export function saveDraftApi({ from, to, cc, bcc, subject, html, text, attachments, draftId, inReplyTo, references, threadId }) {
  return api('/api/mailbox/draft', {
    method: 'POST',
    body: JSON.stringify({
      from: from || cachedUser,
      to,
      cc,
      bcc,
      subject,
      html,
      text,
      attachments,
      draftId,
      inReplyTo,
      references,
      threadId,
    }),
  })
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

export function checkWhatsAppContact(phone) {
  return api('/api/whatsapp/contact/' + encodeURIComponent(phone))
}

export function changePassword(currentPassword, newPassword) {
  return api('/api/mobile/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  })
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

export function getWhatsAppConfig() {
  return api('/api/whatsapp/bot-config')
}

export function setWhatsAppConfig(config) {
  return api('/api/whatsapp/bot-config', {
    method: 'POST',
    body: JSON.stringify(config),
  })
}

export function getWhatsAppConversations(filters = {}) {
  let q = ''
  if (filters.dateFrom) q += `&dateFrom=${encodeURIComponent(filters.dateFrom)}`
  if (filters.dateTo) q += `&dateTo=${encodeURIComponent(filters.dateTo)}`
  return api(`/api/whatsapp/conversations${q}`)
}

export function sendCrashReport(error, stack, componentStack) {
  const server = getServer()
  if (!server) return Promise.resolve()
  const url = `${server.replace(/\/+$/, '')}/api/mobile/report-crash`
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ error, stack, componentStack, appVersion: '1.0.4', user: cachedToken }),
  }).catch(() => {})
}

/** Envía logs de la app móvil al correo del administrador (compras@mipremiumx.com). */
export async function sendAppLogs(error, stack, componentStack, appVersion, user, event, extra) {
  const server = getServer()
  if (!server) return
  const url = `${server.replace(/\/+$/, '')}/api/mobile/logs`
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        error: error ? error.message || String(error) : String(event || ''),
        stack: stack || '',
        componentStack: componentStack || '',
        appVersion: appVersion || '1.0.4',
        user: user || '',
        timestamp: new Date().toISOString(),
        event: event || '',
        extra: extra || {},
      }),
    }).catch(() => {})
  } catch {}
}

// ─── Nextcloud Drive ──────────────────────────────────────────

const DRIVE_SERVER_KEY = 'mip_drive_server'
const DRIVE_USER_KEY = 'mip_drive_user'
const DRIVE_PASS_KEY = 'mip_drive_pass'
const DRIVE_NC_USER_KEY = 'mip_drive_nc_user'
const DRIVE_NC_PASS_KEY = 'mip_drive_nc_pass'

export async function saveDriveCredentials(server, user, pass, ncUser, ncPass) {
  try {
    const ss = await _getSecureStore()
    if (ss) {
      if (server) await ss.setItemAsync(DRIVE_SERVER_KEY, server)
      if (user) await ss.setItemAsync(DRIVE_USER_KEY, user)
      if (pass) await ss.setItemAsync(DRIVE_PASS_KEY, pass)
      if (ncUser) await ss.setItemAsync(DRIVE_NC_USER_KEY, ncUser)
      if (ncPass) await ss.setItemAsync(DRIVE_NC_PASS_KEY, ncPass)
    }
  } catch {}
  try {
    const as = await _getAsyncStorage()
    if (as) {
      if (server) await as.setItem(DRIVE_SERVER_KEY, server)
      if (user) await as.setItem(DRIVE_USER_KEY, user)
      if (pass) await as.setItem(DRIVE_PASS_KEY, pass)
      if (ncUser) await as.setItem(DRIVE_NC_USER_KEY, ncUser)
      if (ncPass) await as.setItem(DRIVE_NC_PASS_KEY, ncPass)
    }
  } catch {}
}

export async function getDriveCredentials() {
  let server, user, pass, ncUser, ncPass
  try {
    const ss = await _getSecureStore()
    if (ss) {
      server = await ss.getItemAsync(DRIVE_SERVER_KEY)
      user = await ss.getItemAsync(DRIVE_USER_KEY)
      pass = await ss.getItemAsync(DRIVE_PASS_KEY)
      ncUser = await ss.getItemAsync(DRIVE_NC_USER_KEY)
      ncPass = await ss.getItemAsync(DRIVE_NC_PASS_KEY)
      if (server && user && pass) return { server, user, pass, ncUser: ncUser || user, ncPass: ncPass || pass }
    }
  } catch {}
  try {
    const as = await _getAsyncStorage()
    if (as) {
      server = await as.getItem(DRIVE_SERVER_KEY)
      user = await as.getItem(DRIVE_USER_KEY)
      pass = await as.getItem(DRIVE_PASS_KEY)
      ncUser = await as.getItem(DRIVE_NC_USER_KEY)
      ncPass = await as.getItem(DRIVE_NC_PASS_KEY)
      if (server && user && pass) return { server, user, pass, ncUser: ncUser || user, ncPass: ncPass || pass }
    }
  } catch {}
  return null
}

export async function clearDriveCredentials() {
  try {
    const ss = await _getSecureStore()
    if (ss) {
      await ss.deleteItemAsync(DRIVE_SERVER_KEY).catch(() => {})
      await ss.deleteItemAsync(DRIVE_USER_KEY).catch(() => {})
      await ss.deleteItemAsync(DRIVE_PASS_KEY).catch(() => {})
      await ss.deleteItemAsync(DRIVE_NC_USER_KEY).catch(() => {})
      await ss.deleteItemAsync(DRIVE_NC_PASS_KEY).catch(() => {})
    }
  } catch {}
  try {
    const as = await _getAsyncStorage()
    if (as) {
      await as.removeItem(DRIVE_SERVER_KEY).catch(() => {})
      await as.removeItem(DRIVE_USER_KEY).catch(() => {})
      await as.removeItem(DRIVE_PASS_KEY).catch(() => {})
      await as.removeItem(DRIVE_NC_USER_KEY).catch(() => {})
      await as.removeItem(DRIVE_NC_PASS_KEY).catch(() => {})
    }
  } catch {}
}

export async function fetchNextcloudAppPassword() {
  const token = cachedToken
  const server = cachedServer
  if (!token || !server) return null
  try {
    const url = `${server.replace(/\/+$/, '')}/api/nextcloud/app-password`
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
    })
    if (!res.ok) return null
    return await res.json()
  } catch { return null }
}

function driveApi(path, creds) {
  const base = (creds.server || '').replace(/\/+$/, '')
  const cleanPath = (path || '').replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/')
  const user = creds.ncUser || creds.user
  const pass = creds.ncPass || creds.pass
  const url = `${base}/remote.php/dav/files/${encodeURIComponent(user)}/${cleanPath}`
  const auth = base64Encode(`${user}:${pass}`)
  return { url, headers: { Authorization: `Basic ${auth}` } }
}

async function driveRefreshCredentials(creds) {
  try {
    const ncData = await fetchNextcloudAppPassword()
    if (ncData && ncData.user && ncData.appPassword) {
      const newCreds = { ...creds, ncUser: ncData.user, ncPass: ncData.appPassword }
      await saveDriveCredentials(creds.server, ncData.user, ncData.appPassword, ncData.user, ncData.appPassword)
      return newCreds
    }
  } catch {}
  return null
}

export async function listDriveFiles(folderPath, creds) {
  const { url, headers } = driveApi(folderPath, creds)
  const body = `<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:displayname/><d:getcontentlength/><d:getcontenttype/><d:getlastmodified/><d:resourcetype/></d:prop></d:propfind>`
  const res = await fetch(url, {
    method: 'PROPFIND',
    headers: { ...headers, 'Depth': '1', 'Content-Type': 'application/xml' },
    body,
  })
  if (!res.ok) throw new Error(`Error ${res.status} al listar archivos`)
  const xml = await res.text()
  return parseDriveXml(xml, folderPath)
}

function parseDriveXml(xml, folderPath) {
  const files = []
  const responseMatch = xml.match(/<d:response>([\s\S]*?)<\/d:response>/g) || []
  for (const resp of responseMatch) {
    const hrefMatch = resp.match(/<d:href>([^<]+)<\/d:href>/)
    const nameMatch = resp.match(/<d:displayname[^>]*>([^<]*)<\/d:displayname>/)
    const sizeMatch = resp.match(/<d:getcontentlength[^>]*>([^<]*)<\/d:getcontentlength>/)
    const typeMatch = resp.match(/<d:getcontenttype[^>]*>([^<]*)<\/d:getcontenttype>/)
    const isCollection = resp.includes('<d:collection/>')
    const modifiedMatch = resp.match(/<d:getlastmodified[^>]*>([^<]*)<\/d:getlastmodified>/)
    if (!hrefMatch) continue
    const href = decodeURIComponent(hrefMatch[1])
    const name = nameMatch ? nameMatch[1] : href.split('/').filter(Boolean).pop() || ''
    if (!name || href === folderPath.replace(/\/+$/, '') + '/') continue
    files.push({
      name,
      path: href.replace(/\/remote\.php\/dav\/files\/[^/]+\//, ''),
      size: sizeMatch ? parseInt(sizeMatch[1], 10) : 0,
      mimeType: typeMatch ? typeMatch[1] : (isCollection ? 'folder' : 'application/octet-stream'),
      isFolder: isCollection,
      modifiedAt: modifiedMatch ? modifiedMatch[1] : '',
    })
  }
  return files
}

export async function createDriveFolder(folderPath, creds) {
  const { url, headers } = driveApi(folderPath, creds)
  const res = await fetch(url, { method: 'MKCOL', headers })
  if (!res.ok) throw new Error(`Error ${res.status} al crear carpeta`)
}

export async function deleteDriveItem(itemPath, creds) {
  const { url, headers } = driveApi(itemPath, creds)
  const res = await fetch(url, { method: 'DELETE', headers })
  if (!res.ok) throw new Error(`Error ${res.status} al eliminar`)
}

export async function uploadDriveFile(remotePath, base64Data, mimeType, creds) {
  const { url, headers } = driveApi(remotePath, creds)
  const binaryStr = _base64Decode(base64Data)
  const bytes = new Uint8Array(binaryStr.length)
  for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i)
  const res = await fetch(url, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': mimeType || 'application/octet-stream' },
    body: bytes,
  })
  if (!res.ok) throw new Error(`Error ${res.status} al subir archivo`)
}

export async function uploadDriveFileFromFile(fileUri, fileName, mimeType, creds) {
  const { url, headers } = driveApi(fileName, creds)
  const base64 = await FileSystem.readAsStringAsync(fileUri, { encoding: FileSystem.EncodingType.Base64 })
  const binaryStr = _base64Decode(base64)
  const bytes = new Uint8Array(binaryStr.length)
  for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i)
  const res = await fetch(url, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': mimeType || 'application/octet-stream' },
    body: bytes,
  })
  if (!res.ok) throw new Error(`Error ${res.status} al subir archivo`)
}

const _XLSX_TEMPLATE_B64 = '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'
const _DOCX_TEMPLATE_B64 = 'UEsDBBQAAAAIAEYi/lwxpqS4/gAAADoCAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbK2RzU7DMBCE730Ky9cqceCAEIrTAz9H4FAeYGVvEgv/yeuW5u1xGigSoogDR2vmmxmt283BWbbHRCZ4yS/qhjP0KmjjB8lftg/VNWeUwWuwwaPkExLfdKt2O0UkVmBPko85xxshSI3ogOoQ0RelD8lBLs80iAjqFQYUl01zJVTwGX2u8pzBuxVj7R32sLOZ3R+KsmxJaImz28U710kOMVqjIBdd7L3+VlR9lNSFPHpoNJHWxcDFuZJZPN/xhT6VEyWjkT1Dyo/gilG8haSFDmrnClz/nvTD2tD3RuGJn9NiCgqJyu2drU+KA+PXf5hCebJI/z9kyf1c0Irj13fvUEsDBBQAAAAIAEYi/lwgG4bqsgAAAC4BAAALAAAAX3JlbHMvLnJlbHONz7sOgjAUBuCdp2jOLgUHYwyFxZiwGnyApj2URnpJWy+8vR0cxDg4ntt38jfd08zkjiFqZxnUZQUErXBSW8XgMpw2eyAxcSv57CwyWDBC1xbNGWee8k2ctI8kIzYymFLyB0qjmNDwWDqPNk9GFwxPuQyKei6uXCHdVtWOhk8D2oKQFUt6ySD0sgYyLB7/4d04aoFHJ24Gbfrx5WsjyzwoTAweLkgq3+0ys0BzSrqK2b4AUEsDBBQAAAAIAEYi/lxnfTXkigAAAKUAAAARAAAAd29yZC9kb2N1bWVudC54bWxFzUEOgjAQheE9p2hmL4MujCEUdpxAD1DbEUjoDOlUkdvbncuXl3x/N3zjaj6UdBG2cK4bMMRewsKThcd9PN3AaHYc3CpMFg5SGPqq29sg/h2JsykCa7tbmHPeWkT1M0WntWzE5XtJii6XmSbcJYUtiSfVEogrXprmitEtDH1lTFGfEg4sPv4D/Q9QSwMEFAAAAAgARiL+XORVV417AAAAigAAAA8AAAB3b3JkL3N0eWxlcy54bWwNjEEOgjAQAO++otm7bPVgDKFw4wX6gAZWaNLuNt1G5Pf2OJnMDNMvRfOlokHYwa2zYIgXWQNvDt6v+foEo9Xz6qMwOThJYRovw9FrPSOpaT1rfzjYa809oi47Ja+dZOLmPlKSrw3LhoeUNRdZSLXtU8S7tQ9MPjDg+AdQSwMEFAAAAAgARiL+XINJUJ+wAAAAHwEAABwAAAB3b3JkL19yZWxzL2RvY3VtZW50LnhtbC5yZWxzjY/NCsIwEITvfYpl7zatBxFp2osIvUp9gJBufzBNQjaKfXsDXix48DgM8w1f1bwWA08KPDsrscwLBLLa9bMdJd66y+6IwFHZXhlnSeJKjE2dVVcyKqYNT7NnSBDLEqcY/UkI1hMtinPnyaZmcGFRMcUwCq/0XY0k9kVxEOGbgXUGsMFC20sMbV8idKunf/BuGGZNZ6cfC9n440VwXE1SgE6FkaLET84TB0XSEhuv+g1QSwECFAMUAAAACABGIv5cMaakuP4AAAA6AgAAEwAAAAAAAAAAAAAAgAEAAAAAW0NvbnRlbnRfVHlwZXNdLnhtbFBLAQIUAxQAAAAIAEYi/lwgG4bqsgAAAC4BAAALAAAAAAAAAAAAAACAAS8BAABfcmVscy8ucmVsc1BLAQIUAxQAAAAIAEYi/lxnfTXkigAAAKUAAAARAAAAAAAAAAAAAACAAQoCAAB3b3JkL2RvY3VtZW50LnhtbFBLAQIUAxQAAAAIAEYi/lzkVVeNewAAAIoAAAAPAAAAAAAAAAAAAACAAcMCAAB3b3JkL3N0eWxlcy54bWxQSwECFAMUAAAACABGIv5cg0lQn7AAAAAfAQAAHAAAAAAAAAAAAAAAgAFrAwAAd29yZC9fcmVscy9kb2N1bWVudC54bWwucmVsc1BLBQYAAAAABQAFAEABAABVBAAAAA=='

export async function createDriveDocument(filePath, docType = 'docx', creds) {
  const { url, headers } = driveApi(filePath, creds)
  let mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  let body = ''
  if (docType === 'xlsx') {
    mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    body = _XLSX_TEMPLATE_B64
  } else if (docType === 'txt') {
    mimeType = 'text/plain'
    body = _DOCX_TEMPLATE_B64
  } else {
    body = _DOCX_TEMPLATE_B64
  }
  const binaryStr = _base64Decode(body)
  const bytes = new Uint8Array(binaryStr.length)
  for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i)
  const res = await fetch(url, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': mimeType },
    body: bytes,
  })
  if (!res.ok) throw new Error(`Error ${res.status} al crear documento`)
}

export async function moveDriveItem(sourcePath, destPath, creds) {
  const base = (creds.server || '').replace(/\/+$/, '')
  const user = creds.ncUser || creds.user
  const pass = creds.ncPass || creds.pass
  const auth = base64Encode(`${user}:${pass}`)
  const srcUrl = `${base}/remote.php/dav/files/${user}/${sourcePath.replace(/^\/+/, '')}`
  const destUrl = `${base}/remote.php/dav/files/${user}/${destPath.replace(/^\/+/, '')}`
  const res = await fetch(srcUrl, {
    method: 'MOVE',
    headers: { Authorization: `Basic ${auth}`, Destination: destUrl },
  })
  if (!res.ok) throw new Error(`Error ${res.status} al renombrar`)
}

export async function downloadDriveFile(filePath, creds) {
  const { url, headers } = driveApi(filePath, creds)
  const name = filePath.split('/').filter(Boolean).pop() || 'archivo'
  const ext = name.includes('.') ? '.' + name.split('.').pop() : ''
  const localUri = FileSystem.cacheDirectory + 'drive_' + Date.now() + ext
  const downloadResult = await FileSystem.downloadAsync(url, localUri, { headers })
  if (downloadResult.status >= 400) throw new Error(`Error ${downloadResult.status} al descargar`)
  const base64 = await FileSystem.readAsStringAsync(downloadResult.uri, { encoding: FileSystem.EncodingType.Base64 })
  const contentType = downloadResult.headers?.['content-type'] || downloadResult.headers?.['Content-Type'] || 'application/octet-stream'
  return { base64, name, mimeType: contentType, localUri: downloadResult.uri }
}

export function base64Encode(str) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
  let output = ''
  const bytes = []
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i)
    if (c < 128) bytes.push(c)
    else if (c < 2048) bytes.push(192 | c >> 6, 128 | c & 63)
    else bytes.push(224 | c >> 12, 128 | c >> 6 & 63, 128 | c & 63)
  }
  for (let i = 0; i < bytes.length; i += 3) {
    const b1 = bytes[i], b2 = i + 1 < bytes.length ? bytes[i + 1] : 0, b3 = i + 2 < bytes.length ? bytes[i + 2] : 0
    output += chars.charAt(b1 >> 2)
    output += chars.charAt((b1 & 3) << 4 | b2 >> 4)
    output += i + 1 < bytes.length ? chars.charAt((b2 & 15) << 2 | b3 >> 6) : '='
    output += i + 2 < bytes.length ? chars.charAt(b3 & 63) : '='
  }
  return output
}

function _base64Decode(base64) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
  const str = base64.replace(/[^A-Za-z0-9+/=]/g, '')
  let output = ''
  for (let i = 0; i < str.length; i += 4) {
    const a = chars.indexOf(str.charAt(i))
    const b = chars.indexOf(str.charAt(i + 1))
    const c = chars.indexOf(str.charAt(i + 2))
    const d = chars.indexOf(str.charAt(i + 3))
    const byte1 = (a << 2) | (b >> 4)
    const byte2 = ((b & 15) << 4) | (c >> 2)
    const byte3 = ((c & 3) << 6) | d
    output += String.fromCharCode(byte1)
    if (c !== 64) output += String.fromCharCode(byte2)
    if (d !== 64) output += String.fromCharCode(byte3)
  }
  return output
}

let _drivePendingFile = null

export function setDrivePendingFile(file) {
  _drivePendingFile = file
}

export function getDrivePendingFile() {
  const file = _drivePendingFile
  _drivePendingFile = null
  return file
}

function arrayBufferToBase64(buffer) {
  let binary = ''
  const bytes = new Uint8Array(buffer)
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i])
  return base64Encode(binary)
}

// --- Nextcloud Share API (via server proxy) ---

export async function ncGetShares(filePath) {
  return api('/api/nextcloud/shares?path=' + encodeURIComponent(filePath))
}

export async function ncCreateShareLink(filePath) {
  return api('/api/nextcloud/shares', {
    method: 'POST',
    body: JSON.stringify({ filePath, shareType: 3 }),
  })
}

export async function ncShareWithUser(filePath, userId, permissions) {
  return api('/api/nextcloud/shares', {
    method: 'POST',
    body: JSON.stringify({ filePath, shareType: 0, shareWith: userId, permissions: permissions || 1 }),
  })
}

export async function ncDeleteShare(shareId) {
  return api('/api/nextcloud/shares/' + shareId, { method: 'DELETE' })
}

export async function ncGetDirectEditUrl(filePath) {
  return api('/api/nextcloud/direct-edit?path=' + encodeURIComponent(filePath))
}

export async function ncLoginSession(user, password) {
  return api('/api/nextcloud/session', {
    method: 'POST',
    body: JSON.stringify({ user, password }),
  })
}

/** Perfil del usuario logueado: devuelve nombre, firma (texto y HTML) y logo. */
export function getProfile() {
  return api('/api/mobile/profile')
}

export function saveSignature(signatureText, signatureHtml) {
  const payload = { signature: signatureText }
  if (signatureHtml !== undefined) {
    payload.signatureHtml = signatureHtml
  }
  return api('/api/mobile/profile', {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}
