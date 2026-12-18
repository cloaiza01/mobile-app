import React, { useState, useCallback, useRef, useEffect } from 'react'
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl, Alert, ScrollView, AppState, Modal, TextInput, Animated } from 'react-native'
import { Swipeable } from 'react-native-gesture-handler'
import { useFocusEffect } from '@react-navigation/native'
import { getEmails, getSentEmails, getStarredEmails, getArchivedEmails, getTrashEmails, getSpamEmails, getDraftsBy, markRead, toggleStar, trashEmail, restoreEmail, deleteEmail, emptyTrash, getUser, batchEmailAction } from '../api'
import { useAuth } from '../AuthContext'
import ComposeScreen from './ComposeScreen'
import DateTimePicker from '@react-native-community/datetimepicker'

const FOLDERS = [
  { key: 'inbox', label: 'Recibidos', icon: '📥' },
  { key: 'sent', label: 'Enviados', icon: '📤' },
  { key: 'drafts', label: 'Borradores', icon: '📝' },
  { key: 'starred', label: 'Destacados', icon: '⭐' },
  { key: 'archived', label: 'Archivados', icon: '📦' },
  { key: 'trash', label: 'Papelera', icon: '🗑️' },
  { key: 'spam', label: 'Spam', icon: '🚫' },
]

