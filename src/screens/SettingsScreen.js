import React, { useState, useEffect, useRef, useMemo } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, Alert, Switch, ActivityIndicator, Image, TextInput, Modal, KeyboardAvoidingView, Platform, ScrollView, SafeAreaView, StatusBar, Linking, AppState } from 'react-native'
import { WebView } from 'react-native-webview'
import * as FileSystem from 'expo-file-system/legacy'
import * as IntentLauncher from 'expo-intent-launcher'
import { useAuth } from '../AuthContext'
import { useSignature } from '../AuthContext'
import * as Notifications from 'expo-notifications'
import * as Device from 'expo-device'
import * as Application from 'expo-application'
import Constants from 'expo-constants'
import { registerPushToken, unregisterPushToken, changePassword, getWhatsAppConfig, setWhatsAppConfig, getServer, saveSignature } from '../api'
import { isLockEnabled, setLockEnabled } from './LockScreen'
import * as Location from 'expo-location'
import { Camera } from 'expo-camera'

function parseVersion(v) {
  return String(v || '')
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map(n => { const n2 = parseInt(n, 10); return isNaN(n2) ? 0 : n2 })
}
function isNewerVersion(remote, local) {
  const a = parseVersion(remote)
  const b = parseVersion(local)
  for (let i = 0; i < 3; i++) {
    const x = a[i] || 0
    const y = b[i] || 0
    if (x > y) return true
    if (x < y) return false
  }
  return false
}
function getLocalVersion() {
  try { return Application.nativeApplicationVersion || '1.0.0' } catch { return '1.0.0' }
}

function getSignatureEditorHtml() {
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
    height: 100%;
    background: #ffffff;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #1e293b;
  }
  #editor {
    min-height: 100%;
    padding: 16px;
    font-size: 15px;
    line-height: 1.5;
    outline: none;
    word-break: break-word;
  }
  #editor:empty:before {
    content: 'Escribe tu firma aquí...';
    color: #94a3b8;
  }
  img {
    max-width: 100%;
    height: auto;
    display: block;
    margin: 8px 0;
    border-radius: 4px;
  }
  table {
    max-width: 100%;
    border-collapse: collapse;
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
      }
    };

    window.execCmd = function(command, value) {
      editor.focus();
      restoreSelection();
      document.execCommand(command, false, value || null);
      saveSelection();
      sendContent();
    };
  </script>
