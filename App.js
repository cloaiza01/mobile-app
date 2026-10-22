import React, { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, View, StatusBar, TouchableOpacity, Text, ScrollView, Alert, Linking, ImageBackground, Platform, Modal } from 'react-native'
import { NavigationContainer, useNavigation } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import Constants from 'expo-constants'
import * as Application from 'expo-application'
import * as FileSystem from 'expo-file-system/legacy'
import * as Notifications from 'expo-notifications'
import AsyncStorage from '@react-native-async-storage/async-storage'


import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { AuthProvider, useAuth } from './src/AuthContext'
import ScanScreen from './src/screens/ScanScreen'
import LoginScreen from './src/screens/LoginScreen'
import InboxScreen from './src/screens/InboxScreen'
import EmailDetailScreen from './src/screens/EmailDetailScreen'
import ComposeScreen from './src/screens/ComposeScreen'
import CalendarScreen from './src/screens/CalendarScreen'
import ContactsScreen from './src/screens/ContactsScreen'
import SettingsScreen from './src/screens/SettingsScreen'
import WhatsAppScreen from './src/screens/WhatsAppScreen'
import DriveScreen from './src/screens/DriveScreen'
import { useEmailNotifications } from './src/useNotifications'
import { getServer, sendCrashReport } from './src/api'
import ExpoApkInstaller from './modules/expo-apk-installer/src/index'

// Capturar errores globales de promesas no manejadas
if (global.ErrorUtils) {
  const originalHandler = global.ErrorUtils.getGlobalHandler()
  global.ErrorUtils.setGlobalHandler((error, isFatal) => {
    console.error('[GlobalError]', isFatal ? 'FATAL' : 'NON-FATAL', error?.message, error?.stack)
    sendCrashReport(error?.message, error?.stack, '').catch(() => {})
    if (originalHandler) originalHandler(error, isFatal)
  })
}

// ── Error Boundary ──────────────────────────────────────────────────────────
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null, info: null, reportStatus: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, info) {
    this.setState({ info })
    console.error('[ErrorBoundary] Crash capturado:', error?.message)
    console.error('[ErrorBoundary] Stack:', error?.stack)
    console.error('[ErrorBoundary] Component Stack:', info?.componentStack)
    this.sendReport(error, info)
  }

  async sendReport(error, info) {
    try {
      this.setState({ reportStatus: 'sending' })
      await sendCrashReport(error?.message, error?.stack, info?.componentStack)
      this.setState({ reportStatus: 'sent' })
    } catch {
      this.setState({ reportStatus: 'failed' })
    }
  }

  render() {
    if (this.state.hasError) {
      const errMsg = this.state.error?.message || 'Error desconocido'
      const errStack = this.state.error?.stack || ''
      const compStack = this.state.info?.componentStack || ''

      return (
        <View style={{ flex: 1, backgroundColor: '#0f172a' }}>
          <View style={{ backgroundColor: '#dc2626', padding: 16, paddingTop: 50 }}>
            <Text style={{ color: '#fff', fontSize: 18, fontWeight: 'bold' }}>La app encontró un error</Text>
            <Text style={{ color: '#fecaca', fontSize: 13, marginTop: 4 }}>El reporte se enviará automáticamente para solucionarlo</Text>
            {this.state.reportStatus === 'sending' && <Text style={{ color: '#fbbf24', fontSize: 12, marginTop: 4 }}>Enviando reporte...</Text>}
            {this.state.reportStatus === 'sent' && <Text style={{ color: '#4ade80', fontSize: 12, marginTop: 4 }}>Reporte enviado correctamente</Text>}
            {this.state.reportStatus === 'failed' && <Text style={{ color: '#f87171', fontSize: 12, marginTop: 4 }}>No se pudo enviar el reporte automáticamente</Text>}
          </View>

          <ScrollView style={{ flex: 1, padding: 12 }}>
            <View style={{ backgroundColor: '#1e293b', borderRadius: 8, padding: 12, marginBottom: 12 }}>
              <Text style={{ color: '#f87171', fontSize: 14, fontWeight: 'bold', marginBottom: 6 }}>Mensaje del error:</Text>
              <Text style={{ color: '#fca5a5', fontSize: 13, fontFamily: 'monospace' }}>{errMsg}</Text>
            </View>

            <View style={{ backgroundColor: '#1e293b', borderRadius: 8, padding: 12, marginBottom: 12 }}>
              <Text style={{ color: '#94a3b8', fontSize: 12, fontWeight: 'bold', marginBottom: 6 }}>Stack Trace:</Text>
              <Text selectable style={{ color: '#cbd5e1', fontSize: 10, fontFamily: 'monospace' }}>{errStack}</Text>
            </View>

            {compStack ? (
              <View style={{ backgroundColor: '#1e293b', borderRadius: 8, padding: 12, marginBottom: 12 }}>
                <Text style={{ color: '#94a3b8', fontSize: 12, fontWeight: 'bold', marginBottom: 6 }}>Component Stack:</Text>
                <Text selectable style={{ color: '#cbd5e1', fontSize: 10, fontFamily: 'monospace' }}>{compStack}</Text>
              </View>
            ) : null}
          </ScrollView>

          <View style={{ padding: 16, gap: 10 }}>
            <TouchableOpacity
              style={{ backgroundColor: '#2563eb', borderRadius: 8, padding: 14, alignItems: 'center' }}
              onPress={() => this.setState({ hasError: false, error: null, info: null, reportStatus: null })}
            >
              <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600' }}>Reintentar</Text>
            </TouchableOpacity>
          </View>
        </View>
      )
    }
    return this.props.children
  }
}
// ────────────────────────────────────────────────────────────────────────────

