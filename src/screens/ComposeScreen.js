import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ActivityIndicator, ScrollView, KeyboardAvoidingView, Platform, AppState, SafeAreaView, StatusBar } from 'react-native'
import { sendEmail, getUser, getDrivePendingFile, getEmailDetail, getServer, saveDraftApi, trashEmail } from '../api'
import { useAuth, useSignature } from '../AuthContext'
import * as DocumentPicker from 'expo-document-picker'
import * as FileSystem from 'expo-file-system/legacy'
import { WebView } from 'react-native-webview'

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

// Limpia etiquetas HTML para mostrar texto plano limpio sin código
function htmlToPlainText(str) {
  if (!str) return ''
  return String(str)
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*[\/]?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<tr[^>]*>/gi, '\n')
    .replace(/<td[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function getComposeEditorHtml() {
  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    min-height: 100%;
    background: #ffffff;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #1e293b;
  }
  #editor {
    min-height: 180px;
    padding: 12px 14px;
    font-size: 15px;
    line-height: 1.5;
    outline: none;
    word-break: break-word;
  }
  #editor:empty:before {
    content: 'Escribe tu mensaje...';
    color: #94a3b8;
  }
  img {
    max-width: 100%;
    height: auto;
    display: block;
    margin: 8px 0;
  }
  table {
    max-width: 100%;
    border-collapse: collapse;
  }
  blockquote {
    border-left: 3px solid #cbd5e1;
    margin: 8px 0;
    padding-left: 10px;
    color: #64748b;
  }
</style>
</head>
<body>
  <div id="editor" contenteditable="true"></div>
  <script>
    var editor = document.getElementById('editor');
    var savedRange = null;

    function saveSelection() {
      var sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        savedRange = sel.getRangeAt(0);
      }
    }
    function restoreSelection() {
      if (savedRange) {
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(savedRange);
      }
    }
    editor.addEventListener('keyup', saveSelection);
    editor.addEventListener('mouseup', saveSelection);
    editor.addEventListener('touchend', saveSelection);

    function sendContent() {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'CONTENT_CHANGE',
          html: editor.innerHTML,
          text: editor.innerText
        }));
      }
    }
    editor.addEventListener('input', sendContent);

    window.setHtml = function(html) {
      if (!editor) editor = document.getElementById('editor');
      if (editor) {
        editor.innerHTML = html || '';
        reportHeight();
      }
    };

    window.execCmd = function(command, value) {
      editor.focus();
      restoreSelection();
      document.execCommand(command, false, value || null);
      saveSelection();
      sendContent();
    };

    function reportHeight() {
      if (window.ReactNativeWebView) {
        var h = Math.max(document.body.scrollHeight, editor.scrollHeight, 180);
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'HEIGHT',
          height: h
        }));
      }
    }
    var ro = new ResizeObserver(reportHeight);
    ro.observe(document.body);
    window.addEventListener('load', reportHeight);
  </script>
