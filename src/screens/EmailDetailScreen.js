import React, { useState, useEffect } from 'react'
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  Linking,
  Alert,
  Platform,
  SafeAreaView,
  StatusBar,
} from 'react-native'
import * as IntentLauncher from 'expo-intent-launcher'
import {
  getEmailDetail,
  getEmailThread,
  trashEmail,
  toggleStar,
  getToken,
  getServer,
  batchEmailAction,
  spamEmail,
  notSpamEmail,
  getUser,
} from '../api'
import { WebView } from 'react-native-webview'
import * as FileSystem from 'expo-file-system/legacy'

function formatSize(bytes) {
  if (!bytes) return ''
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / 1048576).toFixed(1) + ' MB'
}

function getIcon(type) {
  if (!type) return '\u{1F4C4}'
  if (type.startsWith('image/')) return '\u{1F5BC}'
  if (type.startsWith('video/')) return '\u{1F3AC}'
  if (type.startsWith('audio/')) return '\u{1F3B5}'
  if (type.includes('pdf')) return '\u{1F4D5}'
  if (type.includes('word') || type.includes('document')) return '\u{1F4DD}'
  if (type.includes('sheet') || type.includes('excel')) return '\u{1F4CA}'
  if (type.includes('presentation') || type.includes('powerpoint')) return '\u{1F4FD}'
  if (type.includes('zip') || type.includes('rar') || type.includes('compressed')) return '\u{1F5DC}'
  return '\u{1F4C4}'
}

const AVATAR_COLORS = ['#1a73e8', '#0284c7', '#059669', '#d97706', '#dc2626', '#7c3aed', '#db2777', '#4b5563']

function getAvatarColor(str) {
  if (!str) return AVATAR_COLORS[0]
  let hash = 0
  for (let i = 0; i < str.length; i++) hash = (hash << 5) - hash + str.charCodeAt(i)
  const idx = Math.abs(hash) % AVATAR_COLORS.length
  return AVATAR_COLORS[idx]
}

function parseSender(fromStr) {
  if (!fromStr) return { name: 'Desconocido', email: '' }
  const match = String(fromStr).match(/^(?:"?([^"<]+)"?\s*)?(?:<([^>]+)>)?$/)
  if (match && (match[1] || match[2])) {
    return {
      name: (match[1] || match[2] || '').trim(),
      email: (match[2] || match[1] || '').trim(),
    }
  }
  return { name: fromStr.split('@')[0] || fromStr, email: fromStr }
}