const LOADERS = {
  inbox: getEmails,
  sent: getSentEmails,
  drafts: getDraftsBy,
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
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [selectionMode, setSelectionMode] = useState(false)
  const flatRef = useRef(null)
  const { logoUrl } = useAuth()
  const loadRef = useRef(null)
  const [filterModalVisible, setFilterModalVisible] = useState(false)
  const [filters, setFilters] = useState({ read: '', dateFrom: '', dateTo: '', search: '' })
  const [tempFilters, setTempFilters] = useState({ read: '', dateFrom: '', dateTo: '', search: '' })
  const [showDateFromPicker, setShowDateFromPicker] = useState(false)
  const [showDateToPicker, setShowDateToPicker] = useState(false)

  const load = async (refresh = false) => {
    if (refresh) setRefreshing(true)
    else setLoading(true)
    try {
      const loader = LOADERS[folder]
      const f = {}
      if (filters.read) f.read = filters.read
      if (filters.dateFrom) f.dateFrom = filters.dateFrom
      if (filters.dateTo) f.dateTo = filters.dateTo
      if (filters.search) f.search = filters.search
      const data = await loader(1, f)
      setEmails(data.items || [])
    } catch (e) {
      Alert.alert('Error', e.message)
    }
    setLoading(false)
    setRefreshing(false)
  }
  loadRef.current = load

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && loadRef.current) loadRef.current(true)
    })
    return () => sub.remove()
  }, [])

  useFocusEffect(useCallback(() => { load() }, [folder]))

  const switchFolder = (f) => {
    setFolder(f)
    setSelectionMode(false)
    setSelectedIds(new Set())
    if (flatRef.current) flatRef.current.scrollToOffset({ offset: 0, animated: false })
  }

  const toggleSelection = (id) => {
    const next = new Set(selectedIds)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    if (next.size === 0) {
      setSelectionMode(false)
      setSelectedIds(new Set())
    } else {
      setSelectedIds(next)
    }
  }

  // Una fila = UNA conversación (como el webmail): las acciones sobre la fila
  // deben aplicarse a TODOS los mensajes del hilo, no sólo al representante.
  const threadIdsOf = (item) => {
    const ids = item && item.threadIds
    if (Array.isArray(ids) && ids.length) return ids
    return item ? [item.id] : []
  }

  const handlePress = async (item) => {
    if (selectionMode) {
      toggleSelection(item.id)
      return
    }
    // Si es un borrador, abrir en modo edición
    if (folder === 'drafts') {
      navigation.navigate('Compose', { draftId: item.id })
      return
    }
    const ids = threadIdsOf(item)
    // Al abrir la conversación se marca todo el hilo como leído (como Gmail)
    if (ids.length > 1) { try { await batchEmailAction(ids, 'read') } catch {} }
    else if (!item.read) { try { await markRead(item.id) } catch {} }
    const idx = emails.findIndex(e => e.id === item.id)
    navigation.navigate('EmailDetail', {
      id: item.id,
      threadId: item.threadId || '',
      emails: emails.map(e => e.id),
      index: idx,
      view: folder,
    })
  }

  const handleLongPress = (item) => {
    if (!selectionMode) {
      setSelectionMode(true)
      setSelectedIds(new Set([item.id]))
    }
  }

  const handleStar = async (item) => {
    if (selectionMode) return
    const ids = threadIdsOf(item)
    try {
      // Conversación: se destaca / se quita en todo el hilo (una fila = un hilo)
      if (ids.length > 1) await batchEmailAction(ids, item.starred ? 'unstar' : 'star')
      else await toggleStar(item.id)
      load(true)
    } catch {}
  }

  const handleBatchAction = async (action) => {
    if (selectedIds.size === 0) return
    // Cada selección es una conversación: se expande a sus mensajes.
    const ids = [...new Set(Array.from(selectedIds).flatMap(id => {
      const row = emails.find(e => e.id === id)
      return row ? threadIdsOf(row) : [id]
    }))]
    try {
      await batchEmailAction(ids, action)
      setSelectionMode(false)
      setSelectedIds(new Set())
      load(true)
    } catch (e) {
      Alert.alert('Error', e.message)
    }
  }

  const confirmBatchDelete = () => {
    if (folder === 'trash') {
      Alert.alert('Eliminar', `¿Eliminar permanentemente ${selectedIds.size} correo(s)?`, [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Eliminar', style: 'destructive', onPress: () => handleBatchAction('delete') },
      ])
    } else {
      Alert.alert('Mover a papelera', `¿Enviar ${selectedIds.size} correo(s) a la papelera?`, [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Mover', style: 'destructive', onPress: () => handleBatchAction('trash') },
      ])
    }
  }

  const formatDate = (ts) => {
    const d = new Date(ts)
    const now = new Date()
    const isToday = d.toDateString() === now.toDateString()
    if (isToday) return d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
    return d.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit' })
  }

  const handleSwipeAction = async (action, item) => {
    const ids = threadIdsOf(item)
    try {
      if (action === 'trash') {
        if (ids.length > 1) await batchEmailAction(ids, 'trash')
        else await trashEmail(item.id)
      } else if (action === 'archive') {
        await batchEmailAction(ids, 'archive')
      }
      load(true)
    } catch (e) {
      Alert.alert('Error', e.message)
    }
  }

  const renderRightActions = (progress, dragX, item) => {
    const translateX = dragX.interpolate({ inputRange: [-150, 0], outputRange: [0, 150], extrapolate: 'clamp' })
    return (
      <TouchableOpacity style={styles.swipeActionTrash} onPress={() => handleSwipeAction('trash', item)} activeOpacity={0.7}>
        <Animated.View style={{ transform: [{ translateX }] }}>
          <Text style={styles.swipeActionText}>{'\u{1F5D1}'} Papelera</Text>
        </Animated.View>
      </TouchableOpacity>
    )
  }

  const renderLeftActions = (progress, dragX, item) => {
    const translateX = dragX.interpolate({ inputRange: [0, 150], outputRange: [-150, 0], extrapolate: 'clamp' })
    return (
      <TouchableOpacity style={styles.swipeActionArchive} onPress={() => handleSwipeAction('archive', item)} activeOpacity={0.7}>
        <Animated.View style={{ transform: [{ translateX }] }}>
          <Text style={styles.swipeActionText}>{'\u{1F4E6}'} Archivar</Text>
        </Animated.View>
      </TouchableOpacity>
    )
  }

  const renderItem = ({ item }) => {
    const isTrashFolder = folder === 'trash'
    const isDraft = folder === 'drafts'
    const checked = selectedIds.has(item.id)
    const fromLabel = isDraft
      ? (item.to && (Array.isArray(item.to) ? item.to.join(', ') : item.to) ? `Para: ${Array.isArray(item.to) ? item.to.join(', ') : item.to}` : 'Borrador sin destinatario')
      : folder === 'sent'
        ? (Array.isArray(item.to) ? item.to.join(', ') : item.to || '')
        : (item.from || 'Desconocido')
    const avatarChar = isDraft
      ? '📝'
      : (folder === 'sent' ? (item.to || ['?'])[0] : (item.from || '?'))[0].toUpperCase()

    const emailRow = (
      <TouchableOpacity
        style={[styles.emailItem, !item.read && styles.unread, checked && styles.selectedItem]}
        onPress={() => handlePress(item)}
        onLongPress={() => handleLongPress(item)}
      >
        {selectionMode && (
          <View style={styles.checkbox}>
            <Text style={[styles.checkboxIcon, checked && styles.checkboxChecked]}>{checked ? '\u2611' : '\u2610'}</Text>
          </View>
        )}
        <View style={[styles.emailLeft, selectionMode && { marginLeft: 4 }]}>
          <View style={[styles.avatar, isDraft ? { backgroundColor: '#fee2e2' } : (!item.read && styles.avatarUnread)]}>
            <Text style={[styles.avatarText, isDraft && { fontSize: 14 }]}>{avatarChar}</Text>
          </View>
        </View>
        <View style={styles.emailContent}>
          <View style={styles.emailHeader}>
            <Text style={[styles.from, isDraft ? { color: '#dc2626', fontWeight: '700' } : (!item.read && styles.fromUnread)]} numberOfLines={1}>{fromLabel}</Text>
            <Text style={styles.date}>{formatDate(item.timestamp)}</Text>
          </View>
          <View style={styles.subjectRow}>
            <Text style={[styles.subject, !item.read && styles.subjectUnread]} numberOfLines={1}>
              {isDraft ? <Text style={{ color: '#dc2626', fontWeight: '700' }}>[Borrador] </Text> : null}
              {item.subject || '(sin asunto)'}
            </Text>
            {(item.threadCount || 0) > 1 && (
              <Text style={[styles.threadCount, !item.read && styles.threadCountUnread]}>{item.threadCount}</Text>
            )}
          </View>
          <Text style={styles.preview} numberOfLines={1}>{item.preview || item.text || (item.html ? item.html.replace(/<[^>]*>/g, '') : '') || ''}</Text>
        </View>
        {!selectionMode && !isTrashFolder && !isDraft && (
          <TouchableOpacity style={styles.starBtn} onPress={() => handleStar(item)}>
            <Text style={[styles.star, item.starred && styles.starred]}>{item.starred ? '\u2605' : '\u2606'}</Text>
          </TouchableOpacity>
        )}
      </TouchableOpacity>
    )
    if (selectionMode || folder === 'sent' || folder === 'spam') return emailRow
    return (
      <Swipeable
        renderRightActions={(progress, dragX) => renderRightActions(progress, dragX, item)}
        renderLeftActions={(progress, dragX) => renderLeftActions(progress, dragX, item)}
        overshootRight={false}
        overshootLeft={false}
        friction={2}
      >
        {emailRow}
      </Swipeable>
    )
  }

  return (
    <View style={styles.container}>
      {selectionMode ? (
        <View style={styles.selectionBar}>
          <TouchableOpacity onPress={() => { setSelectionMode(false); setSelectedIds(new Set()) }}>
            <Text style={styles.selectionCancel}>Cancelar</Text>
          </TouchableOpacity>
          <Text style={styles.selectionCount}>{selectedIds.size} conversación{selectedIds.size > 1 ? 'es' : ''}</Text>
          <TouchableOpacity onPress={confirmBatchDelete}>
            <Text style={styles.selectionDelete}>{folder === 'trash' ? 'Eliminar' : 'Papelera'}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.folderBar}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.folderContent}>
            {FOLDERS.map(f => (
              <TouchableOpacity key={f.key} style={[styles.folderTab, folder === f.key && styles.folderTabActive]} onPress={() => switchFolder(f.key)}>
                <Text style={[styles.folderIcon, folder === f.key && styles.folderIconActive]}>{f.icon}</Text>
                <Text style={[styles.folderLabel, folder === f.key && styles.folderLabelActive]}>{f.label}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity style={[styles.folderTab, filterModalVisible && styles.folderTabActive]} onPress={() => { setTempFilters({...filters}); setFilterModalVisible(true) }}>
              <Text style={styles.folderIcon}>🔍</Text>
              <Text style={styles.folderLabel}>Filtros</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      )}
      {folder === 'trash' && !selectionMode && (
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
        extraData={selectedIds}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} />}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>{loading ? 'Cargando...' : 'No hay correos'}</Text>
          </View>
        }
        contentContainerStyle={emails.length === 0 ? styles.emptyContainer : undefined}
      />
      <Modal visible={filterModalVisible} transparent animationType="slide" onRequestClose={() => setFilterModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.filterModal}>
            <Text style={styles.filterTitle}>Filtros</Text>
            <Text style={styles.filterLabel}>Estado</Text>
            <View style={styles.filterRow}>
              {['', 'unread', 'read'].map(v => (
                <TouchableOpacity key={v} style={[styles.filterChip, tempFilters.read === v && styles.filterChipActive]} onPress={() => setTempFilters(f => ({...f, read: v}))}>
                  <Text style={[styles.filterChipText, tempFilters.read === v && styles.filterChipTextActive]}>{v === '' ? 'Todos' : v === 'unread' ? 'No leídos' : 'Leídos'}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.filterLabel}>Fecha desde</Text>
            <TouchableOpacity style={styles.dateBtn} onPress={() => setShowDateFromPicker(true)}>
              <Text style={{color: '#e2e8f0'}}>{tempFilters.dateFrom || 'Seleccionar'}</Text>
            </TouchableOpacity>
            {showDateFromPicker && (
              <DateTimePicker value={tempFilters.dateFrom ? new Date(tempFilters.dateFrom) : new Date()} mode="date" display="default" onChange={(e, d) => { setShowDateFromPicker(false); if (d) setTempFilters(f => ({...f, dateFrom: d.toISOString().slice(0,10)})) }} />
            )}
            <Text style={styles.filterLabel}>Fecha hasta</Text>
            <TouchableOpacity style={styles.dateBtn} onPress={() => setShowDateToPicker(true)}>
              <Text style={{color: '#e2e8f0'}}>{tempFilters.dateTo || 'Seleccionar'}</Text>
            </TouchableOpacity>
            {showDateToPicker && (
              <DateTimePicker value={tempFilters.dateTo ? new Date(tempFilters.dateTo) : new Date()} mode="date" display="default" onChange={(e, d) => { setShowDateToPicker(false); if (d) setTempFilters(f => ({...f, dateTo: d.toISOString().slice(0,10)})) }} />
            )}
            <Text style={styles.filterLabel}>Buscar</Text>
            <TextInput style={styles.filterInput} value={tempFilters.search} onChangeText={t => setTempFilters(f => ({...f, search: t}))} placeholder="Texto en asunto o remitente..." placeholderTextColor="#64748b" />
            <View style={styles.filterActions}>
              <TouchableOpacity style={styles.filterCancelBtn} onPress={() => setFilterModalVisible(false)}>
                <Text style={{color: '#94a3b8', fontSize: 14}}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.filterApplyBtn} onPress={() => {
                setFilters({...tempFilters})
                setFilterModalVisible(false)
                load(true)
              }}>
                <Text style={{color: '#fff', fontSize: 14, fontWeight: '600'}}>Aplicar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Botón flotante para escribir nuevo correo */}
      <TouchableOpacity
        style={styles.composeFab}
        onPress={() => navigation.navigate('Compose')}
        activeOpacity={0.8}
      >
        <Text style={styles.composeFabIcon}>✚</Text>
        <Text style={styles.composeFabLabel}>Nuevo</Text>
      </TouchableOpacity>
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
  subject: { fontSize: 14, fontWeight: '400', color: '#333', marginBottom: 2, flex: 1 },
  subjectUnread: { fontWeight: '600', color: '#000' },
  subjectRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  threadCount: {
    fontSize: 11, fontWeight: '700', color: '#1a73e8', backgroundColor: '#e8f0fe',
    borderRadius: 9, paddingHorizontal: 6, paddingVertical: 1, marginLeft: 6, overflow: 'hidden'
  },
  threadCountUnread: { backgroundColor: '#1a73e8', color: '#fff' },
  preview: { fontSize: 13, color: '#999' },
  selectedItem: { backgroundColor: '#e8f0fe' },
  checkbox: { paddingRight: 8, justifyContent: 'center' },
  checkboxIcon: { fontSize: 22, color: '#999' },
  checkboxChecked: { color: '#1a73e8' },
  selectionBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#1a73e8' },
  selectionCancel: { color: '#fff', fontSize: 14, fontWeight: '600' },
  selectionCount: { color: '#fff', fontSize: 14, fontWeight: '600' },
  selectionDelete: { color: '#ff6b6b', fontSize: 14, fontWeight: '700' },
  starBtn: { padding: 8, marginLeft: 4 },
  star: { fontSize: 20, color: '#ccc' },
  starred: { color: '#fbbc04' },
  empty: { justifyContent: 'center', alignItems: 'center', padding: 40 },
  emptyContainer: { flex: 1 },
  emptyText: { color: '#999', fontSize: 16 },
  trashActions: { paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  emptyTrashBtn: { backgroundColor: '#e74c3c', paddingVertical: 8, paddingHorizontal: 16, borderRadius: 6, alignSelf: 'flex-start' },
  emptyTrashText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
  filterModal: { backgroundColor: '#1e293b', borderRadius: 12, padding: 20, width: '90%', maxWidth: 360 },
  filterTitle: { color: '#e2e8f0', fontSize: 16, fontWeight: '700', marginBottom: 14 },
  filterLabel: { color: '#94a3b8', fontSize: 12, marginBottom: 4, marginTop: 8 },
  filterRow: { flexDirection: 'row', gap: 6 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: '#0f172a' },
  filterChipActive: { backgroundColor: '#2563eb' },
  filterChipText: { color: '#94a3b8', fontSize: 13 },
  filterChipTextActive: { color: '#fff', fontWeight: '600' },
  dateBtn: { backgroundColor: '#0f172a', borderRadius: 6, borderWidth: 1, borderColor: '#334155', padding: 10, marginBottom: 4 },
  filterInput: { backgroundColor: '#0f172a', borderRadius: 6, borderWidth: 1, borderColor: '#334155', color: '#e2e8f0', fontSize: 14, padding: 10, marginBottom: 4 },
  filterActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  filterCancelBtn: { flex: 1, alignItems: 'center', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#334155' },
  filterApplyBtn: { flex: 1, alignItems: 'center', padding: 12, borderRadius: 8, backgroundColor: '#2563eb' },
  swipeActionTrash: { backgroundColor: '#dc2626', justifyContent: 'center', alignItems: 'flex-end', paddingHorizontal: 20, flex: 1 },
  swipeActionArchive: { backgroundColor: '#2563eb', justifyContent: 'center', alignItems: 'flex-start', paddingHorizontal: 20, flex: 1 },
  swipeActionText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  composeFab: {
    position: 'absolute',
    bottom: 24,
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#1a73e8',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    flexDirection: 'column',
    paddingTop: 2,
  },
  composeFabIcon: { fontSize: 24, color: '#fff', fontWeight: '800' },
  composeFabLabel: { color: '#fff', fontSize: 10, marginTop: 2 },
})
