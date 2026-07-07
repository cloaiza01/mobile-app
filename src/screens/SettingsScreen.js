import React, { useState, useEffect } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, Alert, Switch, ActivityIndicator } from 'react-native'
import { useAuth } from '../AuthContext'
import * as Notifications from 'expo-notifications'
import * as Device from 'expo-device'
import { registerPushToken, unregisterPushToken } from '../api'

export default function SettingsScreen() {
  const { user, server, brand, logout } = useAuth()
  const [notificationsEnabled, setNotificationsEnabled] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    checkCurrentNotificationStatus()
  }, [])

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

  const handleLogout = () => {
    Alert.alert('Cerrar sesión', '¿Estás seguro?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Cerrar sesión', style: 'destructive', onPress: logout },
    ])
  }

  return (
    <View style={styles.container}>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{brand || 'Correo'}</Text>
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

      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
        <Text style={styles.logoutText}>Cerrar sesión</Text>
      </TouchableOpacity>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5', padding: 16 },
  section: { backgroundColor: '#fff', borderRadius: 12, padding: 16, marginBottom: 16 },
  rowSection: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 16, fontWeight: '600', color: '#333', marginBottom: 16 },
  infoLabel: { fontSize: 13, color: '#999', marginTop: 8 },
  infoValue: { fontSize: 15, color: '#333', marginTop: 2 },
  settingsLabel: { fontSize: 15, fontWeight: '600', color: '#333' },
  settingsSubLabel: { fontSize: 12, color: '#666', marginTop: 2 },
  logoutBtn: { backgroundColor: '#fff', borderRadius: 12, padding: 14, alignItems: 'center', borderWidth: 1, borderColor: '#d32f2f', marginTop: 8 },
  logoutText: { color: '#d32f2f', fontSize: 16, fontWeight: '600' },
})
