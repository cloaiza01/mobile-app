import React, { useState, useEffect, useRef, useCallback } from 'react'
import { View, Text, FlatList, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, Alert, AppState, ActivityIndicator, Image, Modal, ScrollView, Keyboard, Linking, StatusBar } from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import { useAuth } from '../AuthContext'
import { useFocusEffect } from '@react-navigation/native'
import * as Notifications from 'expo-notifications'
import * as DocumentPicker from 'expo-document-picker'
import * as ImagePicker from 'expo-image-picker'
import * as FileSystem from 'expo-file-system/legacy'

import { WebView } from 'react-native-webview'

function waApi(server, token, path, opts = {}) {
  const base = (server || '').replace(/\/+$/, '')
  const url = base + '/api' + path
  const headers = { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }
  return fetch(url, { ...opts, headers }).then(r => {
    if (r.status === 401) throw new Error('Unauthorized')
    return r.json()
  })
}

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

function fmtTime(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  const now = new Date()
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }
  return d.toLocaleDateString([], { day: '2-digit', month: '2-digit' })
}

function shortPhone(p) {
  if (!p) return ''
  return p.replace(/^521?/, '').replace(/(\d{3})(\d{3})(\d{4})$/, '$1 $2 $3')
}

function renderMediaPreview(media) {
  if (!media) return null
  if (media.type === 'video') {
    return (
      <WebView
        source={{ html: [
          '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=5,user-scalable=yes">',
          '<div style="display:flex;align-items:center;justify-content:center;width:100vw;height:100vh;background:black">',
          '<video controls style="max-width:100%;max-height:100%" src="', media.url || '', '"></video>',
          '</div>',
        ].join('') }}
        style={{ flex: 1, backgroundColor: 'transparent' }}
      />
    )
  }
  return (
    <WebView
      source={{ html: [
        '<meta name="viewport" content="width=device-width,initial-scale=1">',
        '<div style="display:flex;align-items:center;justify-content:center;width:100vw;height:100vh;background:black">',
        '<audio controls style="width:90%" src="', media.url, '"></audio>',
        '</div>',
      ].join('') }}
      style={{ flex: 1, backgroundColor: 'transparent' }}
    />
  )
}

