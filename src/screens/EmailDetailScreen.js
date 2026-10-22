import React, { useState, useEffect } from 'react'
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, TouchableOpacity, Linking, Alert, Platform } from 'react-native'
import * as IntentLauncher from 'expo-intent-launcher'
import { getEmailDetail, trashEmail, toggleStar, getToken, getServer } from '../api'
import { WebView } from 'react-native-webview'
import * as FileSystem from 'expo-file-system/legacy'

function formatSize(bytes) {
  if (!bytes) return ''
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1048576)).toFixed(1) + ' MB'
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

export default function EmailDetailScreen({ route, navigation }) {
  const { id, emails, index } = route.params || {}
  const [email, setEmail] = useState(null)
  const [loading, setLoading] = useState(true)
  const [downloading, setDownloading] = useState(null)
  const [navIndex, setNavIndex] = useState(index != null ? index : -1)
  const emailIds = emails || [id]

  useEffect(() => {
    ;(async () => {
      setLoading(true)
      try {
        const data = await getEmailDetail(id)
        setEmail(data)
      } catch {}
      setLoading(false)
    })()
  }, [id])

  const navigateTo = (direction) => {
    const newIdx = navIndex + direction
    if (newIdx < 0 || newIdx >= emailIds.length) return
    setNavIndex(newIdx)
    navigation.setParams({ id: emailIds[newIdx], index: newIdx })
  }

  const handleTrash = async () => {
    try {
      await trashEmail(id)
      navigation.goBack()
    } catch {}
  }

  const handleStar = async () => {
    try {
      const result = await toggleStar(id)
      setEmail(prev => ({ ...prev, starred: result.starred }))
    } catch {}
  }

  const downloadAttachment = async (att, index) => {
    try {
      setDownloading(index)
      const server = getServer()
      const token = getToken()
      const url = server + '/api/mailbox/' + id + '/attachment/' + index
      const fileName = att.filename || ('archivo-' + index)
      const cacheUri = FileSystem.cacheDirectory + fileName
      const downloadResult = await FileSystem.downloadAsync(url, cacheUri, {
        headers: { Authorization: 'Bearer ' + token }
      })
      if (downloadResult.status === 200) {
        const mimeType = downloadResult.headers?.['content-type'] || downloadResult.headers?.['Content-Type'] || att.contentType || 'application/octet-stream'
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
    return <View style={styles.center}><ActivityIndicator size="large" /></View>
  }

  if (!email) {
    return <View style={styles.center}><Text>Correo no encontrado</Text></View>
  }

  const html = email.html || email.text?.replace(/\n/g, '<br>') || ''
  const attachments = email.attachments || []
  const hasPrev = navIndex > 0
  const hasNext = navIndex < emailIds.length - 1

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.subjectRow}>
          <Text style={styles.subject} numberOfLines={2}>{email.subject || '(sin asunto)'}</Text>
        </View>
        <View style={styles.meta}>
          <Text style={styles.label}>De: </Text><Text style={styles.value}>{email.from}</Text>
        </View>
        <View style={styles.meta}>
          <Text style={styles.label}>Para: </Text><Text style={styles.value}>{Array.isArray(email.to) ? email.to.join(', ') : email.to}</Text>
        </View>
        <Text style={styles.date}>{new Date(email.timestamp).toLocaleString('es-MX')}</Text>
      </View>

      {html ? (
        <WebView
          source={{ html: `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0, user-scalable=yes"><style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;margin:12px;padding:0;color:#202124;word-wrap:break-word;overflow-wrap:break-word;}img,video,iframe,table{max-width:100% !important;height:auto !important;}table{display:block;overflow-x:auto;-webkit-overflow-scrolling:touch;}</style></head><body>${html}</body></html>` }}
          style={{ flex: 1, backgroundColor: '#fff' }}
          scrollEnabled={true}
          nestedScrollEnabled={true}
          showsVerticalScrollIndicator={true}
        />
      ) : (
        <ScrollView style={{ flex: 1 }}>
          <Text style={styles.textBody}>{email.text || 'Sin contenido'}</Text>
        </ScrollView>
      )}

      {attachments.length > 0 && (
        <View style={styles.attachSection}>
          <Text style={styles.attachTitle}>Adjuntos ({attachments.length})</Text>
          {attachments.map((att, idx) => (
            <TouchableOpacity
              key={idx}
              style={styles.attachItem}
              onPress={() => downloadAttachment(att, idx)}
              disabled={downloading === idx}
            >
              <Text style={styles.attachIcon}>{getIcon(att.contentType)}</Text>
              <View style={styles.attachInfo}>
                <Text style={styles.attachName} numberOfLines={1}>{att.filename}</Text>
                <Text style={styles.attachSize}>{formatSize(att.size)}</Text>
              </View>
              {downloading === idx ? (
                <ActivityIndicator size="small" color="#1a73e8" />
              ) : (
                <Text style={styles.attachDl}>{'\u2B07'}</Text>
              )}
            </TouchableOpacity>
          ))}
        </View>
      )}

      <View style={styles.actions}>
        <TouchableOpacity style={styles.actionBtn} onPress={handleStar}>
          <Text style={styles.actionText}>{email.starred ? '\u2605' : '\u2606'} {email.starred ? 'Destacado' : 'Destacar'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.actionBtn, styles.actionDanger]} onPress={handleTrash}>
          <Text style={[styles.actionText, styles.actionDangerText]}>Eliminar</Text>
        </TouchableOpacity>
      </View>

      {(hasPrev || hasNext) && (
        <View style={styles.navBar}>
          <TouchableOpacity
            style={[styles.navBtn, !hasPrev && styles.navBtnDisabled]}
            onPress={() => navigateTo(-1)}
            disabled={!hasPrev}
          >
            <Text style={[styles.navBtnText, !hasPrev && styles.navBtnTextDisabled]}>{'\u25C0'} Anterior</Text>
          </TouchableOpacity>
          <Text style={styles.navCount}>{navIndex + 1} / {emailIds.length}</Text>
          <TouchableOpacity
            style={[styles.navBtn, !hasNext && styles.navBtnDisabled]}
            onPress={() => navigateTo(1)}
            disabled={!hasNext}
          >
            <Text style={[styles.navBtnText, !hasNext && styles.navBtnTextDisabled]}>Siguiente {'\u25B6'}</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { padding: 16, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  subjectRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  subject: { fontSize: 20, fontWeight: '600', color: '#000', flex: 1 },
  meta: { flexDirection: 'row', marginBottom: 4 },
  label: { fontSize: 13, color: '#999', fontWeight: '600' },
  value: { fontSize: 13, color: '#333', flex: 1 },
  date: { fontSize: 12, color: '#999', marginTop: 8 },
  body: { flex: 1 },
  textBody: { padding: 16, fontSize: 14, color: '#333', lineHeight: 22 },
  attachSection: { padding: 16, borderTopWidth: 1, borderTopColor: '#f0f0f0', marginTop: 12 },
  attachTitle: { fontSize: 13, fontWeight: '600', color: '#666', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 },
  attachItem: { flexDirection: 'row', alignItems: 'center', padding: 12, backgroundColor: '#f8f9fa', borderRadius: 10, marginBottom: 6, borderWidth: 1, borderColor: '#e8eaed' },
  attachIcon: { fontSize: 28, marginRight: 12 },
  attachInfo: { flex: 1 },
  attachName: { fontSize: 14, color: '#202124', fontWeight: '500' },
  attachSize: { fontSize: 12, color: '#80868b', marginTop: 2 },
  attachDl: { fontSize: 18, color: '#1a73e8', padding: 4 },
  actions: { flexDirection: 'row', padding: 12, borderTopWidth: 1, borderTopColor: '#f0f0f0', gap: 8 },
  actionBtn: { flex: 1, padding: 10, borderRadius: 8, backgroundColor: '#f0f0f0', alignItems: 'center' },
  actionDanger: { backgroundColor: '#fce4e4' },
  actionText: { fontSize: 14, color: '#333', fontWeight: '500' },
  actionDangerText: { color: '#d32f2f' },
  navBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, paddingHorizontal: 12, borderTopWidth: 1, borderTopColor: '#e0e0e0', backgroundColor: '#fafafa' },
  navBtn: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 6, backgroundColor: '#f0f0f0' },
  navBtnDisabled: { opacity: 0.3 },
  navBtnText: { fontSize: 13, color: '#1a73e8', fontWeight: '600' },
  navBtnTextDisabled: { color: '#999' },
  navCount: { fontSize: 12, color: '#999' },
})
