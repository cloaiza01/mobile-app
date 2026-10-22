import React, { useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ActivityIndicator, ScrollView, KeyboardAvoidingView, Platform, Image } from 'react-native'
import { useAuth } from '../AuthContext'

export default function LoginScreen({ navigation, route }) {
  const { server: initialServer, email: initialEmail, brand: initialBrand, logoUrl: initialLogoUrl } = route?.params || {}
  const [server, setServer] = useState(initialServer || '')
  const [email, setEmail] = useState(initialEmail || '')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const { login, user } = useAuth()
  const brandName = initialBrand || 'Correo Empresarial'
  const logoUrl = initialLogoUrl || ''

  const handleLogin = async () => {
    if (!server || !email || !password) {
      Alert.alert('Error', 'Completa todos los campos')
      return
    }
    setLoading(true)
    try {
      await login(server.replace(/\/+$/, ''), email, password)
    } catch (e) {
      Alert.alert('Error', e.message || 'Error de conexión')
    }
    setLoading(false)
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          {logoUrl ? (
            <Image source={{ uri: logoUrl }} style={{ width: 120, height: 120, resizeMode: 'contain', marginBottom: 16 }} />
          ) : (
            <Text style={styles.title}>{brandName}</Text>
          )}
          <Text style={styles.subtitle}>Correo Corporativo</Text>
        </View>

        <View style={styles.form}>
          <Text style={styles.label}>Servidor</Text>
          <TextInput style={styles.input} value={server} onChangeText={setServer} placeholder="https://servidor:puerto" autoCapitalize="none" />

          <Text style={styles.label}>Correo electrónico</Text>
          <TextInput style={styles.input} value={email} onChangeText={setEmail} placeholder="usuario@mipremiumx.com" autoCapitalize="none" keyboardType="email-address" />

          <Text style={styles.label}>Contraseña</Text>
          <TextInput style={styles.input} value={password} onChangeText={setPassword} placeholder="Contraseña" secureTextEntry />

          <TouchableOpacity style={[styles.button, loading && styles.buttonDisabled]} onPress={handleLogin} disabled={loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Iniciar sesión</Text>}
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.qrButton} onPress={() => navigation.navigate('Scan')}>
          <Text style={styles.qrButtonText}>📷 Escanear código QR de configuración</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  scroll: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  header: { alignItems: 'center', marginBottom: 40 },
  title: { fontSize: 28, fontWeight: 'bold', color: '#1a73e8' },
  subtitle: { fontSize: 16, color: '#666', marginTop: 4 },
  form: { backgroundColor: '#fff', borderRadius: 12, padding: 20, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 8, elevation: 4 },
  label: { fontSize: 14, fontWeight: '600', color: '#333', marginBottom: 6, marginTop: 12 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, fontSize: 16, backgroundColor: '#fafafa' },
  button: { backgroundColor: '#1a73e8', borderRadius: 8, padding: 14, alignItems: 'center', marginTop: 24 },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  qrButton: { backgroundColor: '#e8f0fe', borderWidth: 1, borderColor: '#1a73e8', borderRadius: 8, padding: 14, alignItems: 'center', marginTop: 20 },
  qrButtonText: { color: '#1a73e8', fontSize: 15, fontWeight: '600' },
  footerText: { textAlign: 'center', color: '#999', fontSize: 13, marginTop: 24 },
})
