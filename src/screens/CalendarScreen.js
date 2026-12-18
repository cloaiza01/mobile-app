import React, { useState, useCallback } from 'react'
import { View, Text, StyleSheet, Alert, TouchableOpacity, Modal, TextInput, ScrollView, Platform, ActivityIndicator, SafeAreaView, StatusBar, Switch, Linking } from 'react-native'
import { Calendar } from 'react-native-calendars'
import { useFocusEffect } from '@react-navigation/native'
import { getCalendarEvents, createCalendarEvent, updateCalendarEvent, deleteCalendarEvent, respondToCalendarEvent, getSystemUsers, getUser } from '../api'

const CAL_COLORS = ['#1a73e8', '#d93025', '#f4511e', '#f4b400', '#7b1fa2', '#0b8043', '#188038', '#00796b', '#c5221f', '#5f6368']
const CAL_STATUS = { confirmed: 'Aceptado', tentative: 'Quizás', declined: 'Rechazado', invited: 'Invitado' }

function pad2(n) { return n < 10 ? '0' + n : '' + n }
function localDateStr(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) }
function localTimeStr(d) { return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) }

// Construye un ISO "naïve" (sin Z) para que el servidor guarde la hora local
// tal cual, sin desplazamiento por zona horaria.
function naiveIso(dateStr, timeStr) {
  return dateStr + 'T' + (timeStr || '00:00') + ':00'
}

