import React from 'react'
import { ActivityIndicator, View, StatusBar, TouchableOpacity, Text, ScrollView, Clipboard } from 'react-native'
import { NavigationContainer, useNavigation } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { AuthProvider, useAuth } from './src/AuthContext'
import ScanScreen from './src/screens/ScanScreen'
import LoginScreen from './src/screens/LoginScreen'
import InboxScreen from './src/screens/InboxScreen'
import EmailDetailScreen from './src/screens/EmailDetailScreen'
import ComposeScreen from './src/screens/ComposeScreen'
import CalendarScreen from './src/screens/CalendarScreen'
import ContactsScreen from './src/screens/ContactsScreen'
import SettingsScreen from './src/screens/SettingsScreen'
import { useEmailNotifications } from './src/useNotifications'

// Capturar errores globales de promesas no manejadas
if (global.ErrorUtils) {
  const originalHandler = global.ErrorUtils.getGlobalHandler()
  global.ErrorUtils.setGlobalHandler((error, isFatal) => {
    console.error('[GlobalError]', isFatal ? 'FATAL' : 'NON-FATAL', error?.message, error?.stack)
    if (originalHandler) originalHandler(error, isFatal)
  })
}

// ── Error Boundary ──────────────────────────────────────────────────────────
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null, info: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, info) {
    this.setState({ info })
    console.error('[ErrorBoundary] Crash capturado:', error?.message)
    console.error('[ErrorBoundary] Stack:', error?.stack)
    console.error('[ErrorBoundary] Component Stack:', info?.componentStack)
  }

  render() {
    if (this.state.hasError) {
      const errMsg = this.state.error?.message || 'Error desconocido'
      const errStack = this.state.error?.stack || ''
      const compStack = this.state.info?.componentStack || ''
      const fullText = `ERROR:\n${errMsg}\n\nSTACK:\n${errStack}\n\nCOMPONENT:\n${compStack}`

      return (
        <View style={{ flex: 1, backgroundColor: '#0f172a' }}>
          <View style={{ backgroundColor: '#dc2626', padding: 16, paddingTop: 50 }}>
            <Text style={{ color: '#fff', fontSize: 18, fontWeight: 'bold' }}>💥 La app encontró un error</Text>
            <Text style={{ color: '#fecaca', fontSize: 13, marginTop: 4 }}>Copia el texto de abajo y compártelo para solucionar el problema</Text>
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
              onPress={() => this.setState({ hasError: false, error: null, info: null })}
            >
              <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600' }}>🔄 Reintentar</Text>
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
  return (
    <Tab.Navigator screenOptions={{ tabBarActiveTintColor: '#1a73e8', headerShown: false }}>
      <Tab.Screen name="Inbox" component={InboxStackScreen} options={{
        title: 'Correo',
        tabBarIcon: ({ color, size }) => <Text style={{ fontSize: size, color }}>{'\u2709'}</Text>
      }} />
      <Tab.Screen name="Contacts" component={ContactsScreen} options={{
        title: 'Contactos',
        tabBarIcon: ({ color, size }) => <Text style={{ fontSize: size, color }}>{'\u{1F464}'}</Text>
      }} />
      <Tab.Screen name="Calendar" component={CalendarScreen} options={{
        title: 'Calendario',
        tabBarIcon: ({ color, size }) => <Text style={{ fontSize: size, color }}>{'\u{1F4C5}'}</Text>
      }} />
      <Tab.Screen name="Settings" component={SettingsScreen} options={{
        title: 'Ajustes',
        tabBarIcon: ({ color, size }) => <Text style={{ fontSize: size, color }}>{'\u2699'}</Text>
      }} />
    </Tab.Navigator>
  )
}

function AuthStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Scan" component={ScanScreen} />
      <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: true, title: 'Iniciar sesión' }} />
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
    <ErrorBoundary>
      <AuthProvider>
        <StatusBar barStyle="dark-content" />
        <AppContent />
      </AuthProvider>
    </ErrorBoundary>
  )
}