const Stack = createNativeStackNavigator()
const Tab = createBottomTabNavigator()
const InboxStack = createNativeStackNavigator()

function InboxStackScreen() {
  return (
    <InboxStack.Navigator>
      <InboxStack.Screen name="InboxList" component={InboxScreen} options={{ title: 'Correo', headerRight: () => (
        <ComposeButton />
      )}} />
      <InboxStack.Screen name="EmailDetail" component={EmailDetailScreen} options={{ title: 'Correo' }} />
      <InboxStack.Screen name="Compose" component={ComposeScreen} options={{ title: 'Nuevo correo' }} />
    </InboxStack.Navigator>
  )
}

function ComposeButton() {
  const navigation = useNavigation()
  return (
    <TouchableOpacity style={{ marginRight: 16, padding: 4 }} onPress={() => navigation.navigate('Compose')}>
      <Text style={{ fontSize: 24, color: '#1a73e8', fontWeight: '300' }}>{'\u270E'}</Text>
    </TouchableOpacity>
  )
}

function MainTabs() {
  useEmailNotifications()
  const navigation = useNavigation()
  const checkedRef = useRef(false)
  const [updateInfo, setUpdateInfo] = useState(null)
  const [downloadProgress, setDownloadProgress] = useState(0)
  const [downloading, setDownloading] = useState(false)
  const [downloadComplete, setDownloadComplete] = useState(false)

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(response => {
      const data = response?.notification?.request?.content?.data
      if (data?.type === 'new_whatsapp') {
        navigation.navigate('WhatsApp', { phone: data.phone || null })
      } else if (data?.type === 'new_email') {
        navigation.navigate('Inbox')
      }
    })
    return () => sub?.remove()
  }, [navigation])

  useEffect(() => {
    if (checkedRef.current) return
    checkedRef.current = true
    ;(async () => {
      try {
        const server = getServer()
        if (!server) return
        const res = await fetch(server.replace(/\/+$/, '') + '/api/apk/version')
        if (!res.ok) return
        const data = await res.json()
        const nativeVer = (Application.nativeApplicationVersion || '').toString().trim()
        const serverVer = (data.version || '').toString().trim()
        if (!serverVer || serverVer === nativeVer) return
        setUpdateInfo(data)
      } catch {}
    })()
  }, [])

  const startDownload = async () => {
    if (!updateInfo) return
    setDownloading(true)
    setDownloadProgress(0)
    try {
      const server = getServer()
      const downloadUrl = server.replace(/\/+$/, '') + updateInfo.url
      const localUri = FileSystem.cacheDirectory + 'CorreoMIP.apk'
      const download = FileSystem.createDownloadResumable(
        downloadUrl,
        localUri,
        {},
        ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
          const pct = totalBytesExpectedToWrite > 0 ? totalBytesWritten / totalBytesExpectedToWrite : 0
          setDownloadProgress(pct)
        }
      )
      const result = await download.downloadAsync()
      if (result && result.uri) {
        setDownloadProgress(1)
        setDownloadComplete(true)
      }
    } catch (e) {
      Alert.alert('Error', 'No se pudo descargar la actualización: ' + e.message)
      setDownloading(false)
      setDownloadProgress(0)
    }
  }

  const installUpdate = async () => {
    try {
      const localUri = FileSystem.cacheDirectory + 'CorreoMIP.apk'
      if (Platform.OS === 'android') {
        const info = await FileSystem.getInfoAsync(localUri)
        if (!info.exists) {
          Alert.alert('Error', 'El archivo APK no se encontró. Intenta descargar de nuevo.')
          return
        }
        const filePath = localUri.replace(/^file:\/\//, '')
        const result = await ExpoApkInstaller.installApk(filePath)
        if (!result?.success) {
          const server = getServer()
          const dlUrl = server ? server.replace(/\/+$/, '') + '/api/apk/download' : null
          if (dlUrl) {
            Alert.alert(
              'Actualización',
              'No se pudo instalar directamente. Se abrirá la descarga en el navegador.',
              [{ text: 'OK', onPress: () => Linking.openURL(dlUrl) }]
            )
          } else {
            Alert.alert('Error de instalación', result?.error || 'No se pudo iniciar la instalación')
          }
          return
        }
        setUpdateInfo(null)
        setDownloadComplete(false)
        setDownloading(false)
        setDownloadProgress(0)
        Alert.alert(
          'Instalación',
          'Se abrió el instalador de Android. Toca "Instalar" y después cierra y vuelve a abrir la app para aplicar la actualización.',
          [{ text: 'Entendido' }]
        )
      } else {
        await Linking.openURL(localUri)
      }
    } catch (e) {
      sendCrashReport('installUpdate error', e.message, e.stack).catch(() => {})
      Alert.alert('Error de instalación', e.message)
    }
  }

  return (
    <>
      <Tab.Navigator screenOptions={{ tabBarActiveTintColor: '#1a73e8', headerShown: false }}>
        <Tab.Screen name="Inbox" component={InboxStackScreen} options={{
          tabBarLabel: 'Correo',
          title: 'Correo',
          tabBarIcon: ({ color, size }) => <Text style={{ fontSize: size, color }}>{'\u2709'}</Text>
        }} />
        <Tab.Screen name="Contacts" component={ContactsScreen} options={{
          tabBarLabel: 'Contactos',
          title: 'Contactos',
          tabBarIcon: ({ color, size }) => <Text style={{ fontSize: size, color }}>{'\u{1F464}'}</Text>
        }} />
        <Tab.Screen name="Calendar" component={CalendarScreen} options={{
          tabBarLabel: 'Calendario',
          title: 'Calendario',
          tabBarIcon: ({ color, size }) => <Text style={{ fontSize: size, color }}>{'\u{1F4C5}'}</Text>
        }} />
        <Tab.Screen name="WhatsApp" component={WhatsAppScreen} options={{
          tabBarLabel: 'WhatsApp',
          title: 'WhatsApp',
          tabBarIcon: ({ color, size }) => <Text style={{ fontSize: size, color }}>{'\u{1F4AC}'}</Text>
        }} />
        <Tab.Screen name="Drive" component={DriveScreen} options={{
          tabBarLabel: 'Drive',
          title: 'Drive',
          tabBarIcon: ({ color, size }) => <Text style={{ fontSize: size, color }}>{'\u{1F4C1}'}</Text>
        }} />
        <Tab.Screen name="Settings" component={SettingsScreen} options={{
          tabBarLabel: 'Ajustes',
          title: 'Ajustes',
          tabBarIcon: ({ color, size }) => <Text style={{ fontSize: size, color }}>{'\u2699'}</Text>
        }} />
      </Tab.Navigator>
      <Modal visible={!!updateInfo} transparent animationType="fade" onRequestClose={() => { if (!downloading) setUpdateInfo(null) }}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 24 }}>
          <View style={{ backgroundColor: '#1e293b', borderRadius: 16, padding: 24, width: '100%', maxWidth: 340, alignItems: 'center' }}>
            {!downloadComplete ? (
              <>
                {!downloading ? (
                  <>
                    <Text style={{ color: '#38bdf8', fontSize: 40, marginBottom: 12 }}>{'\u2B07'}</Text>
                    <Text style={{ color: '#e2e8f0', fontSize: 18, fontWeight: 'bold', marginBottom: 8 }}>Actualización disponible</Text>
                    <Text style={{ color: '#94a3b8', fontSize: 14, textAlign: 'center', marginBottom: 20 }}>
                      Versión {updateInfo?.version || ''}{'\n'}{updateInfo?.notes || ''}
                    </Text>
                    <TouchableOpacity
                      style={{ backgroundColor: '#2563eb', borderRadius: 8, paddingVertical: 12, paddingHorizontal: 32, width: '100%', alignItems: 'center' }}
                      onPress={startDownload}
                    >
                      <Text style={{ color: '#fff', fontSize: 16, fontWeight: '600' }}>Actualizar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={{ marginTop: 10 }}
                      onPress={() => setUpdateInfo(null)}
                    >
                      <Text style={{ color: '#94a3b8', fontSize: 14 }}>Más tarde</Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
                    <Text style={{ color: '#e2e8f0', fontSize: 18, fontWeight: 'bold', marginBottom: 16 }}>Descargando...</Text>
                    <View style={{ width: '100%', height: 8, backgroundColor: '#0f172a', borderRadius: 4, overflow: 'hidden', marginBottom: 12 }}>
                      <View style={{ width: `${Math.round(downloadProgress * 100)}%`, height: '100%', backgroundColor: '#2563eb', borderRadius: 4 }} />
                    </View>
                    <Text style={{ color: '#94a3b8', fontSize: 13 }}>{Math.round(downloadProgress * 100)}%</Text>
                  </>
                )}
              </>
            ) : (
              <>
                <Text style={{ color: '#4ade80', fontSize: 40, marginBottom: 12 }}>{'\u2714'}</Text>
                <Text style={{ color: '#e2e8f0', fontSize: 18, fontWeight: 'bold', marginBottom: 8 }}>Descarga completa</Text>
                <Text style={{ color: '#94a3b8', fontSize: 14, textAlign: 'center', marginBottom: 20 }}>
                  La app se reiniciará después de la instalación
                </Text>
                <TouchableOpacity
                  style={{ backgroundColor: '#2563eb', borderRadius: 8, paddingVertical: 12, paddingHorizontal: 32, width: '100%', alignItems: 'center' }}
                  onPress={installUpdate}
                >
                  <Text style={{ color: '#fff', fontSize: 16, fontWeight: '600' }}>Instalar</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>
    </>
  )
}

function AuthStack() {
  return (
    <Stack.Navigator initialRouteName="Login" screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: true, title: 'Iniciar sesión' }} />
      <Stack.Screen name="Scan" component={ScanScreen} />
    </Stack.Navigator>
  )
}

function AppContent() {
  const { isLoading, token } = useAuth()

  if (isLoading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color="#1a73e8" />
      </View>
    )
  }

  return (
    <NavigationContainer>
      {token ? <MainTabs /> : <AuthStack />}
    </NavigationContainer>
  )
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <ErrorBoundary>
      <AuthProvider>
        <StatusBar barStyle="dark-content" />
        <ImageBackground source={require('./assets/bg.png')} style={{ flex: 1 }} resizeMode="cover">
          <AppContent />
        </ImageBackground>
      </AuthProvider>
    </ErrorBoundary>
    </GestureHandlerRootView>
  )
}

