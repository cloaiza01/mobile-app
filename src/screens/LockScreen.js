import React, { useEffect, useState } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert } from 'react-native'
import * as LocalAuthentication from 'expo-local-authentication'
import * as SecureStore from 'expo-secure-store'

const LOCK_KEY = 'app_lock_enabled'

export async function isLockEnabled() {
  try {
    const v = await SecureStore.getItemAsync(LOCK_KEY)
    return v === '1'
  } catch {
    return false
  }
}

export async function setLockEnabled(enabled) {
  try {
    if (enabled) await SecureStore.setItemAsync(LOCK_KEY, '1')
    else await SecureStore.deleteItemAsync(LOCK_KEY)
  } catch {}
}

export default function LockScreen({ onUnlock }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const tryUnlock = async () => {
    setLoading(true)
    setError('')
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync()
      const isEnrolled = await LocalAuthentication.isEnrolledAsync()
      if (!hasHardware || !isEnrolled) {
        // Sin biometría registrada: pedir PIN del sistema vía authenticateAsync
        // (Android mostrará el PIN/patrón del dispositivo).
        const res = await LocalAuthentication.authenticateAsync({
          promptMessage: 'Desbloquear Klix Correo',
          fallbackLabel: 'Usar PIN',
          disableDeviceFallback: false,
        })
        if (res.success) { onUnlock(); return }
        setError('No se pudo desbloquear. Intenta de nuevo.')
      } else {
        const res = await LocalAuthentication.authenticateAsync({
          promptMessage: 'Desbloquear con huella o rostro',
          fallbackLabel: 'Usar PIN',
          disableDeviceFallback: false,
        })
        if (res.success) { onUnlock(); return }
        setError(res.error === 'user_cancel' ? '' : 'Autenticación fallida. Intenta de nuevo.')
      }
    } catch (e) {
      setError(e?.message || 'Error de autenticación')
    }
    setLoading(false)
  }

  useEffect(() => { tryUnlock() }, [])

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Klix Correo</Text>
      <Text style={styles.subtitle}>App bloqueada</Text>
      {loading ? (
        <ActivityIndicator size="large" color="#1a73e8" style={{ marginTop: 24 }} />
      ) : (
        <TouchableOpacity style={styles.btn} onPress={tryUnlock}>
          <Text style={styles.btnText}>Desbloquear</Text>
        </TouchableOpacity>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0f172a', padding: 24 },
  title: { fontSize: 24, fontWeight: '700', color: '#fff', marginBottom: 4 },
  subtitle: { fontSize: 14, color: '#94a3b8', marginBottom: 24 },
  btn: { backgroundColor: '#1a73e8', paddingHorizontal: 32, paddingVertical: 12, borderRadius: 10, marginTop: 16 },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  error: { color: '#ef4444', fontSize: 13, marginTop: 16, textAlign: 'center' },
})
