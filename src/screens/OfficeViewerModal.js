import React, { useState, useEffect, useRef } from 'react'
import { Modal, View, Text, TouchableOpacity, SafeAreaView, StatusBar, StyleSheet, Platform, ActivityIndicator, Linking, Alert } from 'react-native'
import { WebView } from 'react-native-webview'
import * as FileSystem from 'expo-file-system/legacy'
import { downloadDriveFile, getToken, getServer } from '../api'
import { useAuth } from '../AuthContext'

function generateTextHtml(content, ext, filename) {
  const safeContent = (content || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

  let bodyHtml = ''
  if (ext === 'md') {
    bodyHtml = safeContent
      .replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/^### (.*$)/gim, '<h3>$1</h3>')
      .replace(/^## (.*$)/gim, '<h2>$1</h2>')
      .replace(/^# (.*$)/gim, '<h1>$1</h1>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/^> (.*$)/gim, '<blockquote>$1</blockquote>')
      .replace(/^\s*[-*]\s+(.*$)/gim, '<li>$1</li>')
      .replace(/\n\n/g, '<br><br>')
      .replace(/\n/g, '<br>')
  } else {
    bodyHtml = `<pre style="white-space: pre-wrap; word-break: break-word; font-family: monospace; font-size: 13px; line-height: 1.5;">${safeContent}</pre>`
  }

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=3.0" />
        <style>
          * { box-sizing: border-box; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; padding: 20px; line-height: 1.6; color: #1e293b; background: #ffffff; margin: 0; }
          h1, h2, h3 { color: #0f172a; margin-top: 1.2em; margin-bottom: 0.5em; }
          h1 { border-bottom: 1px solid #e2e8f0; padding-bottom: 8px; font-size: 1.5em; }
          h2 { font-size: 1.3em; }
          h3 { font-size: 1.1em; }
          code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-family: monospace; font-size: 0.9em; color: #0284c7; }
          pre { background: #0f172a; color: #f8fafc; padding: 14px; border-radius: 8px; overflow-x: auto; font-family: monospace; }
          pre code { background: transparent; color: inherit; padding: 0; }
          blockquote { border-left: 4px solid #3b82f6; margin: 12px 0; padding-left: 12px; color: #475569; }
          li { margin-bottom: 4px; }
          table { border-collapse: collapse; width: 100%; margin: 16px 0; }
          th, td { border: 1px solid #cbd5e1; padding: 8px 12px; text-align: left; }
          th { background: #f8fafc; }
        </style>
      </head>
      <body>
        <div style="font-size: 12px; color: #94a3b8; margin-bottom: 16px; border-bottom: 1px solid #f1f5f9; padding-bottom: 8px;">
          📄 ${filename || 'Documento'}
        </div>
        ${bodyHtml}
      </body>
    </html>
  `
}

export default function OfficeViewerModal({ visible, file, creds, onClose }) {
  const [phase, setPhase] = useState('loading')
  const [editorUrl, setEditorUrl] = useState(null)
  const [textHtml, setTextHtml] = useState('')
  const webViewRef = useRef(null)
  const { user } = useAuth()
  const authUser = user?.split?.('@')?.[0] || user || ''
  const loginDoneRef = useRef(false)

  const ext = (file?.name || file?.path || '').split('.').pop().toLowerCase()
  const isTextDoc = ['md', 'txt', 'csv', 'json', 'log', 'xml', 'sql', 'js', 'html'].includes(ext)

  useEffect(() => {
    if (!visible || !file || !creds) return
    setPhase('loading')
    setEditorUrl(null)
    setTextHtml('')
    loginDoneRef.current = false

    ;(async () => {
      try {
        if (isTextDoc) {
          const downloaded = await downloadDriveFile(file.path, creds)
          let content = ''
          if (downloaded.localUri) {
            content = await FileSystem.readAsStringAsync(downloaded.localUri, { encoding: FileSystem.EncodingType.UTF8 })
          }
          const renderedHtml = generateTextHtml(content, ext, file.name)
          setTextHtml(renderedHtml)
          setPhase('text')
          return
        }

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
      } catch (err) {
        console.warn('OfficeViewer load error:', err?.message)
      }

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

        {phase === 'text' && (
          <WebView
            originWhitelist={['*']}
            source={{ html: textHtml }}
            style={{ flex: 1 }}
            scalesPageToFit
          />
        )}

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