export default function CalendarScreen() {
  const [events, setEvents] = useState([])
  const [users, setUsers] = useState([])
  const [selectedDate, setSelectedDate] = useState(localDateStr(new Date()))
  const [markedDates, setMarkedDates] = useState({})
  const [modalVisible, setModalVisible] = useState(false)
  const [editingEvent, setEditingEvent] = useState(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [date, setDate] = useState(localDateStr(new Date()))
  const [startTime, setStartTime] = useState('09:00')
  const [endTime, setEndTime] = useState('10:00')
  const [allDay, setAllDay] = useState(false)
  const [color, setColor] = useState(CAL_COLORS[0])
  const [location, setLocation] = useState('')
  const [lat, setLat] = useState('')
  const [lng, setLng] = useState('')
  const [invitees, setInvitees] = useState([])
  const [loading, setLoading] = useState(true)
  const [saveConfirmed, setSaveConfirmed] = useState(null)
  const [searchingLoc, setSearchingLoc] = useState(false)
  const [geoResults, setGeoResults] = useState([])
  const me = (getUser() || '').toLowerCase()

  const load = async () => {
    try {
      setLoading(true)
      const start = new Date(Date.now() - 30 * 86400000)
      const end = new Date(Date.now() + 60 * 86400000)
      const data = await getCalendarEvents(start.toISOString(), end.toISOString())
      const arr = Array.isArray(data) ? data : (data?.items || data?.events || [])
      setEvents(arr)
      const marked = {}
      for (const e of arr) {
        const day = String(e.start || '').slice(0, 10)
        if (day) marked[day] = { marked: true, dotColor: e.color || '#3b82f6' }
      }
      setMarkedDates(marked)
    } catch (e) {
      console.warn('[Calendar] Error loading events:', e)
    } finally {
      setLoading(false)
    }
  }

  const loadUsers = async () => {
    try {
      const r = await getSystemUsers()
      const arr = Array.isArray(r) ? r : (r?.users || [])
      setUsers(arr.map(u => (typeof u === 'string' ? u : (u.email || u))).filter(Boolean))
    } catch {}
  }

  useFocusEffect(useCallback(() => { load(); loadUsers() }, []))

  const resetForm = () => {
    setEditingEvent(null)
    setTitle('')
    setDescription('')
    setDate(selectedDate || localDateStr(new Date()))
    setStartTime('09:00')
    setEndTime('10:00')
    setAllDay(false)
    setColor(CAL_COLORS[0])
    setLocation('')
    setLat('')
    setLng('')
    setInvitees([])
    setSearchingLoc(false)
    setGeoResults([])
  }

  const searchLocation = async () => {
    const q = (location || '').trim()
    if (!q) {
      Alert.alert('Buscar ubicación', 'Escribe el nombre de un lugar o dirección arriba para buscar sus coordenadas.')
      return
    }
    setSearchingLoc(true)
    setGeoResults([])
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=5&addressdetails=1`
      const res = await fetch(url, {
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'KlixCorreo/2.0.1 (soporte@mipremiumx.com)'
        }
      })
      const data = await res.json()
      if (Array.isArray(data) && data.length > 0) {
        setGeoResults(data)
      } else {
        Alert.alert('Sin resultados de coordenadas', `No se encontraron coordenadas exactas para "${q}". De todos modos puedes guardar el evento y al pulsar "Ver en mapa" se buscará "${q}" en Google Maps.`)
      }
    } catch (e) {
      Alert.alert('Búsqueda', 'No se pudo conectar al servicio de coordenadas en este momento. Google Maps buscará la dirección directamente.')
    } finally {
      setSearchingLoc(false)
    }
  }

  const selectGeoResult = (item) => {
    setLocation(item.display_name || location)
    setLat(String(item.lat))
    setLng(String(item.lon))
    setGeoResults([])
    Alert.alert('Ubicación seleccionada', `Coordenadas configuradas:\nLat: ${item.lat}\nLng: ${item.lon}`)
  }

  const openMap = (latVal, lngVal, locText) => {
    let url = ''
    const hasLat = latVal != null && latVal !== '' && !isNaN(Number(latVal)) && Number(latVal) !== 0
    const hasLng = lngVal != null && lngVal !== '' && !isNaN(Number(lngVal)) && Number(lngVal) !== 0
    if (hasLat && hasLng) {
      url = `https://www.google.com/maps/search/?api=1&query=${latVal},${lngVal}`
    } else if (locText && String(locText).trim()) {
      url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(String(locText).trim())}`
    } else {
      Alert.alert('Ubicación', 'Este evento no tiene coordenadas ni dirección configurada.')
      return
    }
    Linking.openURL(url).catch(() => {
      Alert.alert('Error', 'No se pudo abrir Google Maps')
    })
  }

  const handleDayPress = (day) => {
    setSelectedDate(day.dateString)
  }

  const openNew = (d) => {
    resetForm()
    if (d) setDate(d)
    setModalVisible(true)
  }

  const openEdit = (ev) => {
    setEditingEvent(ev)
    setTitle(ev.title || '')
    setDescription(ev.description || '')
    const s = new Date(ev.start)
    const e = new Date(ev.end)
    setDate(localDateStr(s))
    setStartTime(localTimeStr(s))
    setEndTime(localTimeStr(e))
    setAllDay(!!ev.allDay)
    setColor(ev.color || CAL_COLORS[0])
    setLocation(ev.location || '')
    setLat(ev.lat != null ? String(ev.lat) : '')
    setLng(ev.lng != null ? String(ev.lng) : '')
    setInvitees((ev.invitees || []).map(i => i.email).filter(Boolean))
    setModalVisible(true)
  }

  const handleSave = async () => {
    if (!title) { Alert.alert('Error', 'Título requerido'); return }
    if (!date) { Alert.alert('Error', 'Fecha requerida'); return }
    try {
      let startDt, endDt
      if (allDay) {
        startDt = naiveIso(date, '00:00')
        endDt = naiveIso(date, '23:59')
      } else {
        startDt = naiveIso(date, startTime)
        endDt = naiveIso(date, endTime)
      }
      const body = { title, description, start: startDt, end: endDt, allDay, color, location, invitees }
      if (lat !== '') body.lat = parseFloat(lat)
      if (lng !== '') body.lng = parseFloat(lng)
      if (editingEvent) {
        await updateCalendarEvent(editingEvent.id, body)
      } else {
        await createCalendarEvent(body)
      }
      setModalVisible(false)
      load()
      setSaveConfirmed(true)
      setTimeout(() => setSaveConfirmed(null), 3000)
    } catch (e) {
      Alert.alert('Error', e.message)
      setSaveConfirmed(false)
      setTimeout(() => setSaveConfirmed(null), 3000)
    }
  }

  const handleDelete = async (id) => {
    try {
      await deleteCalendarEvent(id)
      load()
    } catch (e) {
      console.warn('[Calendar] Error deleting:', e)
    }
  }

  const handleRespond = async (id, status) => {
    try {
      await respondToCalendarEvent(id, status)
      load()
    } catch (e) {
      Alert.alert('Error', e.message)
    }
  }

  const dayEvents = events.filter(e => String(e.start || '').startsWith(selectedDate))

  const marked = {
    ...markedDates,
    [selectedDate]: { ...(markedDates[selectedDate] || {}), selected: true, selectedColor: '#1a73e8' },
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Calendario</Text>
      </View>
      <View style={styles.container}>
        <Calendar
          onDayPress={handleDayPress}
          markedDates={marked}
          theme={{
            todayTextColor: '#1a73e8',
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
              dayEvents.map(e => {
                const allDay = !!e.allDay
                const color = e.color || '#3b82f6'
                const myInv = (e.invitees || []).find(i => (i.email || '').toLowerCase() === me)
                const myStatus = myInv ? myInv.status : null
                const isOwner = (e.userEmail || '').toLowerCase() === me
                const hasLoc = !!(e.location && e.location.trim()) || (e.lat != null && e.lng != null)
                return (
                  <View key={e.id} style={styles.eventCard}>
                    <View style={[styles.eventDot, { backgroundColor: color }]} />
                    <View style={styles.eventInfo}>
                      <Text style={styles.eventTitle}>{e.title}</Text>
                      {e.description ? <Text style={styles.eventDesc}>{e.description}</Text> : null}
                      <Text style={styles.eventTime}>
                        {allDay ? 'Todo el día' : `${new Date(e.start).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })} - ${new Date(e.end).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}`}
                      </Text>
                      {hasLoc ? (
                        <TouchableOpacity style={styles.eventLocBtn} onPress={() => openMap(e.lat, e.lng, e.location || '')}>
                          <Text style={styles.eventLoc}>
                            📍 Ver en mapa: {e.location || (e.lat != null && e.lng != null ? `${Number(e.lat).toFixed(4)}, ${Number(e.lng).toFixed(4)}` : 'Ubicación no configurada')}
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                      {(e.invitees || []).length > 0 && (
                        <View style={styles.inviteeRow}>
                          {e.invitees.map((i, idx) => (
                            <Text key={idx} style={[styles.inviteeChip, { backgroundColor: i.status === 'confirmed' ? '#e8f5e9' : i.status === 'declined' ? '#ffebee' : i.status === 'tentative' ? '#fff8e1' : '#e3f2fd', color: i.status === 'confirmed' ? '#2e7d32' : i.status === 'declined' ? '#c62828' : i.status === 'tentative' ? '#f9a825' : '#1565c0' }]}>
                              {i.email} · {CAL_STATUS[i.status] || 'Invitado'}
                            </Text>
                          ))}
                        </View>
                      )}
                      {saveConfirmed && (
                        <View style={styles.saveConfirmedBox}>
                          <Text style={styles.saveConfirmedText}>✅ Evento guardado correctamente</Text>
                        </View>
                      )}

                      {myInv && (
                        <View style={styles.respondRow}>
                          <Text style={styles.respondLabel}>{CAL_STATUS[myStatus] || 'Invitado'}</Text>
                          <TouchableOpacity style={[styles.respBtn, myStatus === 'confirmed' && styles.respBtnActive]} onPress={() => handleRespond(e.id, 'confirmed')}>
                            <Text style={[styles.respBtnText, myStatus === 'confirmed' && styles.respBtnTextActive]}>✓</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={[styles.respBtn, myStatus === 'tentative' && styles.respBtnActive]} onPress={() => handleRespond(e.id, 'tentative')}>
                            <Text style={[styles.respBtnText, myStatus === 'tentative' && styles.respBtnTextActive]}>?</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={[styles.respBtn, myStatus === 'declined' && styles.respBtnActive]} onPress={() => handleRespond(e.id, 'declined')}>
                            <Text style={[styles.respBtnText, myStatus === 'declined' && styles.respBtnTextActive]}>✕</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                    <View style={styles.eventActions}>
                      {isOwner && (
                        <TouchableOpacity onPress={() => openEdit(e)} style={styles.actionBtn}>
                          <Text style={styles.actionText}>✏️</Text>
                        </TouchableOpacity>
                      )}
                      {isOwner && (
                        <TouchableOpacity onPress={() => handleDelete(e.id)} style={styles.actionBtn}>
                          <Text style={[styles.actionText, { color: '#d32f2f' }]}>🗑</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                )
              })
            ) : selectedDate ? (
              <Text style={styles.noEvents}>No hay eventos para este día. Presiona "+" para agregar.</Text>
            ) : null}
          </ScrollView>
        )}
      </View>

      <TouchableOpacity style={styles.fab} onPress={() => { setSelectedDate(selectedDate || localDateStr(new Date())); openNew(selectedDate) }}>
        <Text style={styles.fabText}>+</Text>
      </TouchableOpacity>

      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modal}>
            <Text style={styles.modalTitle}>{(editingEvent ? 'Editar' : 'Nuevo') + ' evento - ' + date}</Text>
            <TextInput style={styles.modalInput} value={title} onChangeText={setTitle} placeholder="Título" />
            <TextInput style={[styles.modalInput, styles.modalTextArea]} value={description} onChangeText={setDescription} placeholder="Descripción (opcional)" multiline />

            <View style={styles.fieldRow}>
              <Text style={styles.fieldLabel}>Fecha</Text>
              <TextInput style={styles.fieldInput} value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" />
            </View>

            <View style={styles.switchRow}>
              <Text style={styles.fieldLabel}>Todo el día</Text>
              <Switch value={allDay} onValueChange={setAllDay} trackColor={{ true: '#1a73e8' }} />
            </View>

            {!allDay && (
              <View style={styles.timeRow}>
                <Text style={styles.timeLabel}>Inicio:</Text>
                <TextInput style={styles.timeInput} value={startTime} onChangeText={setStartTime} placeholder="HH:MM" keyboardType="numbers-and-punctuation" maxLength={5} />
                <Text style={styles.timeLabel}>Fin:</Text>
                <TextInput style={styles.timeInput} value={endTime} onChangeText={setEndTime} placeholder="HH:MM" keyboardType="numbers-and-punctuation" maxLength={5} />
              </View>
            )}

            <View style={styles.fieldRow}>
              <Text style={styles.fieldLabel}>Color</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.colorScroll}>
                <View style={styles.colorRow}>
                  {CAL_COLORS.map(c => (
                    <TouchableOpacity key={c} onPress={() => setColor(c)} style={[styles.colorDot, { backgroundColor: c }, color === c && styles.colorDotSelected]} />
                  ))}
                </View>
              </ScrollView>
            </View>

            <View style={styles.fieldRow}>
              <Text style={styles.fieldLabel}>Ubicación (Nombre o Dirección)</Text>
              <TextInput
                style={styles.fieldInput}
                value={location}
                onChangeText={setLocation}
                placeholder="Ej: Mercado de pulgas Tepito, Bali, Reforma..."
              />
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <TouchableOpacity
                  style={[styles.geoBtn, searchingLoc && { opacity: 0.7 }]}
                  onPress={searchLocation}
                  disabled={searchingLoc}
                >
                  {searchingLoc ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.geoBtnText}>🔍 Buscar Coordenadas</Text>
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.geoBtn, { backgroundColor: '#34a853' }]}
                  onPress={() => openMap(lat, lng, location)}
                >
                  <Text style={styles.geoBtnText}>🗺️ Probar en Maps</Text>
                </TouchableOpacity>
              </View>
              {geoResults.length > 0 && (
                <View style={styles.geoResultsContainer}>
                  <Text style={styles.geoResultsTitle}>Selecciona una coincidencia:</Text>
                  {geoResults.map((item, idx) => (
                    <TouchableOpacity
                      key={idx}
                      style={styles.geoResultItem}
                      onPress={() => selectGeoResult(item)}
                    >
                      <Text style={styles.geoResultName} numberOfLines={2}>📍 {item.display_name}</Text>
                      <Text style={styles.geoResultCoords}>Lat: {Number(item.lat).toFixed(4)}, Lng: {Number(item.lon).toFixed(4)}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>

            <View style={styles.timeRow}>
              <Text style={styles.timeLabel}>Lat:</Text>
              <TextInput style={styles.timeInput} value={lat} onChangeText={setLat} placeholder="0.0" keyboardType="numbers-and-punctuation" />
              <Text style={styles.timeLabel}>Lng:</Text>
              <TextInput style={styles.timeInput} value={lng} onChangeText={setLng} placeholder="0.0" keyboardType="numbers-and-punctuation" />
            </View>

            <View style={styles.fieldRow}>
              <Text style={styles.fieldLabel}>Invitados</Text>
            </View>
            <View style={styles.inviteePicker}>
              {users.length === 0 ? (
                <Text style={styles.noEvents}>Sin usuarios disponibles</Text>
              ) : users.map(u => {
                const sel = invitees.includes(u)
                return (
                  <TouchableOpacity key={u} onPress={() => setInvitees(sel ? invitees.filter(x => x !== u) : [...invitees, u])} style={[styles.inviteeChipPick, sel && styles.inviteeChipPickSel]}>
                    <Text style={[styles.inviteeChipPickText, sel && { color: '#fff' }]}>{u} {sel ? '✓' : ''}</Text>
                  </TouchableOpacity>
                )
              })}
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalBtnCancel} onPress={() => setModalVisible(false)}>
                <Text style={styles.modalBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalBtnSave} onPress={handleSave}>
                <Text style={[styles.modalBtnText, { color: '#fff' }]}>{editingEvent ? 'Guardar' : 'Crear'}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>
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
  eventCard: { flexDirection: 'row', alignItems: 'flex-start', padding: 12, backgroundColor: '#f8f9fa', borderRadius: 8, marginBottom: 8 },
  eventDot: { width: 12, height: 12, borderRadius: 6, marginRight: 12, marginTop: 4 },
  eventInfo: { flex: 1 },
  eventTitle: { fontSize: 15, fontWeight: '600', color: '#333' },
  eventDesc: { fontSize: 13, color: '#666', marginTop: 2 },
  eventTime: { fontSize: 12, color: '#999', marginTop: 2 },
  eventLoc: { fontSize: 12, color: '#1a73e8', marginTop: 2 },
  eventLocBtn: { marginTop: 2 },
  inviteeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 6 },
  inviteeChip: { fontSize: 10, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 10, overflow: 'hidden' },
  respondRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  saveConfirmedBox: { backgroundColor: '#e8f5e9', borderRadius: 8, padding: 10, marginTop: 8, alignItems: 'center' },
  saveConfirmedText: { color: '#2e7d32', fontSize: 13, fontWeight: '700' },
  respondLabel: { fontSize: 11, color: '#555', fontWeight: '600', marginRight: 4 },
  respBtn: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: '#ddd', backgroundColor: '#f0f0f0', justifyContent: 'center', alignItems: 'center' },
  respBtnActive: { backgroundColor: '#1a73e8', borderColor: '#1a73e8' },
  respBtnText: { fontSize: 12, color: '#555', fontWeight: '700' },
  respBtnTextActive: { color: '#fff' },
  eventActions: { flexDirection: 'column', gap: 4, marginLeft: 8 },
  actionBtn: { padding: 4 },
  actionText: { fontSize: 16 },
  noEvents: { textAlign: 'center', color: '#999', marginTop: 20 },
  fab: { position: 'absolute', right: 20, bottom: 20, width: 56, height: 56, borderRadius: 28, backgroundColor: '#1a73e8', justifyContent: 'center', alignItems: 'center', elevation: 6, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4 },
  fabText: { color: '#fff', fontSize: 28, fontWeight: '300', marginTop: Platform.OS === 'ios' ? -2 : -4 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  modalScroll: { maxHeight: '90%' },
  modal: { backgroundColor: '#fff', borderRadius: 12, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: '600', marginBottom: 16 },
  modalInput: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, fontSize: 15, marginBottom: 12 },
  modalTextArea: { minHeight: 80 },
  fieldRow: { marginBottom: 12 },
  fieldLabel: { fontSize: 14, color: '#555', fontWeight: '500', marginBottom: 6 },
  fieldInput: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 10, fontSize: 15 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  timeRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12, gap: 6 },
  timeLabel: { fontSize: 14, color: '#555', fontWeight: '500' },
  timeInput: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 8, fontSize: 15, flex: 1, textAlign: 'center' },
  colorScroll: { marginBottom: 4 },
  colorRow: { flexDirection: 'row', gap: 8 },
  colorDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: 'transparent' },
  colorDotSelected: { borderColor: '#0f172a', borderWidth: 3 },
  inviteePicker: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 16 },
  inviteeChipPick: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: '#ddd', backgroundColor: '#f0f0f0' },
  inviteeChipPickSel: { backgroundColor: '#1a73e8', borderColor: '#1a73e8' },
  inviteeChipPickText: { fontSize: 12, color: '#333' },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 },
  modalBtnCancel: { padding: 10, borderRadius: 8, backgroundColor: '#f0f0f0', marginRight: 8 },
  modalBtnSave: { padding: 10, borderRadius: 8, backgroundColor: '#1a73e8' },
  modalBtnText: { fontSize: 15, fontWeight: '500' },
  geoBtn: { paddingVertical: 8, paddingHorizontal: 12, backgroundColor: '#1a73e8', borderRadius: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  geoBtnText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  geoResultsContainer: { marginTop: 10, backgroundColor: '#f1f5f9', borderRadius: 8, padding: 8, borderWidth: 1, borderColor: '#cbd5e1' },
  geoResultsTitle: { fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 6 },
  geoResultItem: { paddingVertical: 6, paddingHorizontal: 8, backgroundColor: '#fff', borderRadius: 6, marginBottom: 4, borderWidth: 1, borderColor: '#e2e8f0' },
  geoResultName: { fontSize: 12, color: '#1e293b', fontWeight: '500' },
  geoResultCoords: { fontSize: 10, color: '#64748b', marginTop: 2 },
})