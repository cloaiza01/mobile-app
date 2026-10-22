import React, { useState, useEffect, useRef } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, Alert, Switch, ActivityIndicator, Image, TextInput, Modal, KeyboardAvoidingView, Platform, ScrollView, SafeAreaView, StatusBar, Linking } from 'react-native'
import { useAuth } from '../AuthContext'
import * as Notifications from 'expo-notifications'
import * as Device from 'expo-device'
import * as Application from 'expo-application'
import Constants from 'expo-constants'
import { registerPushToken, unregisterPushToken, changePassword, getWhatsAppConfig, setWhatsAppConfig, getServer } from '../api'

export default function SettingsScreen() {
  const { user, server, brand, logoUrl, logout } = useAuth()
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

  useEffect(() => {
    checkCurrentNotificationStatus()
    loadWaConfig()
    checkForUpdate()
  }, [])

  const checkForUpdate = async () => {
    try {
      const s = getServer()
      if (!s) return
      const r = await fetch(s.replace(/\/+$/, '') + '/api/apk/version')
      const data = await r.json()
      if (data.version) {
        setServerVersion(data.version)
        setServerNotes(data.notes || '')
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
    } catch {
      setNotificationsEnabled(false)
    }
  }

  const toggleNotifications = async (value) => {
    if (!Device.isDevice) {
      Alert.alert('Simulador', 'Las notificaciones push solo funcionan en dispositivos reales.')
      return
    }

    setLoading(true)
    try {
      if (value) {
        // Pedir permiso manualmente
        const { status: existingStatus } = await Notifications.getPermissionsAsync()
        let finalStatus = existingStatus

        if (existingStatus !== 'granted') {
          const { status } = await Notifications.requestPermissionsAsync()
          finalStatus = status
        }

        if (finalStatus !== 'granted') {
          Alert.alert(
            'Permiso denegado',
            'No se concedieron permisos de notificaciones. Por favor actívalos desde los ajustes del sistema de tu celular.'
          )
          setNotificationsEnabled(false)
          setLoading(false)
          return
        }

        // Obtener token y registrar en servidor especificando el projectId de EAS
        const tokenData = await Notifications.getExpoPushTokenAsync({
          projectId: '314b39c1-0a56-458b-9dfe-9d77c3488e05'
        })
        const expoPushToken = tokenData.data
        if (expoPushToken) {
          await registerPushToken(expoPushToken)
          setNotificationsEnabled(true)
          Alert.alert('Notificaciones activadas', 'Tu dispositivo recibirá notificaciones instantáneas.')
        } else {
          throw new Error('No se pudo generar el token push')
        }
      } else {
        // Desactivar notificaciones en el servidor especificando el projectId de EAS
        const tokenData = await Notifications.getExpoPushTokenAsync({
          projectId: '314b39c1-0a56-458b-9dfe-9d77c3488e05'
        })
        const expoPushToken = tokenData.data
        if (expoPushToken) {
          await unregisterPushToken(expoPushToken)
        }
        setNotificationsEnabled(false)
        Alert.alert('Notificaciones desactivadas', 'Ya no recibirás alertas de correos.')
      }
    } catch (e) {
      Alert.alert('Error', e.message || 'Error configurando notificaciones')
      setNotificationsEnabled(!value) // revert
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
        <Text style={styles.headerTitle}>Ajustes</Text>
      </View>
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
      <ScrollView style={{ flex: 1 }}>
      <View style={styles.section}>
        {logoUrl ? (
          <Image source={{ uri: logoUrl }} style={{ width: 100, height: 60, resizeMode: 'contain', marginBottom: 12 }} />
        ) : (
          <Text style={styles.sectionTitle}>{brand || 'Correo'}</Text>
        )}
        <Text style={styles.infoLabel}>Usuario</Text>
        <Text style={styles.infoValue}>{user || '-'}</Text>
        <Text style={styles.infoLabel}>Servidor</Text>
        <Text style={styles.infoValue}>{server || '-'}</Text>
      </View>

      <View style={[styles.section, styles.rowSection]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.settingsLabel}>Notificaciones Push</Text>
          <Text style={styles.settingsSubLabel}>
            {notificationsEnabled ? 'Activadas en este dispositivo' : 'Alertas al recibir correos'}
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
        <Text style={styles.sectionTitle}>📱 WhatsApp</Text>
        {waConfigLoading ? (
          <ActivityIndicator color="#1a73e8" style={{ margin: 10 }} />
        ) : (
          <>
            <Text style={styles.infoLabel}>Designado para ver mensajes nuevos</Text>
            <TextInput
              style={{ backgroundColor: '#f0f0f0', borderRadius: 8, borderWidth: 1, borderColor: '#ddd', color: '#333', fontSize: 14, padding: 10, marginTop: 4 }}
              value={waFirstContact}
              onChangeText={setWaFirstContact}
              placeholder={user || 'email@ejemplo.com'}
              placeholderTextColor="#999"
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <Text style={{ color: '#999', fontSize: 11, marginTop: 4, marginBottom: 8 }}>
              Solo este email verá las conversaciones sin asignar hasta que las transfiera.
              Vacío = todos ven todo.
            </Text>
            <TouchableOpacity
              style={{ backgroundColor: '#1a73e8', borderRadius: 8, padding: 10, alignItems: 'center', opacity: waSaving ? 0.6 : 1 }}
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
      <TouchableOpacity
        style={{ padding: 8, alignItems: 'center' }}
        activeOpacity={1}
        onPress={() => {
          const now = Date.now()
          if (now - lastTapRef.current < 300) {
            const s = getServer()
            if (s) Linking.openURL(s.replace(/\/+$/, '') + '/api/apk/download')
          }
          lastTapRef.current = now
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={styles.versionText}>v{Application.nativeApplicationVersion || '1.0.0'}</Text>
          {serverVersion && serverVersion !== (Application.nativeApplicationVersion || '1.0.0') && (
            <View style={styles.updateBadge}>
              <Text style={styles.updateBadgeText}>Nueva v{serverVersion}</Text>
            </View>
          )}
        </View>
        {serverVersion && serverVersion !== (Application.nativeApplicationVersion || '1.0.0') && serverNotes ? (
          <Text style={[styles.versionText, { marginTop: 2, fontSize: 10, maxWidth: 280 }]}>{serverNotes}</Text>
        ) : null}
      </TouchableOpacity>
      </ScrollView>
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#fff', paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0 },
  header: { paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#eee' },
  headerTitle: { fontSize: 20, fontWeight: '700', color: '#1e293b' },
  container: { flex: 1, backgroundColor: '#f8fafc', padding: 16 },
  section: { backgroundColor: '#fff', borderRadius: 12, padding: 16, marginBottom: 16 },
  rowSection: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 16, fontWeight: '600', color: '#333', marginBottom: 16 },
  infoLabel: { fontSize: 13, color: '#999', marginTop: 8 },
  infoValue: { fontSize: 15, color: '#333', marginTop: 2 },
  settingsLabel: { fontSize: 15, fontWeight: '600', color: '#333' },
  settingsSubLabel: { fontSize: 12, color: '#666', marginTop: 2 },
  pwBtn: { backgroundColor: '#fff', borderRadius: 12, padding: 14, alignItems: 'center', borderWidth: 1, borderColor: '#1a73e8', marginTop: 8 },
  pwText: { color: '#1a73e8', fontSize: 16, fontWeight: '600' },
  logoutBtn: { backgroundColor: '#fff', borderRadius: 12, padding: 14, alignItems: 'center', borderWidth: 1, borderColor: '#d32f2f', marginTop: 8 },
  logoutText: { color: '#d32f2f', fontSize: 16, fontWeight: '600' },
  versionText: { color: '#999', fontSize: 11, textAlign: 'center', marginTop: 16 },
  updateBadge: { backgroundColor: '#2563eb', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, marginLeft: 8 },
  updateBadgeText: { color: '#fff', fontSize: 11, fontWeight: '600' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
  modalBox: { backgroundColor: '#1e293b', borderRadius: 12, padding: 20, width: '90%', maxWidth: 360 },
  modalTitle: { color: '#e2e8f0', fontSize: 16, fontWeight: '700', marginBottom: 14 },
  inputLabel: { color: '#94a3b8', fontSize: 12, marginBottom: 4, marginTop: 8 },
  modalInput: { backgroundColor: '#0f172a', borderRadius: 6, borderWidth: 1, borderColor: '#334155', color: '#e2e8f0', fontSize: 14, padding: 10 },
  modalCancelBtn: { flex: 1, alignItems: 'center', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#334155' },
  modalSaveBtn: { flex: 1, alignItems: 'center', padding: 12, borderRadius: 8, backgroundColor: '#2563eb' },
})
