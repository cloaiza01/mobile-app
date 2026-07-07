import React, { useState } from 'react'
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ActivityIndicator, ScrollView, KeyboardAvoidingView, Platform } from 'react-native'
import { sendEmail } from '../api'
import { getUser } from '../api'

export default function ComposeScreen({ navigation }) {
  const [to, setTo] = useState('')
  const [bcc, setBcc] = useState('')
  const [subject, setSubject] = useState('')
  const [html, setHtml] = useState('')
  const [sending, setSending] = useState(false)

  const handleSend = async () => {
    if (!to || !subject) {
      Alert.alert('Error', 'Destinatario y asunto requeridos')
      return
    }
    setSending(true)
    try {
      const user = getUser()
      const toList = to.split(',').map(e => e.trim())
      const bccList = bcc ? bcc.split(',').map(e => e.trim()) : undefined
      await sendEmail(user, toList, subject, html.replace(/\n/g, '<br>'), html, bccList)
      Alert.alert('Enviado', 'Correo enviado correctamente')
      navigation.goBack()
    } catch (e) {
      Alert.alert('Error', e.message || 'Error al enviar')
    }
    setSending(false)
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>Para</Text>
        <TextInput style={styles.input} value={to} onChangeText={setTo} placeholder="correo@ejemplo.com" autoCapitalize="none" keyboardType="email-address" />

        <Text style={styles.label}>CCO</Text>
        <TextInput style={styles.input} value={bcc} onChangeText={setBcc} placeholder="cco@ejemplo.com (opcional)" autoCapitalize="none" keyboardType="email-address" />

        <Text style={styles.label}>Asunto</Text>
        <TextInput style={styles.input} value={subject} onChangeText={setSubject} placeholder="Asunto" />

        <Text style={styles.label}>Mensaje</Text>
        <TextInput style={[styles.input, styles.textArea]} value={html} onChangeText={setHtml} placeholder="Escribe tu mensaje..." multiline textAlignVertical="top" />

        <TouchableOpacity style={[styles.sendBtn, sending && styles.sendBtnDisabled]} onPress={handleSend} disabled={sending}>
          {sending ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendText}>Enviar</Text>}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  scroll: { padding: 16 },
  label: { fontSize: 14, fontWeight: '600', color: '#333', marginBottom: 6, marginTop: 12 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, fontSize: 15, backgroundColor: '#fff' },
  textArea: { minHeight: 200 },
  sendBtn: { backgroundColor: '#1a73e8', borderRadius: 8, padding: 14, alignItems: 'center', marginTop: 24 },
  sendBtnDisabled: { opacity: 0.6 },
  sendText: { color: '#fff', fontSize: 16, fontWeight: '600' },
})