</body>
</html>`
}

export default function ComposeScreen({ navigation, route }) {
  const { signature, signatureHtml } = useSignature()
  const [showCc, setShowCc] = useState(false)
  const [showBcc, setShowBcc] = useState(false)
  const [to, setTo] = useState('')
  const [cc, setCc] = useState('')
  const [bcc, setBcc] = useState('')
  const [subject, setSubject] = useState('')
  const [formatExpanded, setFormatExpanded] = useState(false)
  const [editorHeight, setEditorHeight] = useState(220)
  const [sigHeight, setSigHeight] = useState(160)
  const [quotedHtml, setQuotedHtml] = useState(route?.params?.quotedHtml || '')
  const [showQuote, setShowQuote] = useState(false)
  const [attachments, setAttachments] = useState([])
  const [sending, setSending] = useState(false)
  const [draftSaved, setDraftSaved] = useState(false)

  const loadedRef = useRef(false)
  const editorWebViewRef = useRef(null)
  const bodyHtmlRef = useRef('')
  const bodyTextRef = useRef('')
  const serverDraftIdRef = useRef(route?.params?.draftId || '')
  const inReplyToRef = useRef(route?.params?.inReplyTo || '')
  const referencesRef = useRef(route?.params?.references || '')
  const threadIdRef = useRef(route?.params?.threadId || '')
  const autoSaveTimerRef = useRef(null)
  const draftSavedTimerRef = useRef(null)

  const toRef = useRef('')
  const ccRef = useRef('')
  const bccRef = useRef('')
  const subjectRef = useRef('')
  const attachmentsRef = useRef([])
  const quotedHtmlRef = useRef('')

  useEffect(() => { toRef.current = to }, [to])
  useEffect(() => { ccRef.current = cc }, [cc])
  useEffect(() => { bccRef.current = bcc }, [bcc])
  useEffect(() => { subjectRef.current = subject }, [subject])
  useEffect(() => { attachmentsRef.current = attachments }, [attachments])
  useEffect(() => { quotedHtmlRef.current = quotedHtml }, [quotedHtml])

  const editorSource = useMemo(() => ({
    html: getComposeEditorHtml(),
    baseUrl: getServer() || 'https://mail.mipremiumx.com'
  }), [])

  const handleEditorLoaded = () => {
    if (bodyHtmlRef.current) {
      editorWebViewRef.current?.injectJavaScript(`window.setHtml && window.setHtml(${JSON.stringify(bodyHtmlRef.current)}); true;`)
    }
  }

  const runFormatCmd = (cmd, val) => {
    const code = `window.execCmd && window.execCmd('${cmd}', ${val ? JSON.stringify(val) : 'null'}); true;`
    editorWebViewRef.current?.injectJavaScript(code)
  }

  // Guardado de borrador (AsyncStorage local y sincronización con servidor)
  const saveDraft = useCallback(async (manual = false) => {
    if (!loadedRef.current) return
    const as = await getAsyncStorage()
    const curTo = toRef.current || ''
    const curCc = ccRef.current || ''
    const curBcc = bccRef.current || ''
    const curSubject = subjectRef.current || ''
    const curAtts = attachmentsRef.current || []
    const curQuoted = quotedHtmlRef.current || ''
    const curHtml = bodyHtmlRef.current || ''
    const curText = bodyTextRef.current || ''

    const hasContent = curTo || curCc || curBcc || curSubject || curHtml.trim() || curText.trim() || curAtts.length > 0
    if (!hasContent) return

    // 1. Guardar copia local en AsyncStorage
    try {
      if (as) {
        await as.setItem(DRAFT_KEY, JSON.stringify({
          to: curTo,
          cc: curCc,
          bcc: curBcc,
          subject: curSubject,
          bodyHtml: curHtml,
          bodyText: curText,
          quotedHtml: curQuoted,
          attachments: curAtts,
          serverDraftId: serverDraftIdRef.current,
          savedAt: Date.now(),
        }))
      }
    } catch {}

    // 2. Guardar en el servidor para que aparezca en la carpeta Borradores
    try {
      const res = await saveDraftApi({
        from: getUser(),
        to: curTo,
        cc: curCc,
        bcc: curBcc,
        subject: curSubject,
        html: curHtml,
        text: curText,
        attachments: curAtts.length > 0 ? curAtts.map(a => ({
          filename: a.name,
          contentType: a.mimeType || 'application/octet-stream',
          content: a.base64,
        })) : undefined,
        draftId: serverDraftIdRef.current || undefined,
        inReplyTo: inReplyToRef.current || undefined,
        references: referencesRef.current || undefined,
        threadId: threadIdRef.current || undefined,
      })
      if (res && res.draft && res.draft.id) {
        serverDraftIdRef.current = res.draft.id
      }
      setDraftSaved(true)
      if (draftSavedTimerRef.current) clearTimeout(draftSavedTimerRef.current)
      draftSavedTimerRef.current = setTimeout(() => setDraftSaved(false), 2500)
      if (manual) Alert.alert('Borrador guardado', 'Tu borrador se ha guardado correctamente.')
    } catch (e) {
      console.warn('[Draft] Error guardando borrador:', e?.message)
      if (manual) Alert.alert('Borrador guardado', 'Guardado localmente en el dispositivo.')
    }
  }, [])

  const scheduleSilentAutoSave = useCallback(() => {
    if (!loadedRef.current) return
    clearTimeout(autoSaveTimerRef.current)
    autoSaveTimerRef.current = setTimeout(() => {
      saveDraft(false)
    }, 7000)
  }, [saveDraft])

  const handleEditorMessage = (e) => {
    try {
      const d = JSON.parse(e.nativeEvent.data)
      if (d.type === 'CONTENT_CHANGE') {
        bodyHtmlRef.current = d.html || ''
        bodyTextRef.current = d.text || ''
        scheduleSilentAutoSave()
      } else if (d.type === 'HEIGHT' && d.height) {
        setEditorHeight(Math.max(220, Math.min(d.height + 24, 1200)))
      }
    } catch {}
  }

  // Load draft or reply context on mount
  useEffect(() => {
    ;(async () => {
      // 1. Si viene en modo respuesta o reenvío, inicializar con esos datos
      const p = route?.params || {}
      if (p.replyMode) {
        if (p.replyTo) setTo(p.replyTo)
        if (p.replyCc) { setCc(p.replyCc); setShowCc(true) }
        if (p.replySubject) setSubject(p.replySubject)
        if (p.quotedHtml) setQuotedHtml(p.quotedHtml)
        bodyHtmlRef.current = ''
        bodyTextRef.current = ''
        editorWebViewRef.current?.injectJavaScript("window.setHtml && window.setHtml(''); true;")
        inReplyToRef.current = p.inReplyTo || ''
        referencesRef.current = p.references || ''
        threadIdRef.current = p.threadId || ''
        loadedRef.current = true
        return
      }

      // 2. Si viene un draftId de navegación, cargar desde el servidor
      const draftId = p.draftId
      if (draftId) {
        serverDraftIdRef.current = draftId
        try {
          const email = await getEmailDetail(draftId)
          if (email) {
            setTo(Array.isArray(email.to) ? email.to.join(', ') : (email.to || ''))
            setCc(Array.isArray(email.cc) ? email.cc.join(', ') : (email.cc || ''))
            setBcc(Array.isArray(email.bcc) ? email.bcc.join(', ') : (email.bcc || ''))
            setSubject(email.subject || '')
            const initH = email.html || (email.text ? email.text.replace(/\n/g, '<br>') : '')
            bodyHtmlRef.current = initH
            bodyTextRef.current = email.text || htmlToPlainText(initH)
            editorWebViewRef.current?.injectJavaScript(`window.setHtml && window.setHtml(${JSON.stringify(initH)}); true;`)
            setAttachments(email.attachments || [])
          }
        } catch {}
        loadedRef.current = true
        return
      }

      // 3. Cargar borrador local guardado si no es reply ni draftId
      const as = await getAsyncStorage()
      if (!as) { loadedRef.current = true; return }
      try {
        const raw = await as.getItem(DRAFT_KEY)
        if (raw) {
          const draft = JSON.parse(raw)
          if (draft.to) setTo(draft.to)
          if (draft.cc) setCc(draft.cc)
          if (draft.bcc) setBcc(draft.bcc)
          if (draft.subject) setSubject(draft.subject)
          if (draft.serverDraftId) serverDraftIdRef.current = draft.serverDraftId
          const initH = draft.bodyHtml || draft.html || (draft.body ? draft.body.replace(/\n/g, '<br>') : '')
          bodyHtmlRef.current = initH
          bodyTextRef.current = draft.bodyText || draft.body || htmlToPlainText(initH)
          editorWebViewRef.current?.injectJavaScript(`window.setHtml && window.setHtml(${JSON.stringify(initH)}); true;`)
          if (draft.quotedHtml) setQuotedHtml(draft.quotedHtml)
          if (draft.attachments) setAttachments(draft.attachments)
        }
      } catch {}
      loadedRef.current = true
    })()
  }, [route?.params?.draftId, route?.params?.replyMode])

  // Programar autoguardado silencioso cuando cambian los campos del formulario
  useEffect(() => {
    if (!loadedRef.current) return
    scheduleSilentAutoSave()
  }, [to, cc, bcc, subject, attachments, scheduleSilentAutoSave])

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

  const handleBack = () => {
    const curHtml = bodyHtmlRef.current || ''
    const curText = bodyTextRef.current || ''
    const hasContent = to || cc || bcc || subject || curHtml.trim() || curText.trim() || attachments.length > 0
    if (hasContent) {
      Alert.alert('Borrador', '¿Qué deseas hacer con este mensaje?', [
        { text: 'Seguir editando', style: 'cancel' },
        { text: 'Descartar', style: 'destructive', onPress: async () => {
          if (serverDraftIdRef.current) {
            try { await trashEmail(serverDraftIdRef.current) } catch {}
          }
          await clearDraft()
          setTo('')
          setCc('')
          setBcc('')
          setSubject('')
          bodyHtmlRef.current = ''
          bodyTextRef.current = ''
          serverDraftIdRef.current = ''
          setQuotedHtml('')
          setAttachments([])
          navigation.goBack()
        }},
        { text: 'Guardar borrador', onPress: async () => {
          await saveDraft(false)
          navigation.goBack()
        }},
      ])
    } else {
      navigation.goBack()
    }
  }

  const handleDiscard = async () => {
    Alert.alert('Descartar borrador', '¿Descartar este borrador? Se perderán los cambios.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: async () => {
        if (serverDraftIdRef.current) {
          try { await trashEmail(serverDraftIdRef.current) } catch {}
        }
        await clearDraft()
        setTo('')
        setCc('')
        setBcc('')
        setSubject('')
        bodyHtmlRef.current = ''
        bodyTextRef.current = ''
        serverDraftIdRef.current = ''
        setQuotedHtml('')
        setAttachments([])
        navigation.goBack()
      }}
    ])
  }

  const handleSend = async () => {
    if (!to || !subject) {
      Alert.alert('Error', 'Destinatario y asunto requeridos')
      return
    }
    setSending(true)
    try {
      const user = getUser()
      const toList = to.split(',').map(e => e.trim()).filter(Boolean)
      const ccList = cc ? cc.split(',').map(e => e.trim()).filter(Boolean) : undefined
      const bccList = bcc ? bcc.split(',').map(e => e.trim()).filter(Boolean) : undefined
      const atts = attachments.length > 0 ? attachments.map(a => ({
        filename: a.name,
        contentType: a.mimeType || 'application/octet-stream',
        content: a.base64,
      })) : undefined

      // Mensaje del usuario formateado en HTML (WYSIWYG)
      const currentHtml = bodyHtmlRef.current || ''
      const currentText = bodyTextRef.current || ''
      const userHtml = currentHtml || (currentText ? currentText.replace(/\n/g, '<br>') : '')
      let finalHtml = `<div>${userHtml}</div>`

      // Firma enriquecida real (se inserta limpia sin exponer código al redactar)
      if (signatureHtml && signatureHtml.trim()) {
        finalHtml += `<br><br>-- <br><div class="wm-signature" style="font-size:13px;line-height:1.5;">${signatureHtml}</div>`
      } else if (signature && signature.trim()) {
        finalHtml += `<br><br>-- <br><div style="white-space:pre-wrap;">${signature}</div>`
      }

      // Cita del mensaje original (al responder o reenviar)
      if (quotedHtml && quotedHtml.trim()) {
        finalHtml += `<br>${quotedHtml}`
      }

      // Alternativa de texto plano
      const plainSig = signature ? signature : htmlToPlainText(signatureHtml || '')
      let finalText = currentText || htmlToPlainText(currentHtml)
      if (plainSig) finalText += '\n\n-- \n' + plainSig
      if (quotedHtml) finalText += '\n\n' + htmlToPlainText(quotedHtml)

      await sendEmail(
        user,
        toList,
        subject,
        finalHtml,
        finalText,
        bccList,
        atts,
        ccList,
        inReplyToRef.current,
        referencesRef.current,
        undefined,
        threadIdRef.current
      )
      if (serverDraftIdRef.current) {
        try { await trashEmail(serverDraftIdRef.current) } catch {}
        serverDraftIdRef.current = ''
      }
      await clearDraft()
      bodyHtmlRef.current = ''
      bodyTextRef.current = ''
      setAttachments([])
      Alert.alert('Enviado', 'Correo enviado correctamente')
      navigation.goBack()
    } catch (e) {
      Alert.alert('Error', e.message || 'Error al enviar')
    }
    setSending(false)
  }

  const pickFile = () => {
    Alert.alert('Adjuntar archivo', '¿Desde dónde deseas adjuntar el archivo?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: '📂 Archivo local', onPress: pickLocalFile },
      { text: '☁️ Drive (Nextcloud)', onPress: () => navigation.navigate('Drive') },
    ])
  }

  const pickLocalFile = async () => {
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
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" />
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={handleBack} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={styles.backText}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {route?.params?.replyMode === 'forward' ? 'Reenviar' : route?.params?.replyMode ? 'Responder' : 'Nuevo correo'}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <TouchableOpacity
            style={styles.saveHeaderBtn}
            onPress={() => saveDraft(true)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.saveHeaderBtnText}>💾</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.sendBtn, sending && styles.sendBtnDisabled]} onPress={handleSend} disabled={sending}>
            {sending ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.sendText}>Enviar</Text>}
          </TouchableOpacity>
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* Para */}
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Para</Text>
          <TextInput style={styles.input} value={to} onChangeText={setTo} placeholder="correo@ejemplo.com" autoCapitalize="none" keyboardType="email-address" />
        </View>

        {/* CC (colapsable) */}
        <View style={styles.fieldGroup}>
          <TouchableOpacity style={styles.ccToggle} onPress={() => setShowCc(!showCc)}>
            <Text style={[styles.label, { fontSize: 13 }]}>{showCc ? '▼' : '▶'} CC</Text>
          </TouchableOpacity>
          {showCc && (
            <TextInput style={styles.input} value={cc} onChangeText={setCc} placeholder="cc@ejemplo.com (opcional)" autoCapitalize="none" keyboardType="email-address" />
          )}
        </View>

        {/* CCO (colapsable) */}
        <View style={styles.fieldGroup}>
          <TouchableOpacity style={styles.ccToggle} onPress={() => setShowBcc(!showBcc)}>
            <Text style={[styles.label, { fontSize: 13 }]}>{showBcc ? '▼' : '▶'} CCO</Text>
          </TouchableOpacity>
          {showBcc && (
            <TextInput style={styles.input} value={bcc} onChangeText={setBcc} placeholder="cco@ejemplo.com (opcional)" autoCapitalize="none" keyboardType="email-address" />
          )}
        </View>

        {/* Asunto */}
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>Asunto</Text>
          <TextInput style={styles.input} value={subject} onChangeText={setSubject} placeholder="Asunto" />
        </View>

        {/* Mensaje con Editor WYSIWYG */}
        <View style={styles.editorSection}>
          <View style={styles.editorToolbar}>
            <TouchableOpacity
              style={styles.formatToggleBtn}
              onPress={() => setFormatExpanded(!formatExpanded)}
              activeOpacity={0.7}
            >
              <Text style={styles.formatToggleText}>
                {formatExpanded ? '▲ Ocultar formato' : 'Aa Barra de Formato (Word/Gmail) ▼'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.clipBtn} onPress={pickFile} activeOpacity={0.7}>
              <Text style={styles.clipBtnIcon}>📎</Text>
              <Text style={styles.clipBtnText}>Adjuntar</Text>
            </TouchableOpacity>
          </View>

          {formatExpanded && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.formatStrip}>
              <TouchableOpacity style={styles.formatToolBtn} onPress={() => runFormatCmd('bold')}>
                <Text style={[styles.formatToolText, { fontWeight: 'bold' }]}>B</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.formatToolBtn} onPress={() => runFormatCmd('italic')}>
                <Text style={[styles.formatToolText, { fontStyle: 'italic' }]}>I</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.formatToolBtn} onPress={() => runFormatCmd('underline')}>
                <Text style={[styles.formatToolText, { textDecorationLine: 'underline' }]}>U</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.formatToolBtn} onPress={() => runFormatCmd('strikeThrough')}>
                <Text style={[styles.formatToolText, { textDecorationLine: 'line-through' }]}>S</Text>
              </TouchableOpacity>
              <View style={styles.formatDivider} />
              <TouchableOpacity style={styles.formatChipBtn} onPress={() => runFormatCmd('fontSize', '2')}>
                <Text style={styles.formatChipText}>Pequeño</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.formatChipBtn} onPress={() => runFormatCmd('fontSize', '3')}>
                <Text style={styles.formatChipText}>Normal</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.formatChipBtn} onPress={() => runFormatCmd('fontSize', '5')}>
                <Text style={styles.formatChipText}>Grande</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.formatChipBtn} onPress={() => runFormatCmd('fontSize', '6')}>
                <Text style={styles.formatChipText}>Enorme</Text>
              </TouchableOpacity>
              <View style={styles.formatDivider} />
              <TouchableOpacity style={[styles.formatColorDot, { backgroundColor: '#000000' }]} onPress={() => runFormatCmd('foreColor', '#000000')} />
              <TouchableOpacity style={[styles.formatColorDot, { backgroundColor: '#1a73e8' }]} onPress={() => runFormatCmd('foreColor', '#1a73e8')} />
              <TouchableOpacity style={[styles.formatColorDot, { backgroundColor: '#d93025' }]} onPress={() => runFormatCmd('foreColor', '#d93025')} />
              <TouchableOpacity style={[styles.formatColorDot, { backgroundColor: '#1e8e3e' }]} onPress={() => runFormatCmd('foreColor', '#1e8e3e')} />
              <TouchableOpacity style={[styles.formatColorDot, { backgroundColor: '#e37400' }]} onPress={() => runFormatCmd('foreColor', '#e37400')} />
              <View style={styles.formatDivider} />
              <TouchableOpacity style={styles.formatToolBtn} onPress={() => runFormatCmd('justifyLeft')}>
                <Text style={styles.formatToolText}>⇤</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.formatToolBtn} onPress={() => runFormatCmd('justifyCenter')}>
                <Text style={styles.formatToolText}>≡</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.formatToolBtn} onPress={() => runFormatCmd('justifyRight')}>
                <Text style={styles.formatToolText}>⇥</Text>
              </TouchableOpacity>
              <View style={styles.formatDivider} />
              <TouchableOpacity style={styles.formatToolBtn} onPress={() => runFormatCmd('insertUnorderedList')}>
                <Text style={styles.formatToolText}>• ≡</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.formatToolBtn} onPress={() => runFormatCmd('insertOrderedList')}>
                <Text style={styles.formatToolText}>1. ≡</Text>
              </TouchableOpacity>
              <View style={styles.formatDivider} />
              <TouchableOpacity style={styles.formatChipBtn} onPress={() => runFormatCmd('removeFormat')}>
                <Text style={styles.formatChipText}>🧹 Limpiar</Text>
              </TouchableOpacity>
            </ScrollView>
          )}

          <View style={[styles.editorBox, { minHeight: 200, height: editorHeight }]}>
            <WebView
              ref={editorWebViewRef}
              source={editorSource}
              style={{ flex: 1, backgroundColor: '#ffffff' }}
              scrollEnabled={false}
              originWhitelist={['*']}
              onMessage={handleEditorMessage}
              onLoadEnd={handleEditorLoaded}
            />
          </View>
        </View>

        {/* Tarjeta de Firma */}
        {(signatureHtml || signature) ? (
          <View style={styles.signatureCard}>
            <View style={styles.signatureHeaderRow}>
              <Text style={styles.signatureBadge}>✍️ Tu Firma</Text>
            </View>
            {signatureHtml ? (
              <View style={{ height: sigHeight, borderRadius: 8, borderWidth: 1, borderColor: '#e2e8f0', overflow: 'hidden', backgroundColor: '#fff' }}>
                <WebView
                  source={{
                    html: `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1.0"><style>body{margin:0;padding:8px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:13px;color:#334155;line-height:1.4;word-break:break-word;}img{max-width:100%;height:auto;display:block;margin:6px 0;}table{max-width:100%;border-collapse:collapse;}</style></head><body>${signatureHtml}<script>function report(){var h=Math.max(document.body.scrollHeight,document.documentElement.scrollHeight,120);window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({type:'SIG_HEIGHT',height:h}));}window.addEventListener('load',report);setTimeout(report,300);setTimeout(report,1000);</script></body></html>`,
                    baseUrl: getServer() || 'https://mail.mipremiumx.com'
                  }}
                  style={{ flex: 1, backgroundColor: 'transparent' }}
                  scrollEnabled={true}
                  nestedScrollEnabled={true}
                  originWhitelist={['*']}
                  onMessage={(e) => {
                    try {
                      const d = JSON.parse(e.nativeEvent.data)
                      if (d.type === 'SIG_HEIGHT' && d.height) {
                        setSigHeight(Math.min(Math.max(d.height + 20, 140), 380))
                      }
                    } catch {}
                  }}
                />
              </View>
            ) : (
              <ScrollView style={{ maxHeight: 180 }} nestedScrollEnabled={true}>
                <Text style={styles.signaturePreview}>{signature}</Text>
              </ScrollView>
            )}
          </View>
        ) : null}

        {/* Tarjeta de Mensaje Citado (al responder o reenviar) */}
        {quotedHtml ? (
          <View style={styles.quoteCard}>
            <TouchableOpacity
              style={styles.quoteHeader}
              onPress={() => setShowQuote(!showQuote)}
              activeOpacity={0.7}
            >
              <Text style={styles.quoteTitle}>
                {route?.params?.replyMode === 'forward' ? '📋 Mensaje reenviado' : '↩ Mensaje citado'}
              </Text>
              <Text style={styles.quoteToggle}>{showQuote ? 'Ocultar ▲' : 'Ver detalle ▼'}</Text>
            </TouchableOpacity>
            {showQuote && (
              <Text style={styles.quotePreviewText}>
                {htmlToPlainText(quotedHtml)}
              </Text>
            )}
          </View>
        ) : null}

        {/* Archivos adjuntos seleccionados */}
        {attachments.length > 0 ? (
          <View style={{ marginBottom: 12 }}>
            <Text style={[styles.label, { fontSize: 12, marginBottom: 4 }]}>Archivos adjuntos ({attachments.length})</Text>
            {attachments.map((att, i) => (
              <View key={i} style={styles.attItem}>
                <Text style={styles.attName} numberOfLines={1}>{att.name}</Text>
                <Text style={styles.attSize}>{formatSize(att.size)}</Text>
                <TouchableOpacity onPress={() => removeAttachment(i)}>
                  <Text style={styles.attRemove}>✕</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        ) : null}

        {draftSaved ? <Text style={styles.draftHint}>✓ Borrador guardado automáticamente</Text> : null}

        {/* Botones inferior */}
        <View style={styles.bottomBar}>
          <TouchableOpacity style={styles.bottomBtn} onPress={() => saveDraft(true)}>
            <Text style={styles.bottomBtnText}>💾 Guardar borrador</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.bottomBtn} onPress={handleDiscard}>
            <Text style={[styles.bottomBtnText, { color: '#d32f2f' }]}>Descartar</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  backBtn: { padding: 8 },
  backText: { fontSize: 22, color: '#1a73e8' },
  headerTitle: { flex: 1, fontSize: 18, fontWeight: '700', color: '#0f172a', textAlign: 'center' },
  saveHeaderBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: '#f1f5f9' },
  saveHeaderBtnText: { fontSize: 16 },
  sendBtn: { backgroundColor: '#1a73e8', borderRadius: 6, paddingHorizontal: 14, paddingVertical: 6, marginLeft: 4 },
  sendBtnDisabled: { opacity: 0.6 },
  sendText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  scroll: { padding: 16 },
  fieldGroup: { marginBottom: 12 },
  label: { fontSize: 13, fontWeight: '600', color: '#333', marginBottom: 6 },
  ccToggle: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, fontSize: 15, backgroundColor: '#fff' },
  editorSection: { marginBottom: 12 },
  editorToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  formatToggleBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: '#f1f5f9',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  formatToggleText: { fontSize: 12, fontWeight: '700', color: '#1a73e8' },
  clipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: '#f1f5f9',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 4,
  },
  clipBtnIcon: { fontSize: 14 },
  clipBtnText: { fontSize: 12, fontWeight: '600', color: '#1e293b' },
  formatStrip: {
    paddingHorizontal: 6,
    paddingVertical: 6,
    backgroundColor: '#f8fafc',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 6,
    flexDirection: 'row',
  },
  formatToolBtn: {
    width: 34,
    height: 34,
    borderRadius: 6,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  formatToolText: { fontSize: 14, color: '#1e293b' },
  formatChipBtn: {
    paddingHorizontal: 10,
    height: 34,
    borderRadius: 6,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  formatChipText: { fontSize: 12, color: '#1e293b', fontWeight: '500' },
  formatColorDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    marginRight: 8,
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  formatDivider: {
    width: 1,
    height: 24,
    backgroundColor: '#e2e8f0',
    marginHorizontal: 6,
    alignSelf: 'center',
  },
  editorBox: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#ddd',
    overflow: 'hidden',
    backgroundColor: '#fff',
  },
  attachRow: { marginTop: 12 },
  attachBtn: { padding: 10, borderRadius: 8, borderWidth: 1, borderColor: '#1a73e8', borderStyle: 'dashed', alignItems: 'center' },
  attachBtnText: { color: '#1a73e8', fontSize: 14, fontWeight: '500' },
  attItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#e8f0fe', borderRadius: 8, padding: 8, marginTop: 6 },
  attName: { flex: 1, fontSize: 13, color: '#333' },
  attSize: { fontSize: 11, color: '#666', marginRight: 8 },
  attRemove: { fontSize: 16, color: '#d32f2f', fontWeight: '600', paddingLeft: 4 },
  signatureCard: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
  },
  signatureHeaderRow: { marginBottom: 4 },
  signatureBadge: { fontSize: 11, fontWeight: '700', color: '#1a73e8', textTransform: 'uppercase' },
  signaturePreview: { fontSize: 12, color: '#64748b', fontStyle: 'italic', lineHeight: 18 },
  quoteCard: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
  },
  quoteHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  quoteTitle: { fontSize: 12, fontWeight: '700', color: '#475569' },
  quoteToggle: { fontSize: 11, color: '#1a73e8', fontWeight: '600' },
  quotePreviewText: { fontSize: 12, color: '#64748b', marginTop: 8, lineHeight: 18 },
  draftHint: { textAlign: 'center', color: '#4caf50', fontSize: 12, marginTop: 8 },
  bottomBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
  },
  bottomBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8, borderWidth: 1, borderColor: '#1a73e8' },
  bottomBtnText: { color: '#1a73e8', fontSize: 14, fontWeight: '600' },
})