export default function EmailDetailScreen({ route, navigation }) {
  const { id, emails, index, threadId, view } = route.params || {}
  const [email, setEmail] = useState(null)
  const [loading, setLoading] = useState(true)
  const [downloading, setDownloading] = useState(null)
  const [showDetails, setShowDetails] = useState(false)
  const [threadMsgs, setThreadMsgs] = useState(null)
  const [navIndex, setNavIndex] = useState(index != null ? index : -1)

  const emailIds = threadMsgs ? threadMsgs.map(m => m.id) : (emails || [id])

  useEffect(() => {
    ;(async () => {
      if (threadMsgs) {
        const cached = threadMsgs.find(m => m.id === id)
        if (cached) { setEmail(cached); return }
      }
      setLoading(true)
      try {
        const data = await getEmailDetail(id)
        setEmail(data)
        const tid = threadId || data?.threadId || data?.messageId || ''
        if (tid && view !== 'trash') {
          try {
            const r = await getEmailThread(id, view || '')
            if (r && Array.isArray(r.messages) && r.messages.length) {
              const msgs = r.messages.slice().sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
              if (!msgs.some(m => m.id === data.id)) msgs.push(data)
              setThreadMsgs(msgs)
              const i = msgs.findIndex(m => m.id === data.id)
              setNavIndex(i >= 0 ? i : msgs.length - 1)
            }
          } catch {}
        }
      } catch (e) {
        console.warn('[EmailDetail] detail error:', e?.message)
      }
      setLoading(false)
    })()
  }, [id])

  const navigateTo = (direction) => {
    const newIdx = navIndex + direction
    if (newIdx < 0 || newIdx >= emailIds.length) return
    setNavIndex(newIdx)
    navigation.setParams({ id: emailIds[newIdx], index: newIdx })
  }

  const handleTrash = () => {
    Alert.alert('Eliminar correo', '¿Mover este mensaje a la papelera?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar',
        style: 'destructive',
        onPress: async () => {
          try {
            if (emailIds.length > 1) await batchEmailAction(emailIds, 'trash')
            else await trashEmail(id)
            navigation.goBack()
          } catch {
            Alert.alert('Error', 'No se pudo eliminar el correo')
          }
        },
      },
    ])
  }

  const handleStar = async () => {
    try {
      const result = await toggleStar(id)
      setEmail(prev => ({ ...prev, starred: result.starred }))
    } catch {}
  }

  const handleMarkUnread = async () => {
    try {
      const isRead = email.read !== 0 && email.read !== false
      const action = isRead ? 'unread' : 'read'
      const idsToMark = emailIds.length > 1 ? emailIds : [id]
      await batchEmailAction(idsToMark, action)
      setEmail(prev => ({ ...prev, read: !isRead }))
      Alert.alert('✔ Listo', isRead ? 'Marcado como no leído' : 'Marcado como leído')
    } catch {
      Alert.alert('Error', 'No se pudo cambiar el estado del correo')
    }
  }

  const isSpamView = view === 'spam' || email?.spam === 1 || email?.spam === true

  const handleToggleSpam = () => {
    if (isSpamView) {
      Alert.alert('No es spam', '¿Mover este mensaje de vuelta a la bandeja de entrada?', [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Mover a Recibidos',
          onPress: async () => {
            try {
              if (emailIds.length > 1) await batchEmailAction(emailIds, 'notspam')
              else await notSpamEmail(id)
              Alert.alert('✔ Listo', 'Correo movido a la bandeja de entrada')
              navigation.goBack()
            } catch {
              Alert.alert('Error', 'No se pudo mover a la bandeja de entrada')
            }
          },
        },
      ])
    } else {
      Alert.alert('Marcar como spam', '¿Mover este correo a la carpeta de spam?', [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Mover a Spam',
          style: 'destructive',
          onPress: async () => {
            try {
              if (emailIds.length > 1) await batchEmailAction(emailIds, 'spam')
              else await spamEmail(id)
              Alert.alert('🚫 Spam', 'Correo marcado y movido a la carpeta de spam')
              navigation.goBack()
            } catch {
              Alert.alert('Error', 'No se pudo marcar como spam')
            }
          },
        },
      ])
    }
  }

  const startCompose = (mode) => {
    if (!email) return
    const myEmail = (getUser() || '').trim().toLowerCase()
    const cleanAddr = (str) => {
      if (!str) return ''
      const m = String(str).match(/<([^>]+)>/)
      return (m ? m[1] : str).trim()
    }

    const asList = (v) => (Array.isArray(v) ? v : (v ? [v] : [])).map(cleanAddr).filter(Boolean)
    const sender = cleanAddr(email.replyTo || email.from || '')
    const origTo = asList(email.to)
    const origCc = asList(email.cc)

    let to = sender
    let cc = ''

    if (mode === 'replyAll') {
      if (sender.toLowerCase() === myEmail) {
        to = origTo[0] || sender
        const others = [...origTo.slice(1), ...origCc].filter(
          a => a.toLowerCase() !== myEmail && a.toLowerCase() !== to.toLowerCase()
        )
        cc = [...new Set(others)].join(', ')
      } else {
        const others = [...origTo, ...origCc].filter(
          a => a.toLowerCase() !== myEmail && a.toLowerCase() !== sender.toLowerCase()
        )
        cc = [...new Set(others)].join(', ')
      }
    }

    const subj = email.subject || ''
    const isReply = mode === 'reply' || mode === 'replyAll'
    let subject = ''
    if (isReply) {
      subject = /^re\s*:/i.test(subj) ? subj : 'Re: ' + (subj || '(sin asunto)')
    } else {
      subject = /^fwd?\s*:/i.test(subj) ? subj : 'Fwd: ' + (subj || '(sin asunto)')
    }

    const dateStr = new Date(email.timestamp).toLocaleString('es-MX')
    const fromStr = email.from || ''
    const bodyContent = email.html || (email.text ? `<pre style="white-space: pre-wrap; font-family: inherit;">${email.text}</pre>` : '')

    let quoteHtml = ''
    if (isReply) {
      quoteHtml =
        `<br><br><div style="border-left: 2px solid #cbd5e1; padding-left: 12px; margin-top: 16px; color: #475569;">` +
        `<div><strong>El ${dateStr}, ${fromStr} escribió:</strong></div><br>` +
        bodyContent +
        `</div>`
    } else {
      const toStr = Array.isArray(email.to) ? email.to.join(', ') : (email.to || '')
      quoteHtml =
        `<br><br><div style="border-left: 2px solid #cbd5e1; padding-left: 12px; margin-top: 16px; color: #475569;">` +
        `<div><strong>---------- Mensaje reenviado ----------</strong></div>` +
        `<div><strong>De:</strong> ${fromStr}</div>` +
        `<div><strong>Fecha:</strong> ${dateStr}</div>` +
        `<div><strong>Asunto:</strong> ${subj || '(sin asunto)'}</div>` +
        `<div><strong>Para:</strong> ${toStr}</div><br>` +
        bodyContent +
        `</div>`
    }

    const refs = []
    if (email.references) String(email.references).split(/\s+/).filter(Boolean).forEach(x => refs.push(x))
    if (email.inReplyTo && !refs.includes(email.inReplyTo)) refs.push(email.inReplyTo)
    if (email.messageId && !refs.includes(email.messageId)) refs.push(email.messageId)

    navigation.navigate('Compose', {
      replyMode: mode,
      replyTo: mode === 'forward' ? '' : to,
      replyCc: mode === 'forward' ? '' : cc,
      replySubject: subject,
      quotedHtml: quoteHtml,
      inReplyTo: isReply ? (email.messageId || '') : '',
      references: refs.join(' '),
      threadId: email.threadId || email.messageId || id,
    })
  }

  const downloadAttachment = async (att, idx) => {
    try {
      setDownloading(idx)
      const server = getServer()
      const token = getToken()
      const url = server + '/api/mailbox/' + id + '/attachment/' + idx
      const fileName = att.filename || ('archivo-' + idx)
      const cacheUri = FileSystem.cacheDirectory + fileName
      const downloadResult = await FileSystem.downloadAsync(url, cacheUri, {
        headers: { Authorization: 'Bearer ' + token },
      })
      if (downloadResult.status === 200) {
        const mimeType =
          downloadResult.headers?.['content-type'] ||
          downloadResult.headers?.['Content-Type'] ||
          att.contentType ||
          'application/octet-stream'
        if (Platform.OS === 'android') {
          const contentUri = await FileSystem.getContentUriAsync(downloadResult.uri)
          await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
            data: contentUri,
            flags: 1,
            type: mimeType,
          })
        } else {
          await Linking.openURL(downloadResult.uri)
        }
      } else {
        Alert.alert('Error', 'No se pudo descargar el archivo')
      }
    } catch (e) {
      Alert.alert('Error', 'No se pudo abrir el archivo: ' + e.message)
    } finally {
      setDownloading(null)
    }
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#1a73e8" />
      </View>
    )
  }

  if (!email) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>Correo no encontrado</Text>
      </View>
    )
  }

  const senderInfo = parseSender(email.from)
  const avatarLetter = (senderInfo.name || senderInfo.email || '?').charAt(0).toUpperCase()
  const avatarBg = getAvatarColor(senderInfo.email || senderInfo.name)

  const myEmail = (getUser() || '').trim().toLowerCase()
  const cleanAddr = (str) => {
    if (!str) return ''
    const m = String(str).match(/<([^>]+)>/)
    return (m ? m[1] : str).trim()
  }
  const asList = (v) => (Array.isArray(v) ? v : (v ? [v] : [])).map(cleanAddr).filter(Boolean)
  const allRecipients = [...asList(email.to), ...asList(email.cc)]
  const otherRecipients = allRecipients.filter(a => a.toLowerCase() !== myEmail)
  const canReplyAll = otherRecipients.length > 1

  const html = email.html || email.text?.replace(/\n/g, '<br>') || ''
  const attachments = email.attachments || []
  const hasPrev = navIndex > 0
  const hasNext = navIndex < emailIds.length - 1
  const threadCount = threadMsgs ? threadMsgs.length : 1

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" />

      {/* Top Bar elegante estilo Gmail / Outlook */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.topIconBtn} onPress={() => navigation.goBack()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={styles.topBackIcon}>←</Text>
        </TouchableOpacity>

        <View style={styles.topActions}>
          <TouchableOpacity style={styles.topIconBtn} onPress={handleStar} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={[styles.topIcon, email.starred && styles.starActive]}>
              {email.starred ? '★' : '☆'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.topIconBtn} onPress={handleMarkUnread} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={styles.topIcon}>
              {email.read ? '✉️' : '📩'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.topIconBtn} onPress={handleToggleSpam} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={[styles.topIcon, isSpamView && { color: '#dc2626' }]}>
              {isSpamView ? '🛡️' : '🚫'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.topIconBtn} onPress={handleTrash} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={styles.topIcon}>🗑️</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Alerta de Spam */}
      {isSpamView && (
        <View style={styles.spamAlert}>
          <Text style={styles.spamAlertIcon}>⚠️</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.spamAlertTitle}>Este mensaje está en la carpeta de Spam</Text>
            <Text style={styles.spamAlertSub} numberOfLines={2}>
              {email.spamReasons || 'Detectado por el filtro de seguridad de spam/phishing.'}
            </Text>
          </View>
          <TouchableOpacity style={styles.spamAlertBtn} onPress={handleToggleSpam}>
            <Text style={styles.spamAlertBtnText}>No es spam</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Cabecera del correo: Asunto + Card del remitente */}
      <View style={styles.header}>
        <View style={styles.subjectRow}>
          <Text style={styles.subject} numberOfLines={2}>{email.subject || '(sin asunto)'}</Text>
          {threadCount > 1 && (
            <View style={styles.threadBadge}>
              <Text style={styles.threadBadgeText}>{threadCount}</Text>
            </View>
          )}
        </View>

        {/* Tarjeta del remitente con Avatar */}
        <View style={styles.senderCard}>
          <View style={[styles.avatar, { backgroundColor: avatarBg }]}>
            <Text style={styles.avatarText}>{avatarLetter}</Text>
          </View>

          <View style={styles.senderInfo}>
            <View style={styles.senderRow}>
              <Text style={styles.senderName} numberOfLines={1}>{senderInfo.name}</Text>
              <Text style={styles.dateText}>
                {new Date(email.timestamp).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.detailsToggle}
              onPress={() => setShowDetails(!showDetails)}
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
            >
              <Text style={styles.recipientSummary} numberOfLines={1}>
                para {Array.isArray(email.to) ? email.to.join(', ') : email.to}
              </Text>
              <Text style={styles.dropdownArrow}>{showDetails ? '▲' : '▼'}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Desplegable de detalles completos */}
        {showDetails && (
          <View style={styles.detailsBox}>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>De:</Text>
              <Text style={styles.detailValue} selectable>{email.from}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Para:</Text>
              <Text style={styles.detailValue} selectable>
                {Array.isArray(email.to) ? email.to.join(', ') : email.to}
              </Text>
            </View>
            {email.cc ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>CC:</Text>
                <Text style={styles.detailValue} selectable>
                  {Array.isArray(email.cc) ? email.cc.join(', ') : email.cc}
                </Text>
              </View>
            ) : null}
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Fecha:</Text>
              <Text style={styles.detailValue} selectable>
                {new Date(email.timestamp).toLocaleString('es-MX')}
              </Text>
            </View>
            {email.spamScore ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Seguridad:</Text>
                <Text style={[styles.detailValue, { color: '#d97706' }]}>
                  Spam Score: {email.spamScore}/100 {email.spamReasons ? `(${email.spamReasons})` : ''}
                </Text>
              </View>
            ) : null}
          </View>
        )}
      </View>

      {/* Cuerpo del correo */}
      {html ? (
        <WebView
          source={{
            html: `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0, user-scalable=yes"><style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;margin:14px;padding:0;color:#1e293b;font-size:15px;line-height:1.55;word-wrap:break-word;overflow-wrap:break-word;}img,video,iframe,table{max-width:100% !important;height:auto !important;}table{display:block;overflow-x:auto;-webkit-overflow-scrolling:touch;}a{color:#1a73e8;text-decoration:none;}blockquote{border-left:2px solid #cbd5e1;margin:8px 0;padding-left:10px;color:#64748b;}</style></head><body>${html}</body></html>`,
          }}
          style={styles.webView}
          originWhitelist={['*']}
          javaScriptEnabled={true}
          scrollEnabled={true}
          nestedScrollEnabled={true}
          showsVerticalScrollIndicator={true}
          onError={(e) => console.warn('[WebView] error:', e?.nativeEvent?.description)}
          onShouldStartLoadWithRequest={(req) => {
            const url = req.url || ''
            if (url.startsWith('http://') || url.startsWith('https://')) {
              if (!url.includes('about:blank')) {
                Linking.openURL(url).catch(() => {})
                return false
              }
            }
            return true
          }}
        />
      ) : (
        <ScrollView style={{ flex: 1 }}>
          <Text style={styles.textBody}>{email.text || 'Sin contenido'}</Text>
        </ScrollView>
      )}

      {/* Adjuntos */}
      {attachments.length > 0 && (
        <View style={styles.attachSection}>
          <Text style={styles.attachTitle}>Adjuntos ({attachments.length})</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.attachScroll}>
            {attachments.map((att, idx) => (
              <TouchableOpacity
                key={idx}
                style={styles.attachChip}
                onPress={() => downloadAttachment(att, idx)}
                disabled={downloading === idx}
                activeOpacity={0.7}
              >
                <Text style={styles.attachIcon}>{getIcon(att.contentType)}</Text>
                <View style={styles.attachInfo}>
                  <Text style={styles.attachName} numberOfLines={1}>{att.filename || 'Archivo'}</Text>
                  <Text style={styles.attachSize}>{formatSize(att.size)}</Text>
                </View>
                {downloading === idx ? (
                  <ActivityIndicator size="small" color="#1a73e8" />
                ) : (
                  <Text style={styles.attachDl}>⬇</Text>
                )}
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Paginación sutil entre mensajes de la conversación o buzón */}
      {(hasPrev || hasNext) && (
        <View style={styles.navBar}>
          <TouchableOpacity
            style={[styles.navBtn, !hasPrev && styles.navBtnDisabled]}
            onPress={() => navigateTo(-1)}
            disabled={!hasPrev}
          >
            <Text style={[styles.navBtnText, !hasPrev && styles.navBtnTextDisabled]}>◀ Anterior</Text>
          </TouchableOpacity>
          <Text style={styles.navCount}>{navIndex + 1} de {emailIds.length}</Text>
          <TouchableOpacity
            style={[styles.navBtn, !hasNext && styles.navBtnDisabled]}
            onPress={() => navigateTo(1)}
            disabled={!hasNext}
          >
            <Text style={[styles.navBtnText, !hasNext && styles.navBtnTextDisabled]}>Siguiente ▶</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Barra de Acciones Inferior Estilo Gmail / Outlook (Pills elegantes) */}
      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={styles.pillBtn}
          onPress={() => startCompose('reply')}
          activeOpacity={0.7}
        >
          <Text style={styles.pillIcon}>↩</Text>
          <Text style={styles.pillText} numberOfLines={1}>Responder</Text>
        </TouchableOpacity>

        {canReplyAll && (
          <TouchableOpacity
            style={styles.pillBtn}
            onPress={() => startCompose('replyAll')}
            activeOpacity={0.7}
          >
            <Text style={styles.pillIcon}>⮑</Text>
            <Text style={styles.pillText} numberOfLines={1}>A todos</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={styles.pillBtn}
          onPress={() => startCompose('forward')}
          activeOpacity={0.7}
        >
          <Text style={styles.pillIcon}>➔</Text>
          <Text style={styles.pillText} numberOfLines={1}>Reenviar</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0,
  },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  errorText: { fontSize: 16, color: '#64748b' },

  // Top Bar
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 52,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
    backgroundColor: '#fff',
  },
  topBackIcon: { fontSize: 24, color: '#1e293b', paddingHorizontal: 4 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  topIconBtn: { padding: 6 },
  topIcon: { fontSize: 20, color: '#475569' },
  starActive: { color: '#eab308' },

  // Spam Alert
  spamAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fef3c7',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#fde68a',
  },
  spamAlertIcon: { fontSize: 20, marginRight: 8 },
  spamAlertTitle: { fontSize: 13, fontWeight: '700', color: '#92400e' },
  spamAlertSub: { fontSize: 11, color: '#b45309', marginTop: 1 },
  spamAlertBtn: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#d97706',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginLeft: 8,
  },
  spamAlertBtnText: { fontSize: 12, fontWeight: '600', color: '#b45309' },

  // Header & Sender Card
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  subjectRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  subject: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0f172a',
    flex: 1,
    lineHeight: 24,
  },
  threadBadge: {
    backgroundColor: '#e8f0fe',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginLeft: 8,
    alignSelf: 'flex-start',
  },
  threadBadgeText: { fontSize: 12, fontWeight: '700', color: '#1a73e8' },

  senderCard: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  avatarText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  senderInfo: { flex: 1 },
  senderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  senderName: { fontSize: 15, fontWeight: '600', color: '#0f172a', flex: 1 },
  dateText: { fontSize: 12, color: '#64748b', marginLeft: 8 },
  detailsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  recipientSummary: { fontSize: 12, color: '#64748b', maxWidth: 220 },
  dropdownArrow: { fontSize: 9, color: '#64748b', marginLeft: 4 },

  detailsBox: {
    backgroundColor: '#f8fafc',
    borderRadius: 8,
    padding: 10,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  detailRow: { flexDirection: 'row', marginBottom: 4 },
  detailLabel: { width: 55, fontSize: 12, fontWeight: '600', color: '#64748b' },
  detailValue: { flex: 1, fontSize: 12, color: '#1e293b' },

  webView: { flex: 1, backgroundColor: '#fff' },
  textBody: { padding: 16, fontSize: 15, color: '#1e293b', lineHeight: 22 },

  // Attachments
  attachSection: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    backgroundColor: '#fafafa',
  },
  attachTitle: { fontSize: 12, fontWeight: '600', color: '#64748b', marginBottom: 6, textTransform: 'uppercase' },
  attachScroll: { gap: 8 },
  attachChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: 200,
  },
  attachIcon: { fontSize: 20, marginRight: 8 },
  attachInfo: { flex: 1, marginRight: 6 },
  attachName: { fontSize: 12, fontWeight: '500', color: '#1e293b' },
  attachSize: { fontSize: 10, color: '#64748b' },
  attachDl: { fontSize: 14, color: '#1a73e8' },

  // Nav Bar
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    backgroundColor: '#fff',
  },
  navBtn: { paddingVertical: 4, paddingHorizontal: 8 },
  navBtnDisabled: { opacity: 0.3 },
  navBtnText: { fontSize: 12, color: '#1a73e8', fontWeight: '600' },
  navBtnTextDisabled: { color: '#94a3b8' },
  navCount: { fontSize: 11, color: '#64748b' },

  // Bottom Action Pills (Gmail / Outlook style)
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    gap: 8,
  },
  pillBtn: {
    flex: 1,
    maxWidth: 120,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#dadce0',
    backgroundColor: '#fff',
    ...Platform.select({
      android: { elevation: 1 },
      ios: {
        shadowColor: '#000',
        shadowOpacity: 0.05,
        shadowRadius: 2,
        shadowOffset: { width: 0, height: 1 },
      },
    }),
  },
  pillIcon: { fontSize: 13, color: '#3c4043', marginRight: 4, fontWeight: '700' },
  pillText: { fontSize: 12, fontWeight: '600', color: '#3c4043' },
})
