import React, { useState, useCallback, useRef } from 'react'
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl, Alert, ScrollView } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { getEmails, getSentEmails, getStarredEmails, getArchivedEmails, getTrashEmails, getSpamEmails, markRead, toggleStar, trashEmail, restoreEmail, deleteEmail, emptyTrash, getUser } from '../api'

const FOLDERS = [
  { key: 'inbox', label: 'Recibidos', icon: '📥' },
  { key: 'sent', label: 'Enviados', icon: '📤' },
  { key: 'starred', label: 'Destacados', icon: '⭐' },
  { key: 'archived', label: 'Archivados', icon: '📦' },
  { key: 'trash', label: 'Papelera', icon: '🗑️' },
  { key: 'spam', label: 'Spam', icon: '🚫' },
]

const LOADERS = {
  inbox: getEmails,
  sent: getSentEmails,
  starred: getStarredEmails,
  archived: getArchivedEmails,
  trash: getTrashEmails,
  spam: getSpamEmails,
}

export default function InboxScreen({ navigation }) {
  const [folder, setFolder] = useState('inbox')
  const [emails, setEmails] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const flatRef = useRef(null)

  const load = async (refresh = false) => {
    if (refresh) setRefreshing(true)
    else setLoading(true)
    try {
      const loader = LOADERS[folder]
      const data = await loader()
      setEmails(data.items || [])
    } catch (e) {
      Alert.alert('Error', e.message)
    }
    setLoading(false)
    setRefreshing(false)
  }

  useFocusEffect(useCallback(() => { load() }, [folder]))

  const switchFolder = (f) => {
    setFolder(f)
    if (flatRef.current) flatRef.current.scrollToOffset({ offset: 0, animated: false })
  }

  const handlePress = async (item) => {
    if (!item.read) { try { await markRead(item.id) } catch {} }
    navigation.navigate('EmailDetail', { id: item.id })
  }

  const handleStar = async (item) => {
    try {
      await toggleStar(item.id)
      load(true)
    } catch {}
  }

  const handleTrash = async (item) => {
    if (folder === 'trash') {
      Alert.alert('Eliminar', '¿Eliminar permanentemente?', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Eliminar', style: 'destructive', onPress: async () => { try { await deleteEmail(item.id); load(true) } catch {} } },
      ])
      return
    }
    try {
      await trashEmail(item.id)
      load(true)
    } catch {}
  }

  const handleRestore = async (item) => {
    try {
      await restoreEmail(item.id)
      load(true)
    } catch {}
  }

  const handleTrashOptions = (item) => {
    Alert.alert('Opciones de Papelera', '¿Qué deseas hacer con este correo?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Restaurar', onPress: () => handleRestore(item) },
      { text: 'Eliminar permanentemente', style: 'destructive', onPress: () => handleTrash(item) }
    ])
  }

  const formatDate = (ts) => {
    const d = new Date(ts)
    const now = new Date()
    const isToday = d.toDateString() === now.toDateString()
    if (isToday) return d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
    return d.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit' })
  }

  const renderItem = ({ item }) => {
    const isTrashFolder = folder === 'trash'
    return (
      <TouchableOpacity style={[styles.emailItem, !item.read && styles.unread]} onPress={() => handlePress(item)} onLongPress={() => isTrashFolder ? handleRestore(item) : handleTrash(item)}>
        <View style={styles.emailLeft}>
          <View style={[styles.avatar, !item.read && styles.avatarUnread]}>
            <Text style={styles.avatarText}>{(folder === 'sent' ? (item.to || ['?'])[0] : (item.from || '?'))[0].toUpperCase()}</Text>
          </View>
        </View>
        <View style={styles.emailContent}>
          <View style={styles.emailHeader}>
            <Text style={[styles.from, !item.read && styles.fromUnread]} numberOfLines={1}>{folder === 'sent' ? (Array.isArray(item.to) ? item.to.join(', ') : item.to || '') : (item.from || 'Desconocido')}</Text>
            <Text style={styles.date}>{formatDate(item.timestamp)}</Text>
          </View>
          <Text style={[styles.subject, !item.read && styles.subjectUnread]} numberOfLines={1}>{item.subject || '(sin asunto)'}</Text>
          <Text style={styles.preview} numberOfLines={1}>{item.text || item.html?.replace(/<[^>]*>/g, '') || ''}</Text>
        </View>
        {!isTrashFolder && (
          <TouchableOpacity style={styles.starBtn} onPress={() => handleStar(item)}>
            <Text style={[styles.star, item.starred && styles.starred]}>{item.starred ? '\u2605' : '\u2606'}</Text>
          </TouchableOpacity>
        )}
      </TouchableOpacity>
    )
  }

  return (
    <View style={styles.container}>
      <View style={styles.folderBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.folderContent}>
          {FOLDERS.map(f => (
            <TouchableOpacity key={f.key} style={[styles.folderTab, folder === f.key && styles.folderTabActive]} onPress={() => switchFolder(f.key)}>
              <Text style={[styles.folderIcon, folder === f.key && styles.folderIconActive]}>{f.icon}</Text>
              <Text style={[styles.folderLabel, folder === f.key && styles.folderLabelActive]}>{f.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
      {folder === 'trash' && (
        <View style={styles.trashActions}>
          <TouchableOpacity style={styles.emptyTrashBtn} onPress={() => {
            Alert.alert('Vaciar papelera', '¿Eliminar permanentemente todos los correos de la papelera?', [
              { text: 'Cancelar', style: 'cancel' },
              { text: 'Vaciar', style: 'destructive', onPress: async () => {
                try { await emptyTrash(getUser()); load(true) } catch (e) { Alert.alert('Error', e.message) }
              }}
            ])
          }}>
            <Text style={styles.emptyTrashText}>Vaciar papelera</Text>
          </TouchableOpacity>
        </View>
      )}
      <FlatList
        ref={flatRef}
        data={emails}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>{loading ? 'Cargando...' : 'No hay correos'}</Text>
          </View>
        }
        contentContainerStyle={emails.length === 0 ? styles.emptyContainer : undefined}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  folderBar: { borderBottomWidth: 1, borderBottomColor: '#e0e0e0', backgroundColor: '#fafafa' },
  folderContent: { paddingHorizontal: 4, paddingVertical: 6 },
  folderTab: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, marginHorizontal: 2, borderRadius: 16, backgroundColor: '#eee' },
  folderTabActive: { backgroundColor: '#1a73e8' },
  folderIcon: { fontSize: 13, marginRight: 4 },
  folderIconActive: { color: '#fff' },
  folderLabel: { fontSize: 12, color: '#555' },
  folderLabelActive: { color: '#fff', fontWeight: '600' },
  emailItem: { flexDirection: 'row', padding: 12, borderBottomWidth: 1, borderBottomColor: '#f0f0f0', alignItems: 'center' },
  unread: { backgroundColor: '#f0f7ff' },
  emailLeft: { marginRight: 10 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#1a73e8', justifyContent: 'center', alignItems: 'center' },
  avatarUnread: { backgroundColor: '#1557b0' },
  avatarText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  emailContent: { flex: 1 },
  emailHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 },
  from: { fontSize: 14, fontWeight: '400', color: '#333', flex: 1 },
  fromUnread: { fontWeight: '700', color: '#000' },
  date: { fontSize: 12, color: '#999' },
  subject: { fontSize: 14, fontWeight: '400', color: '#333', marginBottom: 2 },
  subjectUnread: { fontWeight: '600', color: '#000' },
  preview: { fontSize: 13, color: '#999' },
  starBtn: { padding: 8, marginLeft: 4 },
  star: { fontSize: 20, color: '#ccc' },
  starred: { color: '#fbbc04' },
  empty: { justifyContent: 'center', alignItems: 'center', padding: 40 },
  emptyContainer: { flex: 1 },
  emptyText: { color: '#999', fontSize: 16 },
  trashActions: { paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  emptyTrashBtn: { backgroundColor: '#e74c3c', paddingVertical: 8, paddingHorizontal: 16, borderRadius: 6, alignSelf: 'flex-start' },
  emptyTrashText: { color: '#fff', fontWeight: '600', fontSize: 14 },
})
