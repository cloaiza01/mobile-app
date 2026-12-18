import React, { useState, useEffect } from 'react'
import { View, Text, StyleSheet, Alert, Button, ActivityIndicator } from 'react-native'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { useAuth } from '../AuthContext'

export default function ScanScreen({ navigation }) {
  const [permission, requestPermission] = useCameraPermissions()
  const [scanning, setScanning] = useState(true)
  const [loading, setLoading] = useState(false)
  const [hasRequested, setHasRequested] = useState(false)
  const { login } = useAuth()

  useEffect(() => {
    if (permission && !permission.granted && !hasRequested) {
      setHasRequested(true)
      requestPermission()
    }
  }, [permission, hasRequested])

  const handleBarCodeScanned = async ({ data }) => {
    if (!scanning || loading) return
    setScanning(false)
    setLoading(true)
    try {
      let config = null
      // URL format — fetch config from server (two-scan flow)
      if (data.startsWith('http://') || data.startsWith('https://')) {
        let fetchError = null
        let serverError = null
        try {
          const resp = await fetch(data, {
            headers: { 'X-Mobile-App': 'true', 'Accept': 'application/json' },
          })
          const text = await resp.text()
          let parsed = null
          try { parsed = JSON.parse(text) } catch { parsed = null }
          if (resp.ok && parsed) {
            config = parsed
          } else if (parsed?.error) {
            serverError = parsed.error
          }
        } catch (err) {
          fetchError = err?.message || 'Error de conexión o SSL con el servidor'
        }
        // If we got config from URL, use it
        if (config && config.user && config.server) {
          navigation.replace('Login', { server: config.server, email: config.user, brand: config.brand || '', logoUrl: config.logoUrl || '' })
          setLoading(false)
          return
        }
        if (serverError || fetchError) {
          Alert.alert('Error al leer configuración', serverError || fetchError)
          setScanning(true)
          setLoading(false)
          return
        }
        // URL without config JSON — open in browser (e.g. external link / APK download)
        const { Linking } = require('react-native')
        await Linking.openURL(data)
        setScanning(true)
        setLoading(false)
        return
      }
      // Try JSON format (legacy direct config)
      if (!config && data.trim().startsWith('{')) {
        config = JSON.parse(data)
      }
      // Try old text format (fallback)
      if (!config && data.includes('EMAILADDRESS=')) {
        const lines = data.split('\n')
        const userLine = lines.find(l => l.startsWith('EMAILADDRESS='))
        const imapLine = lines.find(l => l.startsWith('IMAPS='))
        if (userLine && imapLine) {
          const email = userLine.split('=')[1]
          const host = imapLine.split('=')[1]?.split(':')[0]
          config = { user: email, server: `https://${host}` }
        }
      }
      if (config && config.user && config.server) {
        navigation.replace('Login', { server: config.server, email: config.user, brand: config.brand || '', logoUrl: config.logoUrl || '' })
      } else {
        Alert.alert('Error', 'QR inválido. Genera uno nuevo desde el panel web.')
        setScanning(true)
      }
    } catch {
      Alert.alert('Error', 'No se pudo leer el código QR')
      setScanning(true)
    }
    setLoading(false)
  }

  if (!permission) {
    return <View style={styles.center}><ActivityIndicator size="large" /></View>
  }
  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <Text style={styles.text}>Permiso de cámara requerido</Text>
        <Button title="Conceder permiso" onPress={requestPermission} />
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={styles.camera}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={scanning ? handleBarCodeScanned : undefined}
      >
        <View style={styles.overlay}>
          <View style={styles.frame} />
          <Text style={styles.hint}>Escanea el código QR de tu panel web</Text>
        </View>
      </CameraView>
      {loading && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#fff" />
          <Text style={styles.loadingText}>Leyendo configuración...</Text>
        </View>
      )}
      <View style={styles.footer}>
        <Button title="Configurar manualmente" onPress={() => navigation.replace('Login', { server: '', email: '' })} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  camera: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  text: { fontSize: 16, marginBottom: 16, textAlign: 'center' },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  frame: { width: 250, height: 250, borderWidth: 2, borderColor: '#fff', borderRadius: 12, backgroundColor: 'transparent' },
  hint: { marginTop: 20, color: '#fff', fontSize: 14, textAlign: 'center', backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  loadingOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', alignItems: 'center' },
  loadingText: { color: '#fff', marginTop: 12, fontSize: 16 },
  footer: { padding: 16, backgroundColor: '#fff' },
})
