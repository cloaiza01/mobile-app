import React from 'react'
import { StatusBar, View, Text, ActivityIndicator, AppState } from 'react-native'
import { NavigationContainer } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { AuthProvider, useAuth } from './src/AuthContext'
import { isLockEnabled, setLockEnabled } from './src/screens/LockScreen'
import LockScreen from './src/screens/LockScreen'
import * as Notifications from 'expo-notifications'
import * as Location from 'expo-location'
import { Camera } from 'expo-camera'

import LoginScreen from './src/screens/LoginScreen'
import ScanScreen from './src/screens/ScanScreen'
import InboxScreen from './src/screens/InboxScreen'
import EmailDetailScreen from './src/screens/EmailDetailScreen'
import ComposeScreen from './src/screens/ComposeScreen'
import CalendarScreen from './src/screens/CalendarScreen'
import ContactsScreen from './src/screens/ContactsScreen'
import SettingsScreen from './src/screens/SettingsScreen'
import WhatsAppScreen from './src/screens/WhatsAppScreen'
import DriveScreen from './src/screens/DriveScreen'
import ChecadorScreen from './src/screens/ChecadorScreen'

const DEFAULT_SERVER = 'https://mail.mipremiumx.com'

async function reportToServer(error, stack, extra) {
  try {
    const url = `${DEFAULT_SERVER}/api/mobile/report-crash`
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        error: String(error?.message || error || ''),
        stack: String(stack || ''),
        componentStack: (extra && extra.componentStack) || '',
        appVersion: '2.0.7',
        user: 'diagnostic',
      }),
    })
  } catch (e) { console.warn('report failed:', e?.message) }
}

class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { hasError: false, error: null, info: null } }
  static getDerivedStateFromError(error) { return { hasError: true, error } }
  componentDidCatch(error, info) {
    console.error('[EB]', error?.message, error?.stack)
    this.setState({ info })
    reportToServer(error, error?.stack, { componentStack: info?.componentStack })
  }
  render() {
    if (this.state.hasError) {
      return (
        <View style={{ flex: 1, backgroundColor: '#fff', padding: 20, justifyContent: 'center' }}>
          <Text style={{ fontSize: 18, fontWeight: 'bold', color: '#d32f2f', marginBottom: 10 }}>Error en la app</Text>
          <Text selectable style={{ fontSize: 13, color: '#333', fontFamily: 'monospace' }}>{String(this.state.error?.message || this.state.error)}</Text>
          <Text selectable style={{ fontSize: 11, color: '#666', marginTop: 8, fontFamily: 'monospace' }}>{String(this.state.error?.stack || '').slice(0, 1500)}</Text>
          {this.state.info?.componentStack ? (
            <Text selectable style={{ fontSize: 10, color: '#999', marginTop: 8, fontFamily: 'monospace' }}>{String(this.state.info.componentStack).slice(0, 800)}</Text>
          ) : null}
          <Text style={{ fontSize: 11, color: '#999', marginTop: 12 }}>El error se envió al servidor.</Text>
        </View>
      )
    }
    return this.props.children
  }
}

if (global.ErrorUtils) {
  const orig = global.ErrorUtils.getGlobalHandler()
  global.ErrorUtils.setGlobalHandler((error, isFatal) => {
    console.error('[GlobalError]', isFatal ? 'FATAL' : 'NON-FATAL', error?.message, error?.stack)
    reportToServer(error, error?.stack, { fatal: isFatal })
    if (orig) orig(error, isFatal)
  })
}

const Stack = createNativeStackNavigator()
const Tab = createBottomTabNavigator()

function tabIcon(char) {
  return { tabBarIcon: ({ color, size }) => <Text style={{ color, fontSize: size }}>{char}</Text> }
}

