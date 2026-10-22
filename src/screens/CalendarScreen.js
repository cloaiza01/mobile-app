import React, { useState, useCallback } from 'react'
import { View, Text, StyleSheet, Alert, TouchableOpacity, Modal, TextInput, ScrollView, Platform, ActivityIndicator, SafeAreaView, StatusBar } from 'react-native'
import { Calendar } from 'react-native-calendars'
import { useFocusEffect } from '@react-navigation/native'
import { getCalendarEvents, createCalendarEvent, updateCalendarEvent, deleteCalendarEvent } from '../api'

export default function CalendarScreen() {
  const [events, setEvents] = useState([])
  const [selectedDate, setSelectedDate] = useState('')
  const [markedDates, setMarkedDates] = useState({})
  const [modalVisible, setModalVisible] = useState(false)
  const [editingEvent, setEditingEvent] = useState(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [startTime, setStartTime] = useState('12:00')
  const [endTime, setEndTime] = useState('13:00')
  const [loading, setLoading] = useState(true)

  const load = async () => {
    try {
      setLoading(true)
      const start = new Date(Date.now() - 30 * 86400000).toISOString()
      const end = new Date(Date.now() + 60 * 86400000).toISOString()
      const data = await getCalendarEvents(start, end)
      setEvents(data)
      const marked = {}
      for (const e of data) {
        const day = e.start.slice(0, 10)
        marked[day] = { marked: true, dotColor: e.color || '#3b82f6' }
      }
      setMarkedDates(marked)
    } catch (e) {
      console.warn('[Calendar] Error loading events:', e)
    } finally {
      setLoading(false)
    }
  }

  useFocusEffect(useCallback(() => { load() }, []))

  const handleDayPress = (day) => {
    setSelectedDate(day.dateString)
    setEditingEvent(null)
    setTitle('')
    setDescription('')
    setStartTime('12:00')
    setEndTime('13:00')
    setModalVisible(true)
  }

  const handleSave = async () => {
    if (!title) { Alert.alert('Error', 'Título requerido'); return }
    try {
      const localStart = new Date(selectedDate + 'T' + startTime + ':00')
      const localEnd = new Date(selectedDate + 'T' + endTime + ':00')
      if (editingEvent) {
        await updateCalendarEvent(editingEvent.id, {
          title,
          description,
          start: localStart.toISOString(),
          end: localEnd.toISOString(),
        })
      } else {
        await createCalendarEvent({
          title,
          description,
          start: localStart.toISOString(),
          end: localEnd.toISOString(),
        })
      }
      setModalVisible(false)
      load()
    } catch (e) {
      Alert.alert('Error', e.message)
    }
  }

  const handleEdit = (event) => {
    setEditingEvent(event)
    setSelectedDate(event.start.slice(0, 10))
    setTitle(event.title || '')
    setDescription(event.description || '')
    const start = new Date(event.start)
    const end = new Date(event.end)
    setStartTime(start.toTimeString().slice(0, 5))
    setEndTime(end.toTimeString().slice(0, 5))
    setModalVisible(true)
  }

  const handleDelete = async (id) => {
    try {
      await deleteCalendarEvent(id)
      load()
    } catch (e) {
      console.warn('[Calendar] Error deleting event:', e)
    }
  }

  const dayEvents = events.filter(e => e.start?.startsWith(selectedDate))

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Calendario</Text>
      </View>
      <View style={styles.container}>
        <Calendar
        onDayPress={handleDayPress}
        markedDates={{
          ...markedDates,
          [selectedDate]: { ...markedDates[selectedDate], selected: true, selectedColor: '#1a73e8' },
        }}
        theme={{
          todayColor: '#e8f0fe',
          selectedDayBackgroundColor: '#1a73e8',
          arrowColor: '#1a73e8',
        }}
      />

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="small" color="#1a73e8" />
          <Text style={styles.loadingText}>Cargando eventos...</Text>
        </View>
      ) : (
        <ScrollView style={styles.eventList}>
          {dayEvents.length > 0 ? (
            dayEvents.map(e => (
              <TouchableOpacity key={e.id} onPress={() => handleEdit(e)} style={styles.eventCard}>
                <View style={[styles.eventDot, { backgroundColor: e.color || '#3b82f6' }]} />
                <View style={styles.eventInfo}>
                  <Text style={styles.eventTitle}>{e.title}</Text>
                  {e.description ? <Text style={styles.eventDesc}>{e.description}</Text> : null}
                  <Text style={styles.eventTime}>
                    {new Date(e.start).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}
                    {' - '}
                    {new Date(e.end).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => handleDelete(e.id)} style={styles.deleteBtn}>
                  <Text style={styles.deleteText}>X</Text>
                </TouchableOpacity>
              </TouchableOpacity>
            ))
          ) : selectedDate ? (
            <Text style={styles.noEvents}>No hay eventos para este día. Presiona "+" para agregar.</Text>
          ) : null}
        </ScrollView>
      )}

      <TouchableOpacity style={styles.fab} onPress={() => { setSelectedDate(new Date().toISOString().slice(0,10)); setModalVisible(true) }}>
        <Text style={styles.fabText}>+</Text>
      </TouchableOpacity>

      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>{(editingEvent ? 'Editar' : 'Nuevo') + ' evento - ' + selectedDate}</Text>
            <TextInput style={styles.modalInput} value={title} onChangeText={setTitle} placeholder="Título" />
            <View style={styles.timeRow}>
              <Text style={styles.timeLabel}>Inicio:</Text>
              <TextInput style={styles.timeInput} value={startTime} onChangeText={setStartTime} placeholder="HH:MM" keyboardType="numbers-and-punctuation" maxLength={5} />
              <Text style={styles.timeLabel}>Fin:</Text>
              <TextInput style={styles.timeInput} value={endTime} onChangeText={setEndTime} placeholder="HH:MM" keyboardType="numbers-and-punctuation" maxLength={5} />
            </View>
            <TextInput style={[styles.modalInput, styles.modalTextArea]} value={description} onChangeText={setDescription} placeholder="Descripción (opcional)" multiline />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalBtnCancel} onPress={() => setModalVisible(false)}>
                <Text style={styles.modalBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalBtnSave} onPress={handleSave}>
                <Text style={[styles.modalBtnText, { color: '#fff' }]}>Guardar</Text>
              </TouchableOpacity>
            </View>
          </View>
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
  container: { flex: 1, backgroundColor: '#fff' },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { color: '#666', marginTop: 8, fontSize: 13 },
  eventList: { flex: 1, padding: 12 },
  eventCard: { flexDirection: 'row', alignItems: 'center', padding: 12, backgroundColor: '#f8f9fa', borderRadius: 8, marginBottom: 8 },
  eventDot: { width: 10, height: 10, borderRadius: 5, marginRight: 12 },
  eventInfo: { flex: 1 },
  eventTitle: { fontSize: 15, fontWeight: '600', color: '#333' },
  eventDesc: { fontSize: 13, color: '#666', marginTop: 2 },
  eventTime: { fontSize: 12, color: '#999', marginTop: 2 },
  deleteBtn: { padding: 8 },
  deleteText: { color: '#d32f2f', fontWeight: 'bold', fontSize: 16 },
  noEvents: { textAlign: 'center', color: '#999', marginTop: 20 },
  fab: { position: 'absolute', right: 20, bottom: 20, width: 56, height: 56, borderRadius: 28, backgroundColor: '#1a73e8', justifyContent: 'center', alignItems: 'center', elevation: 6, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4 },
  fabText: { color: '#fff', fontSize: 28, fontWeight: '300', marginTop: Platform.OS === 'ios' ? -2 : -4 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  modal: { backgroundColor: '#fff', borderRadius: 12, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: '600', marginBottom: 16 },
  modalInput: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, fontSize: 15, marginBottom: 12 },
  modalTextArea: { minHeight: 80 },
  timeRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12, gap: 6 },
  timeLabel: { fontSize: 14, color: '#555', fontWeight: '500' },
  timeInput: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 8, fontSize: 15, flex: 1, textAlign: 'center' },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 },
  modalBtnCancel: { padding: 10, borderRadius: 8, backgroundColor: '#f0f0f0', marginRight: 8 },
  modalBtnSave: { padding: 10, borderRadius: 8, backgroundColor: '#1a73e8' },
  modalBtnText: { fontSize: 15, fontWeight: '500' },
})
