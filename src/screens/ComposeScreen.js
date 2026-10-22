import React, { useState, useEffect, useRef, useCallback } from 'react'
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ActivityIndicator, ScrollView, KeyboardAvoidingView, Platform, AppState } from 'react-native'
import { sendEmail, getUser, getDrivePendingFile } from '../api'
import * as DocumentPicker from 'expo-document-picker'
import * as FileSystem from 'expo-file-system/legacy'

const DRAFT_KEY = 'compose_draft'

const ALLOWED_MIME = [
  'application/pdf',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/', 'video/',
]
const ALLOWED_EXT = ['.pdf','.doc','.docx','.xls','.xlsx','.ppt','.pptx','.jpg','.jpeg','.png','.gif','.bmp','.tiff','.tif','.webp','.mp4','.avi','.mov','.mkv','.wmv','.webm']

function isAllowedFile(name, mime) {
  if (mime) {
    for (const prefix of ALLOWED_MIME) {
      if (mime === prefix || mime.startsWith(prefix)) return true
    }
  }
  if (name) {
    const ext = '.' + name.split('.').pop().toLowerCase()
    if (ALLOWED_EXT.includes(ext)) return true
  }
  return false
}

let _AsyncStorage = null
async function getAsyncStorage() {
  if (!_AsyncStorage) {
    try {
      const mod = await import('@react-native-async-storage/async-storage')
      _AsyncStorage = mod.default
    } catch { return null }
  }
  return _AsyncStorage
}