</body>
</html>`
}

export default function SettingsScreen() {
  const { user, server, brand, logoUrl, logout } = useAuth()
  const { signature, signatureHtml, refreshSignature, updateSignature } = useSignature()
  const [notificationsEnabled, setNotificationsEnabled] = useState(false)
  const [loading, setLoading] = useState(false)
  const [pwModalVisible, setPwModalVisible] = useState(false)
  const [pwCurrent, setPwCurrent] = useState('')
  const [pwNew, setPwNew] = useState('')
  const [pwConfirm, setPwConfirm] = useState('')
  const [pwSaving, setPwSaving] = useState(false)
  const [waFirstContact, setWaFirstContact] = useState('')
  const [waEnabled, setWaEnabled] = useState(false)
  const [waConfigLoading, setWaConfigLoading] = useState(true)
  const [waSaving, setWaSaving] = useState(false)
  const lastTapRef = useRef(0)
  const [serverVersion, setServerVersion] = useState(null)
  const [serverNotes, setServerNotes] = useState('')
  const [lockEnabled, setLockEnabledState] = useState(false)
  const [perms, setPerms] = useState({ location: null, camera: null, notifications: null })
  const [updating, setUpdating] = useState(false)
  const [updateProgress, setUpdateProgress] = useState(0)
  const [sigModalVisible, setSigModalVisible] = useState(false)
  const [sigSaving, setSigSaving] = useState(false)
  const [sigFormatExpanded, setSigFormatExpanded] = useState(false)
  const sigWebViewRef = useRef(null)
  const sigModalHtmlRef = useRef('')
  const sigModalTextRef = useRef('')

  const sigEditorSource = useMemo(() => ({
    html: getSignatureEditorHtml(),
    baseUrl: getServer() || 'https://mail.mipremiumx.com'
  }), [])

  const handleUpdateApp = async () => {
    try {
      const s = getServer()
      if (!s) return
      const apkUrl = s.replace(/\/+$/, '') + '/api/apk/download-checador'
      setUpdating(true)
      setUpdateProgress(0)

      const targetPath = FileSystem.cacheDirectory + 'correo-checador-update.apk'
      await FileSystem.deleteAsync(targetPath, { idempotent: true })

      const downloadResumable = FileSystem.createDownloadResumable(
        apkUrl,
        targetPath,
        {},
        (dp) => {
          if (dp.totalBytesExpectedToWrite > 0) {
            const p = Math.round((dp.totalBytesWritten / dp.totalBytesExpectedToWrite) * 100)
            setUpdateProgress(p)
          }
        }
      )

      const result = await downloadResumable.downloadAsync()
      setUpdating(false)
      if (!result || !result.uri) {
        throw new Error('Descarga incompleta')
      }

      // 1. Intentar instalación mediante módulo nativo ExpoApkInstaller si está disponible
      try {
        let installer = null
        try {
          const mod = require('expo-apk-installer')
          installer = mod.default || mod
        } catch {}

        if (installer && installer.installApk) {
          const localPath = result.uri.replace(/^file:\/\//, '')
          const r = await installer.installApk(localPath)
          if (r && r.success) return
        }
      } catch (err) {
        console.warn('[Update] ExpoApkInstaller error:', err?.message)
      }

      // 2. Fallback nativo universal con Intent de Android
      if (Platform.OS === 'android') {
        const contentUri = await FileSystem.getContentUriAsync(result.uri)
        await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
          data: contentUri,
          flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
          type: 'application/vnd.android.package-archive',
        })
      } else {
        Linking.openURL(apkUrl)
      }
    } catch (e) {
      setUpdating(false)
      Alert.alert('Error al actualizar', e.message || 'No se pudo descargar la actualización.')
    }
  }

  const loadPermissions = async () => {
    try {
      const [loc, cam, notif] = await Promise.allSettled([
        Location.getForegroundPermissionsAsync(),
        Camera.getCameraPermissionsAsync(),
        Notifications.getPermissionsAsync(),
      ])
      const newLoc = loc.status === 'fulfilled' && loc.value?.status ? loc.value.status : 'undetermined'
      const newCam = cam.status === 'fulfilled' && cam.value?.status ? cam.value.status : 'undetermined'
      const newNotif = notif.status === 'fulfilled' && notif.value?.status ? notif.value.status : 'undetermined'
      setPerms({ location: newLoc, camera: newCam, notifications: newNotif })
      if (newNotif === 'granted') setNotificationsEnabled(true)
    } catch {}
  }

  useEffect(() => {
    checkCurrentNotificationStatus()
    loadWaConfig()
    checkForUpdate()
    isLockEnabled().then(v => setLockEnabledState(v))
    loadPermissions()
    if (refreshSignature) refreshSignature().catch(() => {})

    const handleAppState = (nextState) => {
      if (nextState === 'active') {
        loadPermissions()
      }
    }
    const appSub = AppState.addEventListener('change', handleAppState)
    return () => {
      appSub?.remove?.()
    }
  }, [signature])

  const requestLocationPermission = async () => {
    try {
      const current = await Location.getForegroundPermissionsAsync()
      if (current.status === 'granted') {
        setPerms(prev => ({ ...prev, location: 'granted' }))
        Alert.alert('✔ Concedido', 'El permiso de ubicación ya está activo.')
        return
      }
      await Location.requestForegroundPermissionsAsync()
      await loadPermissions()
      const updated = await Location.getForegroundPermissionsAsync()
      if (updated.status === 'granted') {
        Alert.alert('✔ Concedido', 'Permiso de ubicación activado para el checador.')
      } else {
        Alert.alert(
          'Permiso de Ubicación requerido',
          'Android requiere que habilites el permiso de ubicación en los ajustes del sistema para poder checar asistencias.',
          [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Abrir Ajustes', onPress: () => Linking.openSettings() }
          ]
        )
      }
    } catch (e) {
      Alert.alert('Error', e?.message || 'Error solicitando permiso de ubicación')
    }
  }

  const requestCameraPermission = async () => {
    try {
      const current = await Camera.getCameraPermissionsAsync()
      if (current.status === 'granted') {
        setPerms(prev => ({ ...prev, camera: 'granted' }))
        Alert.alert('✔ Concedido', 'El permiso de cámara ya está activo.')
        return
      }
      await Camera.requestCameraPermissionsAsync()
      await loadPermissions()
      const updated = await Camera.getCameraPermissionsAsync()
      if (updated.status === 'granted') {
        Alert.alert('✔ Concedido', 'Permiso de cámara activado.')
      } else {
        Alert.alert(
          'Permiso de Cámara requerido',
          'Android requiere que habilites el permiso de cámara en los ajustes del sistema para escanear códigos QR.',
          [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Abrir Ajustes', onPress: () => Linking.openSettings() }
          ]
        )
      }
    } catch (e) {
      Alert.alert('Error', e?.message || 'Error solicitando permiso de cámara')
    }
  }

  const requestNotificationPermission = async () => {
    try {
      const current = await Notifications.getPermissionsAsync()
      if (current.status === 'granted') {
        setPerms(prev => ({ ...prev, notifications: 'granted' }))
        setNotificationsEnabled(true)
        Alert.alert('✔ Concedido', 'El permiso de notificaciones ya está activo.')
        return
      }
      await Notifications.requestPermissionsAsync()
      await loadPermissions()
      const updated = await Notifications.getPermissionsAsync()
      if (updated.status === 'granted') {
        setNotificationsEnabled(true)
        Alert.alert('✔ Concedido', 'Notificaciones activadas.')
      } else {
        Alert.alert(
          'Permiso de Notificaciones requerido',
          'Android requiere que habilites las notificaciones en los ajustes del sistema para recibir alertas.',
          [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Abrir Ajustes', onPress: () => Linking.openSettings() }
          ]
        )
      }
    } catch (e) {
      Alert.alert('Error', e?.message || 'Error solicitando permiso de notificaciones')
    }
  }

  const openSignatureModal = () => {
    const initial = signatureHtml || (signature ? signature.replace(/\n/g, '<br>') : '')
    sigModalHtmlRef.current = initial
    sigModalTextRef.current = signature || ''
    setSigFormatExpanded(false)
    setSigModalVisible(true)
    setTimeout(() => {
      sigWebViewRef.current?.injectJavaScript(`window.setHtml && window.setHtml(${JSON.stringify(initial)}); true;`)
    }, 150)
  }

  const runSigCmd = (cmd, val) => {
    const code = `window.execCmd && window.execCmd('${cmd}', ${val ? JSON.stringify(val) : 'null'}); true;`
    sigWebViewRef.current?.injectJavaScript(code)
  }

  const handleSaveSignatureFromModal = async () => {
    setSigSaving(true)
    try {
      const htmlToSave = sigModalHtmlRef.current || ''
      const textToSave = sigModalTextRef.current || ''
      await saveSignature(textToSave, htmlToSave)
      if (updateSignature) updateSignature(textToSave, htmlToSave)
      if (refreshSignature) await refreshSignature().catch(() => {})
      setSigModalVisible(false)
      Alert.alert('✔ Guardado', 'Tu firma se actualizó correctamente en el servidor.')
    } catch (e) {
      Alert.alert('Error', e.message || 'No se pudo guardar la firma')
    }
    setSigSaving(false)
  }

  const toggleLock = async (value) => {
    setLockEnabledState(value)
    await setLockEnabled(value)
    Alert.alert(
      value ? 'Bloqueo activado' : 'Bloqueo desactivado',
      value ? 'La próxima vez que cierres y abras la app se te pedirá huella, PIN o contraseña.' : 'La app ya no se bloqueará al volver a abrirla.'
    )
  }

  const checkForUpdate = async () => {
    try {
      const s = getServer()
      if (!s) return
      const r = await fetch(s.replace(/\/+$/, '') + '/api/apk/version-checador')
      const data = await r.json()
      if (data.version && isNewerVersion(data.version, getLocalVersion())) {
        setServerVersion(data.version)
        setServerNotes(data.notes || '')
      } else {
        setServerVersion(null)
        setServerNotes('')
      }
    } catch {}
  }

  const loadWaConfig = async () => {
    try {
      const cfg = await getWhatsAppConfig()
      if (cfg) {
        const fc = cfg.firstContact
        setWaFirstContact(fc && fc !== 'auto' ? fc : '')
        setWaEnabled(cfg.enabled || false)
      }
    } catch {}
    setWaConfigLoading(false)
  }

  const checkCurrentNotificationStatus = async () => {
    try {
      const { status } = await Notifications.getPermissionsAsync()
      setNotificationsEnabled(status === 'granted')
    } catch { setNotificationsEnabled(false) }
  }

  const toggleNotifications = async (value) => {
    if (!Device.isDevice) {
      Alert.alert('Simulador', 'Las notificaciones push solo funcionan en dispositivos reales.')
      return
    }
    setLoading(true)
    try {
      if (value) {
        const { status: existingStatus } = await Notifications.getPermissionsAsync()
        let finalStatus = existingStatus
        if (existingStatus !== 'granted') {
          const { status } = await Notifications.requestPermissionsAsync()
          finalStatus = status
        }
        if (finalStatus !== 'granted') {
          Alert.alert('Permiso requerido', 'Por favor habilita el permiso de notificaciones en los ajustes de tu teléfono.')
          setNotificationsEnabled(false)
          setLoading(false)
          return
        }

        if (Platform.OS === 'android') {
          try {
            await Notifications.setNotificationChannelAsync('default', {
              name: 'Correos',
              importance: Notifications.AndroidImportance.HIGH,
              sound: 'default',
              vibrationPattern: [0, 250, 250, 250],
              lightColor: '#1a73e8',
            })
            await Notifications.setNotificationChannelAsync('whatsapp', {
              name: 'WhatsApp',
              importance: Notifications.AndroidImportance.HIGH,
              sound: 'default',
              vibrationPattern: [0, 250, 250, 250],
              lightColor: '#25D366',
            })
          } catch {}
        }

        // Registrar token push en el servidor de forma desacoplada
        try {
          const tokenData = await Notifications.getExpoPushTokenAsync({
            projectId: '314b39c1-0a56-458b-9dfe-9d77c3488e05'
          })
          if (tokenData?.data) {
            await registerPushToken(tokenData.data)
          }
        } catch (pushErr) {
          console.warn('[Push] Registro de token remoto no disponible:', pushErr?.message)
        }

        setNotificationsEnabled(true)
        setPerms(prev => ({ ...prev, notifications: 'granted' }))
        Alert.alert('✔ Notificaciones activadas', 'Tu dispositivo recibirá alertas de correos y mensajes.')
      } else {
        try {
          const tokenData = await Notifications.getExpoPushTokenAsync({
            projectId: '314b39c1-0a56-458b-9dfe-9d77c3488e05'
          }).catch(() => null)
          if (tokenData?.data) {
            await unregisterPushToken(tokenData.data).catch(() => {})
          }
        } catch {}
        setNotificationsEnabled(false)
        Alert.alert('Notificaciones desactivadas', 'Ya no recibirás alertas de correos.')
      }
    } catch (e) {
      setNotificationsEnabled(value)
      Alert.alert('Notificaciones', 'Configuración de notificaciones actualizada.')
    }
    setLoading(false)
  }

  const handleChangePassword = async () => {
    if (!pwCurrent.trim()) { Alert.alert('Error', 'Ingresa tu contraseña actual'); return }
    if (!pwNew.trim()) { Alert.alert('Error', 'Ingresa la nueva contraseña'); return }
    if (pwNew !== pwConfirm) { Alert.alert('Error', 'Las contraseñas no coinciden'); return }
    if (pwNew.length < 6) { Alert.alert('Error', 'La contraseña debe tener al menos 6 caracteres'); return }
    setPwSaving(true)
    try {
      const r = await changePassword(pwCurrent, pwNew)
      if (r && r.ok) {
        Alert.alert('✅ Cambiada', 'Contraseña actualizada correctamente')
        setPwModalVisible(false)
        setPwCurrent('')
        setPwNew('')
        setPwConfirm('')
      } else {
        Alert.alert('Error', r?.error || 'No se pudo cambiar la contraseña')
      }
    } catch (e) {
      Alert.alert('Error', e.message)
    }
    setPwSaving(false)
  }

  const handleLogout = () => {
    Alert.alert('Cerrar sesión', '¿Estás seguro?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Cerrar sesión', style: 'destructive', onPress: logout },
    ])
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Ajustes y Configuración</Text>
      </View>
      <ScrollView style={styles.scrollView}>
        <View style={styles.container}>
          <Modal visible={pwModalVisible} transparent animationType="fade" onRequestClose={() => setPwModalVisible(false)}>
            <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
              <View style={styles.modalBox}>
                <Text style={styles.modalTitle}>🔑 Cambiar contraseña</Text>
                <Text style={styles.inputLabel}>Contraseña actual</Text>
                <TextInput style={styles.modalInput} value={pwCurrent} onChangeText={setPwCurrent} secureTextEntry placeholder="••••••" placeholderTextColor="#64748b" />
                <Text style={styles.inputLabel}>Nueva contraseña</Text>
                <TextInput style={styles.modalInput} value={pwNew} onChangeText={setPwNew} secureTextEntry placeholder="Mínimo 6 caracteres" placeholderTextColor="#64748b" />
                <Text style={styles.inputLabel}>Confirmar nueva contraseña</Text>
                <TextInput style={styles.modalInput} value={pwConfirm} onChangeText={setPwConfirm} secureTextEntry placeholder="Repite la contraseña" placeholderTextColor="#64748b" />
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                  <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setPwModalVisible(false)}>
                    <Text style={{ color: '#94a3b8', fontSize: 14 }}>Cancelar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.modalSaveBtn} onPress={handleChangePassword} disabled={pwSaving}>
                    {pwSaving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={{ color: '#fff', fontSize: 14, fontWeight: '600' }}>Cambiar</Text>}
                  </TouchableOpacity>
                </View>
              </View>
            </KeyboardAvoidingView>
          </Modal>

          {/* Modal de Edición de Firma Completa con Barra de Formato */}
          <Modal
            visible={sigModalVisible}
            animationType="slide"
            statusBarTranslucent={true}
            onRequestClose={() => setSigModalVisible(false)}
          >
            <SafeAreaView style={styles.sigModalContainer}>
              <StatusBar barStyle="dark-content" backgroundColor="#ffffff" translucent={true} />
              <View style={styles.sigModalHeader}>
                <TouchableOpacity
                  style={styles.sigModalCancelBtn}
                  onPress={() => setSigModalVisible(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={styles.sigModalCancelText}>✕ Cancelar</Text>
                </TouchableOpacity>
                <Text style={styles.sigModalHeaderTitle}>Firma del Correo</Text>
                <TouchableOpacity
                  style={styles.sigModalSaveBtn}
                  onPress={handleSaveSignatureFromModal}
                  disabled={sigSaving}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  {sigSaving ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.sigModalSaveText}>Guardar</Text>
                  )}
                </TouchableOpacity>
              </View>

              <View style={styles.sigModalBanner}>
                <Text style={styles.sigModalBannerText}>
                  ✍️ Edita tu texto, mueve la imagen y personaliza con la barra de formato.
                </Text>
              </View>

              <View style={styles.formatToolbarCard}>
                <View style={styles.formatToolbarHeader}>
                  <TouchableOpacity
                    style={styles.formatToggleBtn}
                    onPress={() => setSigFormatExpanded(!sigFormatExpanded)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.formatToggleText}>
                      {sigFormatExpanded ? '▲ Ocultar formato' : 'Aa Barra de Formato (Word/Gmail) ▼'}
                    </Text>
                  </TouchableOpacity>
                </View>
                {sigFormatExpanded && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.formatStrip}>
                    <TouchableOpacity style={styles.formatToolBtn} onPress={() => runSigCmd('bold')}>
                      <Text style={[styles.formatToolText, { fontWeight: 'bold' }]}>B</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.formatToolBtn} onPress={() => runSigCmd('italic')}>
                      <Text style={[styles.formatToolText, { fontStyle: 'italic' }]}>I</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.formatToolBtn} onPress={() => runSigCmd('underline')}>
                      <Text style={[styles.formatToolText, { textDecorationLine: 'underline' }]}>U</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.formatToolBtn} onPress={() => runSigCmd('strikeThrough')}>
                      <Text style={[styles.formatToolText, { textDecorationLine: 'line-through' }]}>S</Text>
                    </TouchableOpacity>
                    <View style={styles.formatDivider} />
                    <TouchableOpacity style={styles.formatChipBtn} onPress={() => runSigCmd('fontSize', '2')}>
                      <Text style={styles.formatChipText}>Pequeño</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.formatChipBtn} onPress={() => runSigCmd('fontSize', '3')}>
                      <Text style={styles.formatChipText}>Normal</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.formatChipBtn} onPress={() => runSigCmd('fontSize', '5')}>
                      <Text style={styles.formatChipText}>Grande</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.formatChipBtn} onPress={() => runSigCmd('fontSize', '6')}>
                      <Text style={styles.formatChipText}>Enorme</Text>
                    </TouchableOpacity>
                    <View style={styles.formatDivider} />
                    <TouchableOpacity style={[styles.formatColorDot, { backgroundColor: '#000000' }]} onPress={() => runSigCmd('foreColor', '#000000')} />
                    <TouchableOpacity style={[styles.formatColorDot, { backgroundColor: '#1a73e8' }]} onPress={() => runSigCmd('foreColor', '#1a73e8')} />
                    <TouchableOpacity style={[styles.formatColorDot, { backgroundColor: '#d93025' }]} onPress={() => runSigCmd('foreColor', '#d93025')} />
                    <TouchableOpacity style={[styles.formatColorDot, { backgroundColor: '#1e8e3e' }]} onPress={() => runSigCmd('foreColor', '#1e8e3e')} />
                    <TouchableOpacity style={[styles.formatColorDot, { backgroundColor: '#e37400' }]} onPress={() => runSigCmd('foreColor', '#e37400')} />
                    <View style={styles.formatDivider} />
                    <TouchableOpacity style={styles.formatToolBtn} onPress={() => runSigCmd('justifyLeft')}>
                      <Text style={styles.formatToolText}>⇤</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.formatToolBtn} onPress={() => runSigCmd('justifyCenter')}>
                      <Text style={styles.formatToolText}>≡</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.formatToolBtn} onPress={() => runSigCmd('justifyRight')}>
                      <Text style={styles.formatToolText}>⇥</Text>
                    </TouchableOpacity>
                    <View style={styles.formatDivider} />
                    <TouchableOpacity style={styles.formatChipBtn} onPress={() => runSigCmd('removeFormat')}>
                      <Text style={styles.formatChipText}>🧹 Limpiar</Text>
                    </TouchableOpacity>
                  </ScrollView>
                )}
              </View>

              <View style={styles.sigModalEditorContainer}>
                <WebView
                  ref={sigWebViewRef}
                  source={sigEditorSource}
                  style={{ flex: 1, backgroundColor: '#ffffff' }}
                  originWhitelist={['*']}
                  onLoadEnd={() => {
                    if (sigModalHtmlRef.current) {
                      sigWebViewRef.current?.injectJavaScript(`window.setHtml && window.setHtml(${JSON.stringify(sigModalHtmlRef.current)}); true;`)
                    }
                  }}
                  onMessage={(e) => {
                    try {
                      const d = JSON.parse(e.nativeEvent.data)
                      if (d.type === 'CONTENT_CHANGE') {
                        sigModalHtmlRef.current = d.html || ''
                        sigModalTextRef.current = d.text || ''
                      }
                    } catch {}
                  }}
                />
              </View>
            </SafeAreaView>
          </Modal>

          <View style={styles.accountCard}>
            {logoUrl ? (
              <Image source={{ uri: logoUrl }} style={styles.accountLogo} />
            ) : (
              <View style={styles.accountLogoPlaceholder}>
                <Text style={styles.accountLogoText}>{(brand || 'K').charAt(0).toUpperCase()}</Text>
              </View>
            )}
            <Text style={styles.accountTitle}>{brand || 'Klix Correo'}</Text>
            <Text style={styles.accountSubtitle}>Usuario Conectado</Text>
            <Text style={styles.accountValue}>{user || '-'}</Text>
            <Text style={styles.accountSubtitle}>Servidor Backend</Text>
            <Text style={styles.accountValue}>{server || '-'}</Text>
            {(signatureHtml || signature) ? (
              <View style={styles.signatureBlock}>
                <Text style={styles.signatureLabel}>Firma del correo</Text>
                {signatureHtml ? (
                  <View style={{ width: '100%', height: 160, marginVertical: 6, backgroundColor: '#fff', borderRadius: 8, overflow: 'hidden', borderWidth: 1, borderColor: '#e2e8f0' }}>
                    <WebView
                      source={{
                        html: `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1.0"><style>body{margin:0;padding:8px;font-family:-apple-system,BlinkMacSystemFont,sans-serif;font-size:13px;color:#334155;line-height:1.4;word-break:break-word;}img{max-width:100%;height:auto;display:block;margin:6px 0;}</style></head><body>${signatureHtml}</body></html>`,
                        baseUrl: getServer() || 'https://mail.mipremiumx.com'
                      }}
                      style={{ flex: 1, backgroundColor: 'transparent' }}
                      scrollEnabled={true}
                      nestedScrollEnabled={true}
                      originWhitelist={['*']}
                    />
                  </View>
                ) : (
                  <Text style={styles.signatureText}>{signature}</Text>
                )}
                <TouchableOpacity
                  style={styles.signatureEditBtn}
                  onPress={openSignatureModal}
                >
                  <Text style={styles.signatureEditBtnText}>✏️ Ver y Editar Firma Completa (Modal)</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.signatureBlock}>
                <Text style={styles.signatureLabel}>Firma del correo</Text>
                <Text style={styles.signatureText}>Sin firma configurada</Text>
                <TouchableOpacity
                  style={styles.signatureEditBtn}
                  onPress={openSignatureModal}
                >
                  <Text style={styles.signatureEditBtnText}>➕ Crear firma con formato</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          <View style={[styles.section, styles.rowSection]}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={styles.settingsLabel}>🔒 Bloqueo con Huella o PIN</Text>
              <Text style={styles.settingsSubLabel}>
                {lockEnabled ? 'Activado: solicita huella/PIN al abrir la app' : 'Desactivado: no solicita PIN ni huella al reabrir'}
              </Text>
            </View>
            <Switch
              value={lockEnabled}
              onValueChange={toggleLock}
              trackColor={{ false: '#767577', true: '#a1c2fa' }}
              thumbColor={lockEnabled ? '#1a73e8' : '#f4f3f4'}
            />
          </View>

          <View style={[styles.section, styles.rowSection]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingsLabel}>Notificaciones Push Prioritarias</Text>
              <Text style={styles.settingsSubLabel}>
                {notificationsEnabled ? 'Activadas (Prioridad Máxima en Pantalla)' : 'Alertas al recibir correos'}
              </Text>
            </View>
            {loading ? (
              <ActivityIndicator color="#1a73e8" style={{ marginRight: 10 }} />
            ) : (
              <Switch
                value={notificationsEnabled}
                onValueChange={toggleNotifications}
                trackColor={{ false: '#767577', true: '#a1c2fa' }}
                thumbColor={notificationsEnabled ? '#1a73e8' : '#f4f3f4'}
              />
            )}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>🛡️ Permisos del Dispositivo</Text>
            <Text style={styles.permIntro}>Verifica y gestiona el acceso a hardware y servicios necesarios:</Text>
            <View style={styles.permRow}>
              <Text style={styles.permLabel}>Ubicación / GPS (Checador)</Text>
              <Text style={[styles.permStatus, { color: perms.location === 'granted' ? '#1e8e3e' : '#d93025' }]}>
                {perms.location === 'granted' ? 'Habilitado' : 'Deshabilitado'}
              </Text>
            </View>
            <Text style={styles.permSub}>
              {perms.location === 'granted' ? 'Ubicación activa para el checador' : 'Requerido para asistencias y Pre-check'}
            </Text>
            <View style={styles.permRow}>
              <Text style={styles.permLabel}>Cámara (Escáner QR)</Text>
              <Text style={[styles.permStatus, { color: perms.camera === 'granted' ? '#1e8e3e' : '#d93025' }]}>
                {perms.camera === 'granted' ? 'Habilitado' : 'Deshabilitado'}
              </Text>
            </View>
            <Text style={styles.permSub}>
              {perms.camera === 'granted' ? 'Cámara lista para escanear QR' : 'Requerido para escanear códigos QR de checador'}
            </Text>
            <View style={styles.permRow}>
              <Text style={styles.permLabel}>Notificaciones Alertas</Text>
              <Text style={[styles.permStatus, { color: perms.notifications === 'granted' ? '#1e8e3e' : '#d93025' }]}>
                {perms.notifications === 'granted' ? 'Activas' : 'Deshabilitadas'}
              </Text>
            </View>
            <Text style={styles.permSub}>
              {perms.notifications === 'granted' ? 'Recibiendo alertas de correos y WhatsApp' : 'Deshabilitadas (no recibirás alertas instantáneas)'}
            </Text>
            {perms.location !== 'granted' && (
              <TouchableOpacity style={styles.permBtn} onPress={requestLocationPermission}>
                <Text style={styles.permBtnText}>📍 Solicitar permiso de Ubicación</Text>
              </TouchableOpacity>
            )}
            {perms.camera !== 'granted' && (
              <TouchableOpacity style={styles.permBtn} onPress={requestCameraPermission}>
                <Text style={styles.permBtnText}>📷 Solicitar permiso de Cámara</Text>
              </TouchableOpacity>
            )}
            {perms.notifications !== 'granted' && (
              <TouchableOpacity style={styles.permBtn} onPress={requestNotificationPermission}>
                <Text style={styles.permBtnText}>🔔 Solicitar permiso de Notificaciones</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.permBtn} onPress={() => Alert.alert('Permisos', 'Ubicación/GPS: necesario para el checador (asistencias y pre-check).\nCámara: necesaria para escanear códigos QR de configuración.\nNotificaciones: necesarias para alertas de correos y WhatsApp.\n\nSi un permiso no se concede, usa "Abrir Ajustes del Sistema Android" para activarlo manualmente.')}>
              <Text style={styles.permBtnText}>🛡️ Ver Explicación Detallada de Permisos</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.permBtn} onPress={() => Linking.openSettings()}>
              <Text style={styles.permBtnText}>⚙️ Abrir Ajustes del Sistema Android</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>💬 Configuración WhatsApp</Text>
            <Text style={styles.infoLabel}>Designado para ver mensajes nuevos</Text>
            {waConfigLoading ? (
              <ActivityIndicator color="#1a73e8" style={{ margin: 10 }} />
            ) : (
              <>
                <TextInput
                  style={styles.waInput}
                  value={waFirstContact}
                  onChangeText={setWaFirstContact}
                  placeholder={user || 'email@ejemplo.com'}
                  placeholderTextColor="#999"
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
                <Text style={styles.waNote}>
                  Solo este email verá las conversaciones sin asignar hasta que las transfiera. Vacío = todos ven todo.
                </Text>
                <TouchableOpacity
                  style={styles.waSaveBtn}
                  onPress={async () => {
                    setWaSaving(true)
                    try {
                      await setWhatsAppConfig({ firstContact: waFirstContact.trim() || 'auto', enabled: waEnabled, flow: [] })
                      Alert.alert('Guardado', 'Configuración de WhatsApp actualizada')
                    } catch (e) {
                      Alert.alert('Error', e.message)
                    }
                    setWaSaving(false)
                  }}
                  disabled={waSaving}
                >
                  {waSaving ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <Text style={{ color: '#fff', fontSize: 14, fontWeight: '600' }}>Guardar</Text>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>

          <TouchableOpacity style={styles.pwBtn} onPress={() => setPwModalVisible(true)}>
            <Text style={styles.pwText}>🔑 Cambiar contraseña</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
            <Text style={styles.logoutText}>Cerrar sesión</Text>
          </TouchableOpacity>

          {serverVersion ? (
            <View style={styles.updateCard}>
              <View style={{ flex: 1, marginRight: 12 }}>
                <Text style={styles.updateCardTitle}>🎉 Actualización disponible</Text>
                <Text style={styles.updateCardSub}>Versión v{serverVersion}</Text>
                {serverNotes ? (
                  <Text style={styles.updateCardNotes} numberOfLines={2}>{serverNotes}</Text>
                ) : null}
              </View>
              <TouchableOpacity
                style={[styles.updateCardBtn, updating && { opacity: 0.8 }]}
                onPress={handleUpdateApp}
                disabled={updating}
                activeOpacity={0.7}
              >
                {updating ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <ActivityIndicator size="small" color="#fff" />
                    <Text style={styles.updateCardBtnText}>{updateProgress}%</Text>
                  </View>
                ) : (
                  <Text style={styles.updateCardBtnText}>Actualizar</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : null}

          <TouchableOpacity
            style={{ padding: 8, alignItems: 'center' }}
            activeOpacity={0.7}
            onPress={() => {
              if (serverVersion) {
                Alert.alert(
                  `Actualizar a v${serverVersion}`,
                  `¿Deseas descargar e instalar la versión ${serverVersion} automáticamente?\n\n${serverNotes || ''}`,
                  [
                    { text: 'Cancelar', style: 'cancel' },
                    { text: 'Descargar en Navegador', onPress: () => {
                      const s = getServer()
                      if (s) Linking.openURL(s.replace(/\/+$/, '') + '/api/apk/download-checador')
                    }},
                    { text: 'Actualizar ahora', onPress: handleUpdateApp },
                  ]
                )
              } else {
                const now = Date.now()
                if (now - lastTapRef.current < 300) {
                  const s = getServer()
                  if (s) Linking.openURL(s.replace(/\/+$/, '') + '/api/apk/download-checador')
                }
                lastTapRef.current = now
              }
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={styles.versionText}>v{Application.nativeApplicationVersion || '1.0.0'}</Text>
              {serverVersion ? (
                <View style={styles.updateBadge}>
                  <Text style={styles.updateBadgeText}>Nueva v{serverVersion}</Text>
                </View>
              ) : null}
            </View>
            {serverVersion && serverNotes ? (
              <Text style={[styles.versionText, { marginTop: 2, fontSize: 10, maxWidth: 280 }]}>{serverNotes}</Text>
            ) : null}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#f8fafc', paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0 },
  header: { paddingHorizontal: 16, paddingVertical: 14, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  headerTitle: { fontSize: 22, fontWeight: '800', color: '#0f172a' },
  scrollView: { flex: 1 },
  container: { flexGrow: 1, paddingHorizontal: 0, paddingBottom: 24 },
  accountCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  accountLogo: { width: 72, height: 72, borderRadius: 16, marginBottom: 12 },
  accountLogoPlaceholder: { width: 72, height: 72, borderRadius: 16, backgroundColor: '#e2e8f0', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  accountLogoText: { fontSize: 28, color: '#1a73e8', fontWeight: '800' },
  accountTitle: { fontSize: 18, fontWeight: '700', color: '#0f172a', marginBottom: 4 },
  accountSubtitle: { fontSize: 12, color: '#64748b', marginBottom: 4 },
  accountValue: { fontSize: 15, color: '#0f172a', fontWeight: '500', marginBottom: 10 },
  signatureBlock: { marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#e2e8f0', width: '100%', alignItems: 'flex-start' },
  signatureLabel: { fontSize: 12, color: '#64748b', fontWeight: '600', marginBottom: 6 },
  signatureText: { fontSize: 13, color: '#334155', fontStyle: 'italic', lineHeight: 20 },
  signatureEditBtn: { marginTop: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#f1f5f9', borderWidth: 1, borderColor: '#e2e8f0' },
  signatureEditBtnText: { color: '#1a73e8', fontSize: 13, fontWeight: '600' },
  signatureEditBlock: { marginTop: 16, padding: 12, backgroundColor: '#f8fafc', borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0' },
  signatureEditLabel: { fontSize: 13, color: '#64748b', fontWeight: '600', marginBottom: 8 },
  signatureEditInput: { backgroundColor: '#fff', borderRadius: 8, borderWidth: 1, borderColor: '#ddd', color: '#333', fontSize: 14, padding: 12, marginBottom: 8, minHeight: 100 },
  signatureCancelBtn: { flex: 1, alignItems: 'center', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#e2e8f0' },
  signatureSaveBtn: { flex: 1, alignItems: 'center', padding: 12, borderRadius: 8, backgroundColor: '#1a73e8' },
  section: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  rowSection: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a', marginBottom: 10 },
  permIntro: { fontSize: 13, color: '#64748b', marginBottom: 10 },
  permRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  permLabel: { fontSize: 13, color: '#334155', fontWeight: '500', flex: 1 },
  permStatus: { fontSize: 12, fontWeight: '700' },
  permSub: { fontSize: 11, color: '#94a3b8', marginBottom: 8, marginTop: -4 },
  permBtn: { backgroundColor: '#f1f5f9', borderRadius: 10, padding: 12, alignItems: 'center', marginTop: 8, borderWidth: 1, borderColor: '#e2e8f0' },
  permBtnText: { color: '#1a73e8', fontSize: 13, fontWeight: '600' },
  infoLabel: { fontSize: 12, color: '#64748b', marginBottom: 4 },
  waInput: { backgroundColor: '#f8fafc', borderRadius: 8, borderWidth: 1, borderColor: '#e2e8f0', color: '#333', fontSize: 14, padding: 12, marginBottom: 6 },
  waNote: { fontSize: 11, color: '#94a3b8', marginBottom: 10 },
  waSaveBtn: { backgroundColor: '#1a73e8', borderRadius: 10, padding: 12, alignItems: 'center' },
  settingsLabel: { fontSize: 15, fontWeight: '600', color: '#0f172a' },
  settingsSubLabel: { fontSize: 12, color: '#64748b', marginTop: 2 },
  pwBtn: { backgroundColor: '#fff', borderRadius: 12, padding: 14, alignItems: 'center', borderWidth: 1, borderColor: '#1a73e8', marginHorizontal: 16, marginBottom: 8 },
  pwText: { color: '#1a73e8', fontSize: 16, fontWeight: '600' },
  logoutBtn: { backgroundColor: '#fff', borderRadius: 12, padding: 14, alignItems: 'center', borderWidth: 1, borderColor: '#d32f2f', marginHorizontal: 16, marginBottom: 16 },
  logoutText: { color: '#d32f2f', fontSize: 16, fontWeight: '600' },
  versionText: { color: '#94a3b8', fontSize: 11, textAlign: 'center', marginTop: 12 },
  updateBadge: { backgroundColor: '#2563eb', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, marginLeft: 8 },
  updateBadgeText: { color: '#fff', fontSize: 11, fontWeight: '600' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalBox: { backgroundColor: '#fff', borderRadius: 14, padding: 24, width: '90%', maxWidth: 360, shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.2, shadowRadius: 16, elevation: 8 },
  modalTitle: { color: '#0f172a', fontSize: 18, fontWeight: '700', marginBottom: 16 },
  inputLabel: { color: '#64748b', fontSize: 12, marginBottom: 4, marginTop: 10 },
  modalInput: { backgroundColor: '#f8fafc', borderRadius: 8, borderWidth: 1, borderColor: '#e2e8f0', color: '#0f172a', fontSize: 14, padding: 12, marginBottom: 8 },
  modalCancelBtn: { flex: 1, alignItems: 'center', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#e2e8f0' },
  modalSaveBtn: { flex: 1, alignItems: 'center', padding: 12, borderRadius: 8, backgroundColor: '#1a73e8' },
  updateCard: {
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    borderRadius: 14,
    padding: 14,
    marginHorizontal: 16,
    marginTop: 6,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  updateCardTitle: { fontSize: 14, fontWeight: '700', color: '#1e40af' },
  updateCardSub: { fontSize: 12, color: '#3b82f6', fontWeight: '600', marginTop: 1 },
  updateCardNotes: { fontSize: 11, color: '#64748b', marginTop: 3 },
  updateCardBtn: {
    backgroundColor: '#1a73e8',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 90,
  },
  updateCardBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  sigModalContainer: {
    flex: 1,
    backgroundColor: '#fff',
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) : 0,
  },
  sigModalHeader: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  sigModalCancelBtn: { paddingVertical: 6, paddingHorizontal: 8 },
  sigModalCancelText: { color: '#64748b', fontSize: 14, fontWeight: '600' },
  sigModalHeaderTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a' },
  sigModalSaveBtn: {
    backgroundColor: '#1a73e8',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  sigModalSaveText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  sigModalBanner: {
    backgroundColor: '#eff6ff',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#bfdbfe',
  },
  sigModalBannerText: { fontSize: 12, color: '#1e40af', lineHeight: 18 },
  sigModalEditorContainer: {
    flex: 1,
    backgroundColor: '#fff',
  },
  formatToolbarCard: {
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  formatToolbarHeader: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  formatStrip: {
    paddingHorizontal: 10,
    paddingBottom: 8,
    flexDirection: 'row',
  },
  formatToolBtn: {
    width: 34,
    height: 34,
    borderRadius: 6,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  formatToolText: { fontSize: 15, color: '#1e293b' },
  formatChipBtn: {
    paddingHorizontal: 10,
    height: 34,
    borderRadius: 6,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  formatChipText: { fontSize: 12, color: '#1e293b', fontWeight: '500' },
  formatColorDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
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
})
