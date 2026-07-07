import React, { useState, useEffect } from 'react'
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native'
import { getEmailDetail, trashEmail, toggleStar } from '../api'
import { WebView } from 'react-native-webview'

export default function EmailDetailScreen({ route, navigation }) {
  const { id } = route.params
  const [email, setEmail] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    ;(async () => {
      try {
        const data = await getEmailDetail(id)
        setEmail(data)
      } catch {}
      setLoading(false)
    })()
  }, [id])

  const handleTrash = async () => {
    try {
      await trashEmail(id)
      navigation.goBack()
    } catch {}
  }

  const handleStar = async () => {
    try {
      const result = await toggleStar(id)
      setEmail(prev => ({ ...prev, starred: result.starred }))
    } catch {}
  }

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" /></View>
  }

  if (!email) {
    return <View style={styles.center}><Text>Correo no encontrado</Text></View>
  }

  const html = email.html || email.text?.replace(/\n/g, '<br>') || ''

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.subject}>{email.subject || '(sin asunto)'}</Text>
        <View style={styles.meta}>
          <Text style={styles.label}>De: </Text><Text style={styles.value}>{email.from}</Text>
        </View>
        <View style={styles.meta}>
          <Text style={styles.label}>Para: </Text><Text style={styles.value}>{Array.isArray(email.to) ? email.to.join(', ') : email.to}</Text>
        </View>
        <Text style={styles.date}>{new Date(email.timestamp).toLocaleString('es-MX')}</Text>
      </View>

      <ScrollView style={styles.body}>
        {html ? (
          <WebView
            source={{ html: `<meta name="viewport" content="width=device-width, initial-scale=1.0">${html}` }}
            style={styles.webview}
            scrollEnabled={false}
          />
        ) : (
          <Text style={styles.textBody}>{email.text || 'Sin contenido'}</Text>
        )}
      </ScrollView>

      <View style={styles.actions}>
        <TouchableOpacity style={styles.actionBtn} onPress={handleStar}>
          <Text style={styles.actionText}>{email.starred ? '\u2605' : '\u2606'} {email.starred ? 'Destacado' : 'Destacar'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.actionBtn, styles.actionDanger]} onPress={handleTrash}>
          <Text style={[styles.actionText, styles.actionDangerText]}>Eliminar</Text>
        </TouchableOpacity>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { padding: 16, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  subject: { fontSize: 20, fontWeight: '600', color: '#000', marginBottom: 12 },
  meta: { flexDirection: 'row', marginBottom: 4 },
  label: { fontSize: 13, color: '#999', fontWeight: '600' },
  value: { fontSize: 13, color: '#333', flex: 1 },
  date: { fontSize: 12, color: '#999', marginTop: 8 },
  body: { flex: 1 },
  webview: { height: 500, backgroundColor: 'transparent' },
  textBody: { padding: 16, fontSize: 14, color: '#333', lineHeight: 22 },
  actions: { flexDirection: 'row', padding: 12, borderTopWidth: 1, borderTopColor: '#f0f0f0', gap: 8 },
  actionBtn: { flex: 1, padding: 10, borderRadius: 8, backgroundColor: '#f0f0f0', alignItems: 'center' },
  actionDanger: { backgroundColor: '#fce4e4' },
  actionText: { fontSize: 14, color: '#333', fontWeight: '500' },
  actionDangerText: { color: '#d32f2f' },
})