export default function ComposeScreen({ navigation }) {
  const [to, setTo] = useState('')
  const [bcc, setBcc] = useState('')
  const [subject, setSubject] = useState('')
  const [html, setHtml] = useState('')
  const [attachments, setAttachments] = useState([])
  const [sending, setSending] = useState(false)
  const [draftSaved, setDraftSaved] = useState(false)
  const loadedRef = useRef(false)
  const saveTimerRef = useRef(null)

  // Load draft on mount
  useEffect(() => {
    ;(async () => {
      const as = await getAsyncStorage()
      if (!as) return
      try {
        const raw = await as.getItem(DRAFT_KEY)
        if (raw) {
          const draft = JSON.parse(raw)
          if (draft.to) setTo(draft.to)
          if (draft.bcc) setBcc(draft.bcc)
          if (draft.subject) setSubject(draft.subject)
          if (draft.html) setHtml(draft.html)
          if (draft.attachments) setAttachments(draft.attachments)
        }
      } catch {}
      loadedRef.current = true
    })()
  }, [])

  // Auto-save draft on field changes (debounced 3s)
  const saveDraft = useCallback(async (showIndicator = true) => {
    if (!loadedRef.current) return
    const as = await getAsyncStorage()
    if (!as) return
    try {
      await as.setItem(DRAFT_KEY, JSON.stringify({
        to, bcc, subject, html, attachments,
        savedAt: Date.now(),
      }))
      if (showIndicator) {
        setDraftSaved(true)
        setTimeout(() => setDraftSaved(false), 2000)
      }
    } catch {}
  }, [to, bcc, subject, html, attachments])

  useEffect(() => {
    clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => saveDraft(true), 3000)
    return () => clearTimeout(saveTimerRef.current)
  }, [saveDraft])

  // Save draft immediately on background
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') saveDraft(false)
    })
    return () => sub.remove()
  }, [saveDraft])

  // Check for file picked from Drive
  useEffect(() => {
    const unsub = navigation.addListener('focus', () => {
      const file = getDrivePendingFile()
      if (file) {
        setAttachments(prev => [...prev, { name: file.name, mimeType: file.mimeType, base64: file.base64 }])
      }
    })
    return unsub
  }, [navigation])

  // Clear draft on send
  const clearDraft = async () => {
    const as = await getAsyncStorage()
    if (!as) return
    try { await as.removeItem(DRAFT_KEY) } catch {}
  }

  const handleSend = async () => {
    if (!to || !subject) {
      Alert.alert('Error', 'Destinatario y asunto requeridos')
      return
    }
    setSending(true)
    try {
      const user = getUser()
      const toList = to.split(',').map(e => e.trim())
      const bccList = bcc ? bcc.split(',').map(e => e.trim()) : undefined
      const atts = attachments.length > 0 ? attachments.map(a => ({
        filename: a.name,
        contentType: a.mimeType || 'application/octet-stream',
        content: a.base64,
      })) : undefined
      await sendEmail(user, toList, subject, html.replace(/\n/g, '<br>'), html, bccList, atts)
      await clearDraft()
      setAttachments([])
      Alert.alert('Enviado', 'Correo enviado correctamente')
      navigation.goBack()
    } catch (e) {
      Alert.alert('Error', e.message || 'Error al enviar')
    }
    setSending(false)
  }

  const pickFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: true })
      if (result.canceled || !result.assets || result.assets.length === 0) return
      const newAtts = []
      for (const file of result.assets) {
        if (!isAllowedFile(file.name, file.mimeType)) {
          Alert.alert('Archivo no permitido', `"${file.name}" no está en el formato permitido.`)
          continue
        }
        const base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 })
        newAtts.push({ name: file.name, mimeType: file.mimeType, size: file.size, base64 })
      }
      if (newAtts.length > 0) setAttachments(prev => [...prev, ...newAtts])
    } catch (e) {
      Alert.alert('Error', 'No se pudo seleccionar el archivo: ' + e.message)
    }
  }

  const removeAttachment = (index) => {
    setAttachments(prev => prev.filter((_, i) => i !== index))
  }

  const formatSize = (bytes) => {
    if (!bytes) return ''
    if (bytes < 1024) return bytes + ' B'
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>Para</Text>
        <TextInput style={styles.input} value={to} onChangeText={setTo} placeholder="correo@ejemplo.com" autoCapitalize="none" keyboardType="email-address" />

        <Text style={styles.label}>CCO</Text>
        <TextInput style={styles.input} value={bcc} onChangeText={setBcc} placeholder="cco@ejemplo.com (opcional)" autoCapitalize="none" keyboardType="email-address" />

        <Text style={styles.label}>Asunto</Text>
        <TextInput style={styles.input} value={subject} onChangeText={setSubject} placeholder="Asunto" />

        <Text style={styles.label}>Mensaje</Text>
        <TextInput style={[styles.input, styles.textArea]} value={html} onChangeText={setHtml} placeholder="Escribe tu mensaje..." multiline textAlignVertical="top" />

        {/* Attachments */}
        <View style={styles.attachRow}>
          <TouchableOpacity style={styles.attachBtn} onPress={pickFile}>
            <Text style={styles.attachBtnText}>+ Adjuntar archivo</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.attachBtn, { marginTop: 8 }]} onPress={() => navigation.navigate('Drive')}>
            <Text style={styles.attachBtnText}>{'\u{1F4C1}'} Adjuntar desde Drive</Text>
          </TouchableOpacity>
        </View>
        {attachments.length > 0 ? attachments.map((att, i) => (
          <View key={i} style={styles.attItem}>
            <Text style={styles.attName} numberOfLines={1}>{att.name}</Text>
            <Text style={styles.attSize}>{formatSize(att.size)}</Text>
            <TouchableOpacity onPress={() => removeAttachment(i)}>
              <Text style={styles.attRemove}>✕</Text>
            </TouchableOpacity>
          </View>
        )) : null}

        {draftSaved ? <Text style={styles.draftHint}>✓ Borrador guardado</Text> : null}
        <TouchableOpacity style={[styles.sendBtn, sending && styles.sendBtnDisabled]} onPress={handleSend} disabled={sending}>
          {sending ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendText}>Enviar</Text>}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  scroll: { padding: 16 },
  label: { fontSize: 14, fontWeight: '600', color: '#333', marginBottom: 6, marginTop: 12 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, fontSize: 15, backgroundColor: '#fff' },
  textArea: { minHeight: 180 },
  attachRow: { marginTop: 12 },
  attachBtn: { padding: 10, borderRadius: 8, borderWidth: 1, borderColor: '#1a73e8', borderStyle: 'dashed', alignItems: 'center' },
  attachBtnText: { color: '#1a73e8', fontSize: 14, fontWeight: '500' },
  attItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#e8f0fe', borderRadius: 8, padding: 8, marginTop: 6 },
  attName: { flex: 1, fontSize: 13, color: '#333' },
  attSize: { fontSize: 11, color: '#666', marginRight: 8 },
  attRemove: { fontSize: 16, color: '#d32f2f', fontWeight: '600', paddingLeft: 4 },
  sendBtn: { backgroundColor: '#1a73e8', borderRadius: 8, padding: 14, alignItems: 'center', marginTop: 24 },
  draftHint: { textAlign: 'center', color: '#4caf50', fontSize: 12, marginTop: 8 },
  sendBtnDisabled: { opacity: 0.6 },
  sendText: { color: '#fff', fontSize: 16, fontWeight: '600' },
})
