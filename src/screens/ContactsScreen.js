import React, { useState, useCallback } from 'react'
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl, TextInput, Alert, Modal, ScrollView, SafeAreaView, StatusBar, Platform } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { getContacts, createContact, updateContact, deleteContact } from '../api'

export default function ContactsScreen({ navigation }) {
  const [contacts, setContacts] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [query, setQuery] = useState('')
  const [modalVisible, setModalVisible] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState({ name: '', email: '', phone: '', company: '', position: '', notes: '' })

  const load = async (refresh = false) => {
    if (refresh) setRefreshing(true)
    else setLoading(true)
    try {
      const data = await getContacts(query)
      setContacts(data)
    } catch {}
    setLoading(false)
    setRefreshing(false)
  }

  useFocusEffect(useCallback(() => { load() }, [query]))

  const openNew = () => {
    setEditing(null)
    setForm({ name: '', email: '', phone: '', company: '', position: '', notes: '' })
    setModalVisible(true)
  }

  const openEdit = (c) => {
    setEditing(c)
    setForm({ name: c.name, email: c.email, phone: c.phone, company: c.company, position: c.position, notes: c.notes })
    setModalVisible(true)
  }

  const handleSave = async () => {
    if (!form.name) { Alert.alert('Error', 'Nombre requerido'); return }
    try {
      if (editing) {
        await updateContact(editing.id, form)
      } else {
        await createContact(form)
      }
      setModalVisible(false)
      load(true)
    } catch (e) { Alert.alert('Error', e.message) }
  }

  const handleDelete = (id, name) => {
    Alert.alert('Eliminar', `¿Eliminar a ${name}?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: async () => { try { await deleteContact(id); load(true) } catch {} } },
    ])
  }

  const renderItem = ({ item }) => {
    return (
      <TouchableOpacity style={styles.contactItem} onPress={() => openEdit(item)} onLongPress={() => handleDelete(item.id, item.name)}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{(item.name || '?')[0].toUpperCase()}</Text>
        </View>
        <View style={styles.info}>
          <Text style={styles.name}>{item.name || 'Sin nombre'}</Text>
          {item.email ? <Text style={styles.detail}>{item.email}</Text> : null}
          {item.phone ? <Text style={styles.detail}>{item.phone}</Text> : null}
          {item.company ? <Text style={styles.company}>{item.company}</Text> : null}
        </View>
        <View style={styles.actionsRow}>
          {item.email ? (
            <TouchableOpacity style={styles.emailBtn} onPress={() => navigation.navigate('Compose', { to: item.email })}>
              <Text style={styles.emailBtnText}>✉</Text>
            </TouchableOpacity>
          ) : null}
          {item.phone ? (
            <TouchableOpacity style={[styles.waBtn]} onPress={() => navigation.navigate('WhatsApp', { phone: item.phone })}>
              <Text style={styles.waBtnText}>💬</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </TouchableOpacity>
    )
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Contactos</Text>
      </View>
      <View style={styles.container}>
        <TextInput
          style={styles.search}
          placeholder="Buscar contactos..."
          value={query}
          onChangeText={setQuery}
        />

      <FlatList
        data={contacts}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>{loading ? 'Cargando...' : 'Sin contactos. Presiona + para agregar.'}</Text>
          </View>
        }
      />

      <TouchableOpacity style={styles.fab} onPress={openNew}>
        <Text style={styles.fabText}>+</Text>
      </TouchableOpacity>

      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <ScrollView style={styles.modal}>
            <Text style={styles.modalTitle}>{editing ? 'Editar contacto' : 'Nuevo contacto'}</Text>
            <Text style={styles.label}>Nombre *</Text>
            <TextInput style={styles.input} value={form.name} onChangeText={t => setForm(f => ({...f, name: t}))} placeholder="Nombre completo" />
            <Text style={styles.label}>Email</Text>
            <TextInput style={styles.input} value={form.email} onChangeText={t => setForm(f => ({...f, email: t}))} placeholder="correo@ejemplo.com" autoCapitalize="none" />
            <Text style={styles.label}>Teléfono</Text>
            <TextInput style={styles.input} value={form.phone} onChangeText={t => setForm(f => ({...f, phone: t}))} placeholder="+52 555 123 4567" />
            <Text style={styles.label}>Empresa</Text>
            <TextInput style={styles.input} value={form.company} onChangeText={t => setForm(f => ({...f, company: t}))} placeholder="Empresa" />
            <Text style={styles.label}>Cargo</Text>
            <TextInput style={styles.input} value={form.position} onChangeText={t => setForm(f => ({...f, position: t}))} placeholder="Cargo" />
            <Text style={styles.label}>Notas</Text>
            <TextInput style={[styles.input, styles.textArea]} value={form.notes} onChangeText={t => setForm(f => ({...f, notes: t}))} placeholder="Notas..." multiline />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.btnCancel} onPress={() => setModalVisible(false)}>
                <Text style={styles.btnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btnSave} onPress={handleSave}>
                <Text style={[styles.btnText, { color: '#fff' }]}>Guardar</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#fff', paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0 },
  header: { paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#eee' },
  headerTitle: { fontSize: 20, fontWeight: '700', color: '#1e293b' },
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  search: { margin: 12, padding: 10, backgroundColor: '#fff', borderRadius: 8, borderWidth: 1, borderColor: '#ddd', fontSize: 15 },
  contactItem: { flexDirection: 'row', padding: 12, backgroundColor: '#fff', marginHorizontal: 12, marginVertical: 3, borderRadius: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 2 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#1a73e8', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  avatarText: { color: '#fff', fontSize: 18, fontWeight: '600' },
  info: { flex: 1 },
  name: { fontSize: 15, fontWeight: '600', color: '#333' },
  detail: { fontSize: 13, color: '#666', marginTop: 1 },
  company: { fontSize: 12, color: '#999', marginTop: 1, fontStyle: 'italic' },
  empty: { justifyContent: 'center', alignItems: 'center', padding: 40 },
  emptyText: { color: '#999', fontSize: 15 },
  fab: { position: 'absolute', right: 20, bottom: 20, width: 56, height: 56, borderRadius: 28, backgroundColor: '#1a73e8', justifyContent: 'center', alignItems: 'center', elevation: 6, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4 },
  fabText: { color: '#fff', fontSize: 28, fontWeight: '300' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  modal: { backgroundColor: '#fff', borderRadius: 12, padding: 20, maxHeight: '80%' },
  modalTitle: { fontSize: 18, fontWeight: '600', marginBottom: 16 },
  label: { fontSize: 13, fontWeight: '600', color: '#333', marginBottom: 4, marginTop: 10 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, fontSize: 15, backgroundColor: '#fafafa' },
  textArea: { minHeight: 60 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 16, gap: 8 },
  btnCancel: { padding: 10, borderRadius: 8, backgroundColor: '#f0f0f0', marginRight: 8 },
  btnSave: { padding: 10, borderRadius: 8, backgroundColor: '#1a73e8' },
  btnText: { fontSize: 15, fontWeight: '500' },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  emailBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#1a73e8', justifyContent: 'center', alignItems: 'center' },
  emailBtnText: { color: '#fff', fontSize: 18 },
  waBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#25d366', justifyContent: 'center', alignItems: 'center' },
  waBtnText: { color: '#fff', fontSize: 18 },
})
