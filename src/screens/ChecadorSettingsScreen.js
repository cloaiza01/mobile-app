import React from 'react'
import { View, Text, TouchableOpacity, StyleSheet, Alert } from 'react-native'
import { useAuth } from '../AuthContext'

export default function SettingsScreen() {
  const { user, server, logout } = useAuth()

  const handleLogout = () => {
    Alert.alert('Cerrar Sesión', '¿Seguro que quieres salir?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Salir', style: 'destructive', onPress: logout }
    ])
  }

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Cuenta</Text>
        <View style={styles.row}>
          <Text style={styles.label}>Usuario</Text>
          <Text style={styles.value}>{user || '---'}</Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.row}>
          <Text style={styles.label}>Servidor</Text>
          <Text style={styles.value}>{server || '---'}</Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>App</Text>
        <View style={styles.row}>
          <Text style={styles.label}>Versión</Text>
          <Text style={styles.value}>1.0.0</Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.row}>
          <Text style={styles.label}>Nombre</Text>
          <Text style={styles.value}>Klix-Check</Text>
        </View>
      </View>

      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
        <Text style={styles.logoutText}>🚪 Cerrar Sesión</Text>
      </TouchableOpacity>

      <Text style={styles.footer}>MIP SA de CV — Control de Asistencia</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a', padding: 20 },
  card: { backgroundColor: '#1e293b', borderRadius: 14, padding: 16, marginBottom: 16 },
  cardTitle: { fontSize: 13, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: '600', marginBottom: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10 },
  label: { fontSize: 14, color: '#94a3b8' },
  value: { fontSize: 14, color: '#e2e8f0', fontWeight: '600' },
  divider: { height: 1, backgroundColor: '#334155' },
  logoutBtn: { backgroundColor: '#991b1b', borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 12 },
  logoutText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  footer: { textAlign: 'center', color: '#475569', fontSize: 12, marginTop: 40 }
})