function InboxStack() {
  return (
    <Stack.Navigator>
      <Stack.Screen name="InboxList" component={InboxScreen} options={{ title: 'Correo' }} />
      <Stack.Screen name="EmailDetail" component={EmailDetailScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Compose" component={ComposeScreen} options={{ headerShown: false }} />
    </Stack.Navigator>
  )
}

function MainTabs() {
  return (
    <Tab.Navigator screenOptions={{ tabBarActiveTintColor: '#1a73e8', headerShown: false }}>
      <Tab.Screen name="Inbox" component={InboxStack} options={{ ...tabIcon('📥'), tabBarLabel: 'Correo', title: 'Correo' }} />
      <Tab.Screen name="Checador" component={ChecadorScreen} options={{ ...tabIcon('🕒'), tabBarLabel: 'Checador', title: 'Checador' }} />
      <Tab.Screen name="Contacts" component={ContactsScreen} options={{ ...tabIcon('📇'), tabBarLabel: 'Contactos', title: 'Contactos' }} />
      <Tab.Screen name="Calendar" component={CalendarScreen} options={{ ...tabIcon('📅'), tabBarLabel: 'Calendario', title: 'Calendario' }} />
      <Tab.Screen name="WhatsApp" component={WhatsAppScreen} options={{ ...tabIcon('💬'), tabBarLabel: 'WhatsApp', title: 'WhatsApp' }} />
      <Tab.Screen name="Drive" component={DriveScreen} options={{ ...tabIcon('📁'), tabBarLabel: 'Drive', title: 'Drive' }} />
      <Tab.Screen name="Settings" component={SettingsScreen} options={{ ...tabIcon('⚙️'), tabBarLabel: 'Ajustes', title: 'Ajustes' }} />
    </Tab.Navigator>
  )
}

function AuthStack() {
  return (
    <Stack.Navigator initialRouteName="Login" screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="Scan" component={ScanScreen} />
    </Stack.Navigator>
  )
}

function AppContent() {
  const { isLoading, token } = useAuth()
  const [locked, setLocked] = React.useState(false)
  const [lockChecked, setLockChecked] = React.useState(false)
  const appState = React.useRef(AppState.currentState)

  // ── Verificar bloqueo y permisos al montar ──────────
  React.useEffect(() => {
    let isMounted = true

    const initLockAndPerms = async () => {
      if (token) {
        try {
          const enabled = await isLockEnabled()
          if (isMounted) {
            setLocked(enabled)
            setLockChecked(true)
          }
        } catch {
          if (isMounted) setLockChecked(true)
        }
      } else {
        if (isMounted) {
          setLocked(false)
          setLockChecked(true)
        }
      }

      // Solicitar permisos de forma secuencial y suave (evita colisión de diálogos en Android)
      try {
        const { status: nStatus } = await Notifications.getPermissionsAsync()
        if (nStatus !== 'granted') {
          await Notifications.requestPermissionsAsync()
        }
      } catch (e) { console.warn('Notif perm error:', e?.message) }

      await new Promise(r => setTimeout(r, 600))

      try {
        const { status: lStatus } = await Location.getForegroundPermissionsAsync()
        if (lStatus !== 'granted') {
          await Location.requestForegroundPermissionsAsync()
        }
      } catch (e) { console.warn('Location perm error:', e?.message) }

      await new Promise(r => setTimeout(r, 600))

      try {
        const { status: cStatus } = await Camera.getCameraPermissionsAsync()
        if (cStatus !== 'granted') {
          await Camera.requestCameraPermissionsAsync()
        }
      } catch (e) { console.warn('Camera perm error:', e?.message) }
    }

    initLockAndPerms()
    return () => { isMounted = false }
  }, [token])

  // ── Bloquear al volver de background ────────────
  React.useEffect(() => {
    const subscription = AppState.addEventListener('change', async (nextState) => {
      if (!token) return
      if (appState.current && appState.current.match(/inactive|background/) && nextState === 'active') {
        try {
          const enabled = await isLockEnabled()
          if (enabled) {
            setLocked(true)
          }
        } catch {}
      }
      appState.current = nextState
    })
    return () => subscription.remove()
  }, [token])

  if (isLoading || !lockChecked) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar barStyle="dark-content" />
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color="#1a73e8" />
        </View>
      </GestureHandlerRootView>
    )
  }
  if (token && locked) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <StatusBar barStyle="dark-content" />
        <LockScreen onUnlock={() => setLocked(false)} />
      </GestureHandlerRootView>
    )
  }
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar barStyle="dark-content" />
      <NavigationContainer>
        {token ? <MainTabs /> : <AuthStack />}
      </NavigationContainer>
    </GestureHandlerRootView>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ErrorBoundary>
  )
}
