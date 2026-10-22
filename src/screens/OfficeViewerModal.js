import React, { useState, useEffect, useRef } from 'react'
import { Modal, View, Text, TouchableOpacity, SafeAreaView, StatusBar, StyleSheet, Platform, ActivityIndicator, Linking, Alert } from 'react-native'
import { WebView } from 'react-native-webview'
import * as FileSystem from 'expo-file-system/legacy'
import { downloadDriveFile, getToken, getServer } from '../api'
import { useAuth } from '../AuthContext'

export default function OfficeViewerModal({ visible, file, creds, onClose }) {
  const [phase, setPhase] = useState('loading')
  const [editorUrl, setEditorUrl] = useState(null)
  const webViewRef = useRef(null)
  const { user } = useAuth()
  const authUser = user?.split?.('@')?.[0] || user || ''
  const loginDoneRef = useRef(false)

  useEffect(() => {
    if (!visible || !file || !creds) return
    setPhase('loading')
    setEditorUrl(null)
    loginDoneRef.current = false

    ;(async () => {
      try {
        const filePath = '/' + (file.path || '').replace(/^\/+/, '')
        const token = getToken()
        const server = getServer()
        const res = await fetch((server || '') + '/api/nextcloud/onlyoffice-url?path=' + encodeURIComponent(filePath), {
          headers: { Authorization: 'Bearer ' + token }
        })
        const result = await res.json()
        if (result?.ok && result.url) {
          setEditorUrl(result.url)
          setPhase('login')
          return
        }
      } catch {}

      setPhase('login')
    })()
  }, [visible, file?.path])

  const injectLoginScript = (u, p) => `
    (function() {
      var maxAttempts = 100, attempt = 0;
      var timer = setInterval(function() {
        attempt++;
        var userInput = document.querySelector('input[name="user"]');
        var passInput = document.querySelector('input[name="password"]');
        if ((userInput && passInput) || attempt >= maxAttempts) {
          clearInterval(timer);
          if (userInput && passInput) {
            userInput.value = ${JSON.stringify(u)};
            passInput.value = ${JSON.stringify(p)};
            var token = document.head.getAttribute('data-requesttoken') || '';
            var tokenInput = document.querySelector('input[name="requesttoken"]');
            if (tokenInput) tokenInput.value = token;
            var form = document.querySelector('form');
            var btn = document.querySelector('input[type="submit"], button[type="submit"]');
            if (btn) btn.click();
            else if (form) form.submit();
          }
        }
      }, 150);
    })();
  `

  const handleNavChange = (navState) => {
    if (!editorUrl || loginDoneRef.current) return
    if (!navState.url.includes('/login')) {
      loginDoneRef.current = true
      setTimeout(() => {
        if (webViewRef.current) {
          webViewRef.current.injectJavaScript(`window.location.href = ${JSON.stringify(editorUrl)}`)
        }
        setPhase('editor')
      }, 500)
    }
  }

  if (!visible || !file || !creds) return null

  const ncServer = (creds.server || 'https://documentos.mipremiumx.com').replace(/\/+$/, '')

  const handleOpenExternal = async () => {
    try {
      const downloaded = await downloadDriveFile(file.path, creds)
      const ext = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : 'xlsx'
      const localUri = FileSystem.cacheDirectory + 'office_' + Date.now() + '.' + ext
      await FileSystem.writeAsStringAsync(localUri, downloaded.base64, { encoding: FileSystem.EncodingType.Base64 })
      if (Platform.OS === 'android') {
        const contentUri = await FileSystem.getContentUriAsync(localUri)
        try {
          const IntentLauncher = await import('expo-intent-launcher')
          await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
            data: contentUri,
            flags: 1,
            type: downloaded.mimeType || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          })
        } catch {
          await Linking.openURL(contentUri)
        }
      } else {
        await Linking.openURL(localUri)
      }
    } catch (e) {
      Alert.alert('Error', 'No se pudo abrir externamente: ' + e.message)
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.safeArea}>
        <StatusBar barStyle="dark-content" backgroundColor="#fff" />
        <View style={s.header}>
          <TouchableOpacity onPress={onClose} style={s.closeBtn}>
            <Text style={s.closeText}>✕ Cerrar</Text>
          </TouchableOpacity>
          <Text style={s.title} numberOfLines={1}>{file.name || 'Documento'}</Text>
          <TouchableOpacity onPress={handleOpenExternal} style={s.openAppBtn}>
            <Text style={s.openAppText}>Abrir con app</Text>
          </TouchableOpacity>
        </View>

        {phase === 'loading' && (
          <View style={s.loadingOverlay}>
            <ActivityIndicator size="large" color="#1a73e8" />
            <Text style={s.loadingText}>Preparando editor...</Text>
          </View>
        )}

        {(phase === 'login' || phase === 'editor') && (
          <WebView
            ref={webViewRef}
            source={{ uri: phase === 'login' ? `${ncServer}/index.php/login` : editorUrl }}
            style={{ flex: 1 }}
            javaScriptEnabled
            domStorageEnabled
            startInLoadingState
            scalesPageToFit
            onLoadEnd={() => {
              const ncUser = creds.ncUser || creds.user || authUser
              const ncPass = creds.ncPass || creds.pass
              if (webViewRef.current && ncUser && ncPass && !loginDoneRef.current) {
                webViewRef.current.injectJavaScript(injectLoginScript(ncUser, ncPass))
              }
            }}
            onNavigationStateChange={handleNavChange}
            onError={() => setPhase('error')}
            onHttpError={(e) => {
              if (e.nativeEvent.statusCode >= 400 && loginDoneRef.current) {
                setPhase('error')
              }
            }}
            renderLoading={() => (
              <View style={s.loadingOverlay}>
                <ActivityIndicator size="large" color="#1a73e8" />
                <Text style={s.loadingText}>
                  {phase === 'login' ? 'Iniciando sesion en Nextcloud...' : 'Abriendo OnlyOffice...'}
                </Text>
              </View>
            )}
          />
        )}

        {phase === 'error' && (
          <View style={s.errorContainer}>
            <Text style={s.errorTitle}>No se pudo abrir el editor</Text>
            <Text style={s.errorMsg}>Intenta abrir el archivo desde tu navegador o usa "Abrir con app"</Text>
            <TouchableOpacity style={s.openBrowserBtn} onPress={() => {
              if (editorUrl) Linking.openURL(editorUrl)
            }}>
              <Text style={s.openBrowserText}>Abrir en navegador</Text>
            </TouchableOpacity>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  )
}

const s = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#fff',
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0,
  },
  header: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    backgroundColor: '#f8fafc',
  },
  closeBtn: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: '#e2e8f0',
    borderRadius: 6,
    marginRight: 12,
  },
  closeText: {
    color: '#334155',
    fontWeight: 'bold',
    fontSize: 14,
  },
  openAppBtn: {
    backgroundColor: '#2563eb',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  openAppText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  title: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: '#0f172a',
  },
  loadingOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    color: '#64748b',
    fontSize: 14,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1e293b',
    marginBottom: 8,
  },
  errorMsg: {
    fontSize: 14,
    color: '#64748b',
    marginBottom: 20,
    textAlign: 'center',
  },
  openBrowserBtn: {
    backgroundColor: '#1a73e8',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  openBrowserText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
})