export default function WhatsAppScreen({ route }) {
  const { token, server, user } = useAuth()
  const [convs, setConvs] = useState([])
  const [selectedPhone, setSelectedPhone] = useState(route?.params?.phone || null)
  const [messages, setMessages] = useState([])
  const [inputText, setInputText] = useState('')
  const [sending, setSending] = useState(false)
  const [assigning, setAssigning] = useState(null)
  const flatListRef = useRef(null)
  const intervalRef = useRef(null)

  const loadConvs = useCallback(async () => {
    try {
      let path = '/whatsapp/conversations'
      const params = []
      if (waFilters.dateFrom) params.push('dateFrom=' + encodeURIComponent(waFilters.dateFrom))
      if (waFilters.dateTo) params.push('dateTo=' + encodeURIComponent(waFilters.dateTo))
      if (params.length) path += '?' + params.join('&')
      const data = await waApi(server, token, path)
      if (Array.isArray(data)) setConvs(data)
    } catch {}
  }, [token, server, waFilters])

  const loadMessages = useCallback(async (phone) => {
    if (!phone) return
    try {
      const data = await waApi(server, token, '/whatsapp/conversations/' + encodeURIComponent(phone) + '/messages')
      if (Array.isArray(data)) setMessages(data)
    } catch {}
  }, [token, server])

  useEffect(() => {
    const p = route?.params?.phone
    if (p && p !== selectedPhone) {
      setSelectedPhone(p)
      loadMessages(p)
    }
  }, [route?.params?.phone])

  useEffect(() => {
    loadConvs()
    if (selectedPhone) loadMessages(selectedPhone)
    intervalRef.current = setInterval(() => {
      loadConvs()
      if (selectedPhone) loadMessages(selectedPhone)
    }, 3000)
    return () => clearInterval(intervalRef.current)
  }, [loadConvs, loadMessages, selectedPhone])

  const selectConv = (phone) => {
    if (convSelectionMode) {
      toggleConvSelection(phone)
      return
    }
    setSelectedPhone(phone)
    setContactDisplayName('')
    loadMessages(phone)
  }

  const toggleConvSelection = (phone) => {
    const next = new Set(convSelectedIds)
    if (next.has(phone)) next.delete(phone)
    else next.add(phone)
    if (next.size === 0) {
      setConvSelectionMode(false)
      setConvSelectedIds(new Set())
    } else {
      setConvSelectedIds(next)
      setConvSelectionMode(true)
    }
  }

  const startConvSelection = (phone) => {
    setConvSelectionMode(true)
    setConvSelectedIds(new Set([phone]))
  }

  const batchDeleteConvs = async () => {
    const phones = Array.from(convSelectedIds)
    if (phones.length === 0) return
    Alert.alert('Eliminar conversaciones', `¿Eliminar ${phones.length} conversación(es)?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar', style: 'destructive',
        onPress: async () => {
          for (const phone of phones) {
            try {
              await waApi(server, token, '/whatsapp/conversations/' + encodeURIComponent(phone), { method: 'DELETE' })
            } catch {}
          }
          setConvSelectionMode(false)
          setConvSelectedIds(new Set())
          loadConvs()
          if (selectedPhone && convSelectedIds.has(selectedPhone)) {
            setSelectedPhone(null)
            setMessages([])
          }
        },
      },
    ])
  }

  const assignConv = async (phone) => {
    setAssigning(phone)
    try {
      await waApi(server, token, '/whatsapp/assign', {
        method: 'POST',
        body: JSON.stringify({ phone }),
      })
      loadConvs()
    } catch (e) {
      Alert.alert('Error', e.message)
    }
    setAssigning(null)
  }

  const [assignFilter, setAssignFilter] = useState('all')
  const [waFilterModalVisible, setWaFilterModalVisible] = useState(false)
  const [waFilters, setWaFilters] = useState({ dateFrom: '', dateTo: '' })
  const [waTempFilters, setWaTempFilters] = useState({ dateFrom: '', dateTo: '' })
  const [showWaDateFrom, setShowWaDateFrom] = useState(false)
  const [showWaDateTo, setShowWaDateTo] = useState(false)
  const [transferModalVisible, setTransferModalVisible] = useState(false)
  const [transferPhone, setTransferPhone] = useState(null)
  const [users, setUsers] = useState([])
  const [deletingId, setDeletingId] = useState(null)
  const [msgSelectedIds, setMsgSelectedIds] = useState(new Set())
  const [msgSelectionMode, setMsgSelectionMode] = useState(false)
  const [convSelectedIds, setConvSelectedIds] = useState(new Set())
  const [convSelectionMode, setConvSelectionMode] = useState(false)

  const deleteMsg = async (id) => {
    if (!id) return
    Alert.alert('Eliminar mensaje', '¿Eliminar este mensaje?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar', style: 'destructive',
        onPress: async () => {
          setDeletingId(id)
          try {
            await waApi(server, token, '/whatsapp/messages/' + encodeURIComponent(id), { method: 'DELETE' })
            if (selectedPhone) loadMessages(selectedPhone)
          } catch (e) {
            Alert.alert('Error', e.message)
          }
          setDeletingId(null)
        },
      },
    ])
  }

  const toggleMsgSelection = (id) => {
    const next = new Set(msgSelectedIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    if (next.size === 0) {
      setMsgSelectionMode(false)
      setMsgSelectedIds(new Set())
    } else {
      setMsgSelectedIds(next)
    }
  }

  const startMsgSelection = (id) => {
    setMsgSelectionMode(true)
    setMsgSelectedIds(new Set([id]))
  }

  const batchDeleteMsgs = async () => {
    const ids = Array.from(msgSelectedIds)
    if (ids.length === 0) return
    Alert.alert('Eliminar mensajes', `¿Eliminar ${ids.length} mensaje(s)?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar', style: 'destructive',
        onPress: async () => {
          for (const id of ids) {
            try {
              await waApi(server, token, '/whatsapp/messages/' + encodeURIComponent(id), { method: 'DELETE' })
            } catch {}
          }
          setMsgSelectionMode(false)
          setMsgSelectedIds(new Set())
          if (selectedPhone) loadMessages(selectedPhone)
        },
      },
    ])
  }

  // ── Add contact ──
  const [contactModalVisible, setContactModalVisible] = useState(false)
  const [contactName, setContactName] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [contactCompany, setContactCompany] = useState('')
  const [savingContact, setSavingContact] = useState(false)
  const [contactDisplayName, setContactDisplayName] = useState('')
  const [previewImage, setPreviewImage] = useState(null)
  const [previewMedia, setPreviewMedia] = useState(null)

  useFocusEffect(
    useCallback(() => {
      Notifications.dismissAllNotificationsAsync().catch(() => {})
    }, [])
  )

  const getContactNameByPhone = async (phone) => {
    try {
      const contacts = await waApi(server, token, '/contacts')
      const match = Array.isArray(contacts) ? contacts.find(c => {
        const clean = p => (p||'').replace(/\D/g,'')
        return clean(c.phone) === clean(phone) || clean(c.phone2) === clean(phone)
      }) : null
      if (match?.company) return match.company
      if (match?.name) return match.name
      const data = await waApi(server, token, '/forja-prospect/' + encodeURIComponent(phone))
      if (data?.company) return data.company
      if (data?.name) return data.name
    } catch {}
    return ''
  }
  const openContactModal = async () => {
    const companyName = await getContactNameByPhone(selectedPhone)
    setContactName('')
    setContactPhone(selectedPhone || '')
    setContactEmail('')
    setContactCompany(companyName)
    setContactModalVisible(true)
  }

  const saveContact = async () => {
    if (!contactName.trim()) { Alert.alert('Error', 'El nombre es obligatorio'); return }
    setSavingContact(true)
    try {
      const r = await waApi(server, token, '/contacts', {
        method: 'POST',
        body: JSON.stringify({ name: contactName.trim(), phone: contactPhone, email: contactEmail.trim(), company: contactCompany.trim() }),
      })
      if (r && r.id) {
        setContactDisplayName(contactName.trim())
        setContactModalVisible(false)
      } else {
        Alert.alert('Error', r?.error || 'No se pudo agregar el contacto')
      }
    } catch (e) {
      Alert.alert('Error', e.message)
    }
    setSavingContact(false)
  }

  // ── Calendar scheduling ──
  const [calModalVisible, setCalModalVisible] = useState(false)
  const [calTitle, setCalTitle] = useState('')
  const [calDate, setCalDate] = useState(new Date())
  const [calStart, setCalStart] = useState(new Date())
  const [calEnd, setCalEnd] = useState(new Date(Date.now() + 3600000))
  const [calDesc, setCalDesc] = useState('')
  const [showDatePicker, setShowDatePicker] = useState(false)
  const [showStartPicker, setShowStartPicker] = useState(false)
  const [showEndPicker, setShowEndPicker] = useState(false)
  const [scheduling, setScheduling] = useState(false)

  const openCalModal = async () => {
    const name = await getContactNameByPhone(selectedPhone)
    setCalTitle(name + ' - ' + selectedPhone)
    setCalDate(new Date())
    setCalStart(new Date())
    setCalEnd(new Date(Date.now() + 3600000))
    setCalDesc('')
    setCalModalVisible(true)
  }

  const saveCalendarEvent = async () => {
    if (!calDate || !calStart || !calEnd) { Alert.alert('Error', 'Completa fecha y hora'); return }
    const pad = (n) => n.toString().padStart(2, '0')
    const start = calDate.getFullYear() + '-' + pad(calDate.getMonth()+1) + '-' + pad(calDate.getDate()) +
      'T' + pad(calStart.getHours()) + ':' + pad(calStart.getMinutes()) + ':00'
    const end = calDate.getFullYear() + '-' + pad(calDate.getMonth()+1) + '-' + pad(calDate.getDate()) +
      'T' + pad(calEnd.getHours()) + ':' + pad(calEnd.getMinutes()) + ':00'
    setScheduling(true)
    try {
      const r = await waApi(server, token, '/calendar', {
        method: 'POST',
        body: JSON.stringify({ title: calTitle || 'WhatsApp', description: calDesc, start, end, color: '#25d366' }),
      })
      if (r && r.id) {
        Alert.alert('✅ Agendado', 'Evento creado en el calendario')
        setCalModalVisible(false)
      } else {
        Alert.alert('Error', r?.error || 'No se pudo agendar')
      }
    } catch (e) {
      Alert.alert('Error', e.message)
    }
    setScheduling(false)
  }

  const sendMsg = async () => {
    const text = inputText.trim()
    if (!selectedPhone || sending) return
    if (!text && !pendingFile) return
    setSending(true)
    const file = pendingFile
    setInputText('')
    setPendingFile(null)
    try {
      if (file) {
        const base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 })
        const uploadRes = await waApi(server, token, '/whatsapp/upload-media', {
          method: 'POST',
          body: JSON.stringify({ filename: file.name, mimeType: file.mimeType, base64 }),
        })
        if (!uploadRes.ok) { Alert.alert('Error', 'No se pudo subir el archivo'); setSending(false); return }
        const mediaUrl = '/api/wa-media/' + uploadRes.filename
        const mediaType = file.mimeType?.startsWith('image/') ? 'image' : 'document'
        await waApi(server, token, '/whatsapp/send-media', {
          method: 'POST',
          body: JSON.stringify({ phone: selectedPhone, text, mediaType, mediaUrl, mediaFilename: file.name }),
        })
      } else {
        await waApi(server, token, '/whatsapp/send', {
          method: 'POST',
          body: JSON.stringify({ phone: selectedPhone, text }),
        })
      }
      loadMessages(selectedPhone)
      loadConvs()
    } catch (e) {
      Alert.alert('Error', e.message)
    }
    setSending(false)
  }

  const [pendingFile, setPendingFile] = useState(null)

  const pickFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true })
      if (result.canceled) return
      const file = result.assets[0]
      if (!isAllowedFile(file.name, file.mimeType)) {
        Alert.alert('Archivo no permitido', 'Solo se permiten: PDF, Word, Excel, PowerPoint, imágenes y videos.')
        return
      }
      setPendingFile({ uri: file.uri, name: file.name, mimeType: file.mimeType, size: file.size })
    } catch (e) {
      Alert.alert('Error', 'No se pudo seleccionar archivo')
    }
  }

  const pickImage = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (status !== 'granted') { Alert.alert('Permiso', 'Se necesita acceso a la galería'); return }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 0.8 })
      if (result.canceled) return
      const asset = result.assets[0]
      const ext = asset.uri.split('.').pop() || 'jpg'
      setPendingFile({ uri: asset.uri, name: 'image.' + ext, mimeType: asset.mimeType || 'image/jpeg', size: asset.fileSize || 0 })
    } catch (e) {
      Alert.alert('Error', 'No se pudo seleccionar imagen')
    }
  }

  const takePhoto = async () => {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync()
      if (status !== 'granted') { Alert.alert('Permiso', 'Se necesita acceso a la cámara'); return }
      const result = await ImagePicker.launchCameraAsync({ quality: 0.8 })
      if (result.canceled) return
      const asset = result.assets[0]
      const ext = asset.uri.split('.').pop() || 'jpg'
      setPendingFile({ uri: asset.uri, name: 'photo.' + ext, mimeType: asset.mimeType || 'image/jpeg', size: asset.fileSize || 0 })
    } catch (e) {
      Alert.alert('Error', 'No se pudo tomar la foto')
    }
  }

  const mediaUrl = (m) => {
    const u = m.mediaUrl || m.url
    if (!u) return null
    if (u.startsWith('http')) return u
    const base = (server || '').replace(/\/+$/, '')
    if (u.startsWith('/api/')) return base + u
    if (u.startsWith('/wa-media/')) return base + '/api' + u
    return base + (u.startsWith('/') ? u : '/api/wa-media/' + u)
  }

  const renderTextWithLinks = (text, textStyle = {}) => {
    if (!text) return null
    const urlRegex = /(https?:\/\/[^\s]+|www\.[^\s]+)/gi
    const parts = text.split(urlRegex)

    return (
      <Text selectable={true} style={textStyle}>
        {parts.map((part, index) => {
          if (part.match(urlRegex)) {
            const url = part.startsWith('www.') ? `http://${part}` : part
            return (
              <Text
                key={index}
                selectable={true}
                style={{ color: '#38bdf8', textDecorationLine: 'underline', fontWeight: '600' }}
                onPress={() => Linking.openURL(url).catch(() => {})}
              >
                {part}
              </Text>
            )
          }
          return part
        })}
      </Text>
    )
  }

  const renderMsg = ({ item }) => {
    const url = mediaUrl(item)
    const ext = (url || '').split('.').pop()?.toLowerCase() || ''
    const isImg = item.type === 'image' || ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)
    const isVid = item.type === 'video' || ['mp4', 'mkv', 'mov', '3gp'].includes(ext)
    const isAud = item.type === 'audio' || (item.mediaUrl && (item.mediaUrl.endsWith('.mp3') || item.mediaUrl.endsWith('.ogg') || item.mediaUrl.endsWith('.m4a') || item.mediaUrl.endsWith('.aac'))) || ['mp3', 'ogg', 'm4a', 'aac', 'wav'].includes(ext)
    const isDoc = (item.type === 'document' || (!isImg && !isVid && !isAud && url))
    const checked = msgSelectedIds.has(item.id)
    const authHeader = token ? { Authorization: 'Bearer ' + token } : {}

    return (
      <View
        style={{ flexDirection: 'row', alignItems: 'center' }}
      >
        {msgSelectionMode && (
          <TouchableOpacity onPress={() => toggleMsgSelection(item.id)} style={{ paddingLeft: 4, paddingRight: 8 }}>
            <Text style={{ fontSize: 22, color: checked ? '#38bdf8' : '#475569' }}>{checked ? '\u2611' : '\u2610'}</Text>
          </TouchableOpacity>
        )}
        <View style={[s.msgRow, item.direction === 'inbound' ? s.rowIn : s.rowOut, { flex: 1 }]}>
          <View style={[s.msgBubble, item.direction === 'inbound' ? s.msgIn : s.msgOut]}>
            {isImg && url ? (
              <TouchableOpacity onPress={() => setPreviewImage(url)} activeOpacity={0.8}>
                <Image source={{ uri: url, headers: authHeader }} style={{ width: 200, height: 150, borderRadius: 8, marginBottom: 4 }} resizeMode="cover" />
              </TouchableOpacity>
            ) : null}
            {isVid && url ? (
              <TouchableOpacity onPress={() => setPreviewMedia({ type: 'video', url })} style={{ width: 200, height: 150, borderRadius: 8, marginBottom: 4, backgroundColor: '#0f172a', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 40 }}>▶️</Text>
                <Text style={{ color: '#94a3b8', fontSize: 11, marginTop: 4 }}>Ver video</Text>
              </TouchableOpacity>
            ) : null}
            {isAud && url ? (
              <TouchableOpacity onPress={() => setPreviewMedia({ type: 'audio', url })} style={s.audioLink}>
                <Text style={s.audioText}>🎵 {item.mediaFilename || 'Audio'}</Text>
              </TouchableOpacity>
            ) : null}
            {isDoc && !isAud && url ? (
              <TouchableOpacity style={s.docLink} onPress={async () => {
                try {
                  const fileName = item.mediaFilename || ('documento_' + (item.id || Date.now()) + (ext ? '.' + ext : ''))
                  const cacheUri = FileSystem.cacheDirectory + fileName
                  const dl = await FileSystem.downloadAsync(url, cacheUri, { headers: authHeader })
                  if (dl.status === 200) {
                    const cUri = await FileSystem.getContentUriAsync(dl.uri)
                    await Linking.openURL(cUri)
                  } else {
                    Alert.alert('Error', 'No se pudo descargar el archivo (Status ' + dl.status + ')')
                  }
                } catch (e) {
                  Alert.alert('Error', 'No se pudo abrir: ' + e.message)
                }
              }}>
                <Text style={s.docText}>📄 {item.mediaFilename || 'Documento'}</Text>
              </TouchableOpacity>
            ) : null}
            {item.text ? (
              renderTextWithLinks(item.text, { color: '#e2e8f0', fontSize: 15 })
            ) : null}
            <View style={s.msgFooter}>
              <Text style={{ color: '#64748b', fontSize: 10 }}>{fmtTime(item.timestamp)}</Text>
            </View>
          </View>
          {!msgSelectionMode && (
            <TouchableOpacity onPress={() => deleteMsg(item.id)} style={s.delBtn} disabled={deletingId === item.id}>
              {deletingId === item.id ? (
                <ActivityIndicator size="small" color="#ef4444" />
              ) : (
                <Text style={{ color: '#ef4444', fontSize: 14, opacity: 0.5 }}>🗑️</Text>
              )}
            </TouchableOpacity>
          )}
        </View>
      </View>
    )
  }

  if (!selectedPhone) {
    const me = user || ''
    const filtered = convs.filter(c => {
      if (assignFilter === 'me') return c.assignedTo === me
      if (assignFilter === 'none') return !c.assignedTo
      return true
    })
    const transUsers = users.length > 0 ? users.map(u => u.email) : [...new Set(convs.filter(c => c.assignedTo).map(c => c.assignedTo))]
    return (
      <View style={s.container}>
        <View style={s.header}>
          <Text style={s.headerTitle}>WhatsApp</Text>
          <TouchableOpacity onPress={() => { setWaTempFilters({...waFilters}); setWaFilterModalVisible(true) }} style={{padding: 6}}>
            <Text style={{fontSize: 18}}>🔍</Text>
          </TouchableOpacity>
        </View>
        <View style={s.filterRow}>
          <TouchableOpacity style={[s.filterBtn, assignFilter === 'all' && s.filterBtnActive]} onPress={() => setAssignFilter('all')}>
            <Text style={[s.filterBtnText, assignFilter === 'all' && s.filterBtnTextActive]}>Todas</Text>
          </TouchableOpacity>
          {me ? (
            <TouchableOpacity style={[s.filterBtn, assignFilter === 'me' && s.filterBtnActive]} onPress={() => setAssignFilter('me')}>
              <Text style={[s.filterBtnText, assignFilter === 'me' && s.filterBtnTextActive]}>Mis</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={[s.filterBtn, assignFilter === 'none' && s.filterBtnActive]} onPress={() => setAssignFilter('none')}>
            <Text style={[s.filterBtnText, assignFilter === 'none' && s.filterBtnTextActive]}>Sin asignar</Text>
          </TouchableOpacity>
        </View>
        {convSelectionMode && (
          <View style={{ backgroundColor: '#1e293b', padding: 12, paddingTop: Platform.OS === 'ios' ? 50 : 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: '#334155' }}>
            <TouchableOpacity onPress={() => { setConvSelectionMode(false); setConvSelectedIds(new Set()) }}>
              <Text style={{ color: '#94a3b8', fontSize: 15 }}>Cancelar</Text>
            </TouchableOpacity>
            <Text style={{ color: '#e2e8f0', fontSize: 15, fontWeight: '600' }}>{convSelectedIds.size} seleccionado(s)</Text>
            <TouchableOpacity onPress={batchDeleteConvs}>
              <Text style={{ color: '#ef4444', fontSize: 15, fontWeight: '700' }}>Eliminar</Text>
            </TouchableOpacity>
          </View>
        )}
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.phone}
          style={{ flex: 1 }}
          ListEmptyComponent={<Text style={s.emptyText}>Sin conversaciones</Text>}
          renderItem={({ item }) => (
            <TouchableOpacity 
              style={[s.convItem, convSelectedIds.has(item.phone) && s.convItemSelected]} 
              onPress={() => selectConv(item.phone)}
              onLongPress={() => startConvSelection(item.phone)}
            >
              {convSelectionMode && (
                <View style={[s.convCheckbox, convSelectedIds.has(item.phone) && s.convCheckboxChecked]}>
                  {convSelectedIds.has(item.phone) && <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>✓</Text>}
                </View>
              )}
              <View style={s.convTop}>
                <Text style={s.convName} numberOfLines={1}>{item.name || shortPhone(item.phone)}</Text>
                <Text style={s.convTime}>{fmtTime(item.lastTimestamp)}</Text>
              </View>
              <Text style={s.convMsg} numberOfLines={1}>{item.lastMessage || ''}</Text>
              <View style={s.convMeta}>
                {item.assignedTo && (
                  <Text style={s.convAssigned} numberOfLines={1}>{item.assignedTo}</Text>
                )}
                {item.unread > 0 && (
                  <View style={s.badge}><Text style={s.badgeText}>{item.unread}</Text></View>
                )}
                <View style={s.convActionsRow}>
                  {!item.assignedTo ? (
                    <TouchableOpacity style={s.assignBtn} onPress={() => assignConv(item.phone)} disabled={assigning === item.phone}>
                      <Text style={s.assignBtnText}>{assigning === item.phone ? '...' : 'Asignar'}</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity style={s.transferBtn} onPress={async () => {
                      setTransferPhone(item.phone)
                      try {
                        const data = await waApi(server, token, '/users')
                        const list = Array.isArray(data) ? data.map(u => u.email) : transUsers
                        setUsers(list.length > 0 ? list : transUsers)
                      } catch { setUsers(transUsers) }
                      setTransferModalVisible(true)
                    }}>
                      <Text style={s.transferBtnText}>Transferir</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={s.deleteConvBtn}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    onPress={() => {
                      Alert.alert('Eliminar conversación', `¿Eliminar la conversación con ${item.name || item.phone}?`, [
                        { text: 'Cancelar', style: 'cancel' },
                        { text: 'Eliminar', style: 'destructive', onPress: async () => {
                          try {
                            await waApi(server, token, '/whatsapp/conversations/' + encodeURIComponent(item.phone), { method: 'DELETE' })
                            loadConvs()
                            if (convSelectedIds.has(item.phone)) {
                              setConvSelectedIds(prev => { const n = new Set(prev); n.delete(item.phone); return n })
                            }
                          } catch (e) { console.log('Delete conv error:', e) }
                        }}
                      ])
                    }}
                  >
                    <Text style={s.deleteConvBtnText}>✕</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableOpacity>
          )}
        />
        <Modal visible={waFilterModalVisible} transparent animationType="slide" onRequestClose={() => setWaFilterModalVisible(false)}>
          <View style={s.modalOverlay}>
            <View style={s.modalBox}>
              <Text style={s.modalTitle}>Filtros de fecha</Text>
              <Text style={s.inputLabel}>Fecha inicial</Text>
              <TouchableOpacity style={s.pickerBtn} onPress={() => setShowWaDateFrom(true)}>
                <Text style={{color: '#e2e8f0'}}>{waTempFilters.dateFrom || 'Seleccionar'}</Text>
              </TouchableOpacity>
              {showWaDateFrom && (
                <DateTimePicker value={waTempFilters.dateFrom ? new Date(waTempFilters.dateFrom) : new Date()} mode="date" display="default" onChange={(e, d) => { setShowWaDateFrom(false); if (d) setWaTempFilters(f => ({...f, dateFrom: d.toISOString().slice(0,10)})) }} />
              )}
              <Text style={s.inputLabel}>Fecha final</Text>
              <TouchableOpacity style={s.pickerBtn} onPress={() => setShowWaDateTo(true)}>
                <Text style={{color: '#e2e8f0'}}>{waTempFilters.dateTo || 'Seleccionar'}</Text>
              </TouchableOpacity>
              {showWaDateTo && (
                <DateTimePicker value={waTempFilters.dateTo ? new Date(waTempFilters.dateTo) : new Date()} mode="date" display="default" onChange={(e, d) => { setShowWaDateTo(false); if (d) setWaTempFilters(f => ({...f, dateTo: d.toISOString().slice(0,10)})) }} />
              )}
              <View style={{flexDirection: 'row', gap: 8, marginTop: 12}}>
                <TouchableOpacity style={s.modalCancelBtn} onPress={() => setWaFilterModalVisible(false)}>
                  <Text style={{color: '#94a3b8', fontSize: 14}}>Cancelar</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.modalSaveBtn} onPress={() => { setWaFilters({...waTempFilters}); setWaFilterModalVisible(false) }}>
                  <Text style={{color: '#fff', fontSize: 14, fontWeight: '600'}}>Aplicar</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
        <Modal visible={transferModalVisible} transparent animationType="fade" onRequestClose={() => setTransferModalVisible(false)}>
          <View style={s.modalOverlay}>
            <View style={s.modalBox}>
              <Text style={s.modalTitle}>Transferir conversación</Text>
              {users.length === 0 ? (
                <Text style={{ color: '#94a3b8', fontSize: 14, textAlign: 'center', padding: 20 }}>No hay usuarios con conversaciones asignadas</Text>
              ) : (
                users.map(u => (
                  <TouchableOpacity key={u} style={s.userItem} onPress={async () => {
                    try {
                      await waApi(server, token, '/whatsapp/assign', { method: 'POST', body: JSON.stringify({ phone: transferPhone, targetEmail: u }) })
                      setTransferModalVisible(false)
                      loadConvs()
                    } catch (e) { Alert.alert('Error', e.message) }
                  }}>
                    <Text style={{ color: '#e2e8f0', fontSize: 14 }}>{u}</Text>
                  </TouchableOpacity>
                ))
              )}
              <TouchableOpacity style={s.modalCancelBtn} onPress={() => setTransferModalVisible(false)}>
                <Text style={{ color: '#94a3b8', fontSize: 14 }}>Cancelar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </View>
    )
  }

  return (
    <KeyboardAvoidingView style={s.container} behavior="padding">
      {msgSelectionMode ? (
        <View style={{ backgroundColor: '#1e293b', padding: 12, paddingTop: Platform.OS === 'ios' ? 50 : 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <TouchableOpacity onPress={() => { setMsgSelectionMode(false); setMsgSelectedIds(new Set()) }}>
            <Text style={{ color: '#94a3b8', fontSize: 15 }}>Cancelar</Text>
          </TouchableOpacity>
          <Text style={{ color: '#e2e8f0', fontSize: 15, fontWeight: '600' }}>{msgSelectedIds.size} seleccionado(s)</Text>
          <TouchableOpacity onPress={batchDeleteMsgs}>
            <Text style={{ color: '#ef4444', fontSize: 15, fontWeight: '700' }}>Eliminar</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={s.chatHeader}>
          <TouchableOpacity onPress={() => setSelectedPhone(null)} style={{ marginRight: 10 }}>
            <Text style={{ color: '#1a73e8', fontSize: 16 }}>{'← Atrás'}</Text>
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#e2e8f0', fontSize: 16, fontWeight: '600' }}>{contactDisplayName || shortPhone(selectedPhone)}</Text>
            {convs.find(c => c.phone === selectedPhone)?.assignedTo && (
              <Text style={{ color: '#64748b', fontSize: 11 }}>Asignado a: {convs.find(c => c.phone === selectedPhone).assignedTo}</Text>
            )}
          </View>
          <TouchableOpacity onPress={openCalModal} style={s.calBtn}>
            <Text style={{ fontSize: 20 }}>📅</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={openContactModal} style={s.calBtn}>
            <Text style={{ fontSize: 20 }}>👤</Text>
          </TouchableOpacity>
        </View>
      )}
      <Modal visible={calModalVisible} transparent animationType="fade" onRequestClose={() => setCalModalVisible(false)}>
        <KeyboardAvoidingView style={s.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={s.modalBox} keyboardShouldPersistTaps="handled">
            <Text style={s.modalTitle}>📅 Agendar evento</Text>
            <Text style={s.inputLabel}>Título</Text>
            <TextInput style={s.modalInput} value={calTitle} onChangeText={setCalTitle} placeholder="WhatsApp" placeholderTextColor="#64748b" />
            <Text style={s.inputLabel}>Fecha</Text>
            <TouchableOpacity style={s.pickerBtn} onPress={() => setShowDatePicker(true)}>
              <Text style={{ color: '#e2e8f0' }}>{calDate.toLocaleDateString()}</Text>
            </TouchableOpacity>
            {showDatePicker && (
              <DateTimePicker value={calDate} mode="date" display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={(e, d) => { setShowDatePicker(false); if (d) setCalDate(d) }} />
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={s.inputLabel}>Inicio</Text>
                <TouchableOpacity style={s.pickerBtn} onPress={() => setShowStartPicker(true)}>
                  <Text style={{ color: '#e2e8f0' }}>{calStart.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                </TouchableOpacity>
                {showStartPicker && (
                  <DateTimePicker value={calStart} mode="time" display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={(e, d) => { setShowStartPicker(false); if (d) setCalStart(d) }} />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.inputLabel}>Fin</Text>
                <TouchableOpacity style={s.pickerBtn} onPress={() => setShowEndPicker(true)}>
                  <Text style={{ color: '#e2e8f0' }}>{calEnd.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                </TouchableOpacity>
                {showEndPicker && (
                  <DateTimePicker value={calEnd} mode="time" display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={(e, d) => { setShowEndPicker(false); if (d) setCalEnd(d) }} />
                )}
              </View>
            </View>
            <Text style={s.inputLabel}>Descripción</Text>
            <TextInput style={[s.modalInput, { height: 60 }]} value={calDesc} onChangeText={setCalDesc} multiline placeholder="Notas..." placeholderTextColor="#64748b" />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <TouchableOpacity style={s.modalCancelBtn} onPress={() => setCalModalVisible(false)}>
                <Text style={{ color: '#94a3b8', fontSize: 14 }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.modalSaveBtn} onPress={saveCalendarEvent} disabled={scheduling}>
                {scheduling ? <ActivityIndicator color="#fff" size="small" /> : <Text style={{ color: '#fff', fontSize: 14, fontWeight: '600' }}>Guardar</Text>}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
      <Modal visible={contactModalVisible} transparent animationType="fade" onRequestClose={() => setContactModalVisible(false)}>
        <KeyboardAvoidingView style={s.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={s.modalBox} keyboardShouldPersistTaps="handled">
            <Text style={s.modalTitle}>👤 Agregar contacto</Text>
            <Text style={s.inputLabel}>Nombre</Text>
            <TextInput style={s.modalInput} value={contactName} onChangeText={setContactName} placeholder="Nombre del contacto" placeholderTextColor="#64748b" />
            <Text style={s.inputLabel}>Teléfono</Text>
            <TextInput style={[s.modalInput, { color: '#64748b' }]} value={contactPhone} editable={false} />
            <Text style={s.inputLabel}>Correo</Text>
            <TextInput style={s.modalInput} value={contactEmail} onChangeText={setContactEmail} placeholder="correo@ejemplo.com" placeholderTextColor="#64748b" keyboardType="email-address" />
            <Text style={s.inputLabel}>Empresa</Text>
            <TextInput style={s.modalInput} value={contactCompany} onChangeText={setContactCompany} placeholder="Nombre de la empresa" placeholderTextColor="#64748b" />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <TouchableOpacity style={s.modalCancelBtn} onPress={() => setContactModalVisible(false)}>
                <Text style={{ color: '#94a3b8', fontSize: 14 }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.modalSaveBtn} onPress={saveContact} disabled={savingContact}>
                {savingContact ? <ActivityIndicator color="#fff" size="small" /> : <Text style={{ color: '#fff', fontSize: 14, fontWeight: '600' }}>Guardar</Text>}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item, i) => item.id || i.toString()}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 12 }}
        onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: false })}
        renderItem={renderMsg}
        extraData={msgSelectedIds}
      />
      <View style={s.inputBar}>
        {pendingFile ? (
          <TouchableOpacity style={s.filePreview} onPress={() => setPendingFile(null)}>
            <Text style={s.filePreviewText} numberOfLines={1}>📎 {pendingFile.name}</Text>
            <Text style={{ color: '#ef4444', fontSize: 14, marginLeft: 4 }}>✕</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ flexDirection: 'row', gap: 2 }}>
            <TouchableOpacity style={s.attachBtn} onPress={pickFile}>
              <Text style={{ fontSize: 18 }}>📎</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.attachBtn} onPress={pickImage}>
              <Text style={{ fontSize: 18 }}>🖼️</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.attachBtn} onPress={takePhoto}>
              <Text style={{ fontSize: 18 }}>📷</Text>
            </TouchableOpacity>
          </View>
        )}
        <TextInput
          style={s.input}
          value={inputText}
          onChangeText={setInputText}
          placeholder={pendingFile ? 'Agrega un texto (opcional)...' : 'Escribe un mensaje...'}
          placeholderTextColor="#64748b"
          multiline
          maxLength={4096}
        />
        <TouchableOpacity style={s.sendBtn} onPress={sendMsg} disabled={sending || (!inputText.trim() && !pendingFile)}>
          {sending ? <ActivityIndicator color="#fff" size="small" /> : <Text style={{ color: '#fff', fontSize: 18 }}>→</Text>}
        </TouchableOpacity>
      </View>
      <Modal visible={!!previewImage} transparent animationType="fade" onRequestClose={() => setPreviewImage(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.95)' }}>
          <WebView
            source={{ html: `
              <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=5,user-scalable=yes">
              <div style="display:flex;align-items:center;justify-content:center;width:100vw;height:100vh;background:black">
                <img src="${previewImage || ''}" style="max-width:100%;max-height:100%;object-fit:contain" />
              </div>
            `}}
            style={{ flex: 1, backgroundColor: 'transparent' }}
            scalesPageToFit={Platform.OS === 'ios'}
          />
          <TouchableOpacity
            style={{ position: 'absolute', top: Platform.OS === 'ios' ? 50 : 30, right: 15, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}
            onPress={() => setPreviewImage(null)}
          >
            <Text style={{ color: '#fff', fontSize: 20, fontWeight: 'bold' }}>✕</Text>
          </TouchableOpacity>
        </View>
      </Modal>
      <Modal visible={!!previewMedia} transparent animationType="fade" onRequestClose={() => setPreviewMedia(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.95)' }}>
          {renderMediaPreview(previewMedia)}
          <TouchableOpacity
            style={{ position: 'absolute', top: Platform.OS === 'ios' ? 50 : 30, right: 15, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}
            onPress={() => setPreviewMedia(null)}
          >
            <Text style={{ color: '#fff', fontSize: 20, fontWeight: 'bold' }}>✕</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  )
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a', paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0 },
  header: { backgroundColor: '#1e293b', padding: 16, paddingTop: Platform.OS === 'ios' ? 50 : 16, borderBottomWidth: 1, borderBottomColor: '#334155', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  filterRow: { flexDirection: 'row', backgroundColor: '#1e293b', paddingHorizontal: 12, paddingVertical: 6, gap: 6 },
  filterBtn: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, backgroundColor: '#0f172a' },
  filterBtnActive: { backgroundColor: '#2563eb' },
  filterBtnText: { color: '#94a3b8', fontSize: 12, fontWeight: '600' },
  filterBtnTextActive: { color: '#fff' },
  transferBtn: { backgroundColor: '#7c3aed', borderRadius: 4, paddingHorizontal: 8, paddingVertical: 2 },
  transferBtnText: { color: '#fff', fontSize: 10, fontWeight: '600' },
  userItem: { padding: 14, borderBottomWidth: 1, borderBottomColor: '#334155' },
  audioLink: { backgroundColor: 'rgba(37,99,235,0.1)', borderRadius: 6, padding: 8, marginBottom: 4 },
  audioText: { color: '#60a5fa', fontSize: 13 },
  headerTitle: { color: '#e2e8f0', fontSize: 20, fontWeight: '700' },
  emptyText: { color: '#64748b', textAlign: 'center', marginTop: 40, fontSize: 14 },
  convItem: { padding: 14, borderBottomWidth: 1, borderBottomColor: '#1e293b' },
  convTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  convName: { color: '#e2e8f0', fontSize: 15, fontWeight: '600', flex: 1 },
  convTime: { color: '#64748b', fontSize: 11, marginLeft: 8 },
  convMsg: { color: '#94a3b8', fontSize: 13, marginTop: 3 },
  convMeta: { flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 6 },
  convActionsRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, justifyContent: 'flex-end' },
  convAssigned: { color: '#64748b', fontSize: 10, flex: 1 },
  deleteConvBtn: { backgroundColor: '#dc2626', borderRadius: 4, paddingHorizontal: 8, paddingVertical: 4, minWidth: 26, minHeight: 24, justifyContent: 'center', alignItems: 'center', marginLeft: 4 },
  deleteConvBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  convItemSelected: { backgroundColor: '#1e3a8a' },
  convCheckbox: { width: 24, height: 24, borderRadius: 4, borderWidth: 2, borderColor: '#64748b', marginRight: 8, alignItems: 'center', justifyContent: 'center' },
  convCheckboxChecked: { backgroundColor: '#38bdf8', borderColor: '#38bdf8' },
  assignBtn: { backgroundColor: '#2563eb', borderRadius: 4, paddingHorizontal: 8, paddingVertical: 2 },
  assignBtnText: { color: '#fff', fontSize: 10, fontWeight: '600' },
  badge: { backgroundColor: '#25d366', borderRadius: 10, minWidth: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  chatHeader: { backgroundColor: '#1e293b', padding: 12, paddingTop: Platform.OS === 'ios' ? 50 : 12, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#334155' },
  msgRow: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: 6 },
  rowIn: { justifyContent: 'flex-start' },
  rowOut: { justifyContent: 'flex-end' },
  msgBubble: { maxWidth: '75%', padding: 10, borderRadius: 12 },
  msgIn: { backgroundColor: '#1e293b', borderBottomLeftRadius: 4 },
  msgOut: { backgroundColor: 'rgba(37,99,235,0.2)', borderBottomRightRadius: 4 },
  msgFooter: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 4 },
  delBtn: { padding: 8, justifyContent: 'center', alignItems: 'center', minWidth: 36 },
  inputBar: { flexDirection: 'row', alignItems: 'center', padding: 6, backgroundColor: '#0f172a', borderTopWidth: 1, borderTopColor: '#334155', gap: 4 },
  input: { flex: 1, backgroundColor: '#1e293b', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, color: '#e2e8f0', fontSize: 15, maxHeight: 80 },
  sendBtn: { backgroundColor: '#25d366', width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  attachBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#1e293b', alignItems: 'center', justifyContent: 'center' },
  filePreview: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(37,99,235,0.2)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, maxWidth: 140 },
  filePreviewText: { color: '#60a5fa', fontSize: 11, flex: 1 },
  docLink: { backgroundColor: 'rgba(37,99,235,0.1)', borderRadius: 6, padding: 8, marginBottom: 4 },
  docText: { color: '#60a5fa', fontSize: 13 },
  calBtn: { padding: 8, marginLeft: 4 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
  modalBox: { backgroundColor: '#1e293b', borderRadius: 12, padding: 20, width: '90%', maxWidth: 360 },
  modalTitle: { color: '#e2e8f0', fontSize: 16, fontWeight: '700', marginBottom: 14 },
  inputLabel: { color: '#94a3b8', fontSize: 12, marginBottom: 4, marginTop: 8 },
  modalInput: { backgroundColor: '#0f172a', borderRadius: 6, borderWidth: 1, borderColor: '#334155', color: '#e2e8f0', fontSize: 14, padding: 10, marginBottom: 4 },
  pickerBtn: { backgroundColor: '#0f172a', borderRadius: 6, borderWidth: 1, borderColor: '#334155', padding: 10, marginBottom: 4 },
  modalCancelBtn: { flex: 1, alignItems: 'center', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#334155' },
  modalSaveBtn: { flex: 1, alignItems: 'center', padding: 12, borderRadius: 8, backgroundColor: '#2563eb' },
})
