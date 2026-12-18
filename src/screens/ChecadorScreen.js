import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  View, Text, TouchableOpacity, StyleSheet, Alert, ActivityIndicator,
  Modal, TextInput, ScrollView, Animated, Dimensions, Platform,
  SafeAreaView, StatusBar
} from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Location from 'expo-location'
import {
  ensureAuth, clearSession, loginWithPassword,
  getStatus, doCheckin, getWeeklyReport, getCatalogs, getEmployeeEvents
} from '../checador-api'

const { width } = Dimensions.get('window')
// Mismo tamaño de botón que en Klix-Check: grande para golpearlo con el
// pulgar, pero sin desplazar el reloj ni la barra de estado.
const BTN_SIZE = Math.min(width * 0.36, 150)
const TOP_INSET = Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0

const STORAGE_KEY_LAST_STATUS = 'klix_last_status'
const STORAGE_KEY_LAST_WEEKLY = 'klix_last_weekly'

// ── Horas extra: LFT art. 66-68 (jornada 8h, 9h extra/semana con 25%,
//    excedente con 50%) ─────────────────────────────────────────────
const DAY_BASE_MIN = 8 * 60      // jornada ordinaria diaria
const WEEK_OT_MIN = 9 * 60       // tope de horas extra semanales con recargo 25%

function computeOvertime(weekly) {
  const days = (weekly && weekly.days) || []
  const rows = []
  let totalMin = 0
  for (const d of days) {
    const mins = d.totalMinutes || 0
    const ot = Math.max(0, mins - DAY_BASE_MIN)
    if (ot > 0) {
      totalMin += ot
      rows.push({ date: d.date, dayName: d.dayName, otMin: ot, workedMin: mins })
    }
  }
  const firstTier = Math.min(totalMin, WEEK_OT_MIN)
  const secondTier = Math.max(0, totalMin - WEEK_OT_MIN)
  return { rows, totalMin, firstTier, secondTier, hasOvertime: totalMin > 0 }
}

function fmtHM(min) {
  const m = Math.round(min || 0)
  return `${Math.floor(m / 60)}h ${m % 60}m`
}

function fmtTime(isoStr, withSeconds = false) {
  if (!isoStr) return '---'
  const d = new Date(isoStr)
  if (isNaN(d.getTime())) return '---'
  return d.toLocaleTimeString('es-MX', {
    hour: '2-digit', minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {}),
    hour12: true
  })
}

const TYPE_LABEL = {
  entry: { label: 'Entrada', icon: '🟢' },
  exit: { label: 'Salida', icon: '🔴' },
  event_out: { label: 'Salida a evento', icon: '🚗' },
  event_in: { label: 'Regreso de evento', icon: '🟩' }
}

export default function ChecadorScreen() {
  const [status, setStatus] = useState(null)
  const [weekly, setWeekly] = useState(null)
  const [events, setEvents] = useState([])
  const [locations, setLocations] = useState([])
  const [loading, setLoading] = useState(true)
  const [authRequired, setAuthRequired] = useState(false)
  const [authError, setAuthError] = useState('')
  const [passVisible, setPassVisible] = useState(false)
  const [passValue, setPassValue] = useState('')
  const [passBusy, setPassBusy] = useState(false)
  const [pressing, setPressing] = useState(false)
  const [clock, setClock] = useState(new Date())
  const [showEventModal, setShowEventModal] = useState(false)
  const [eventName, setEventName] = useState('')
  const [panelTab, setPanelTab] = useState('weekly') // 'weekly' | 'history'
  const [gpsDenied, setGpsDenied] = useState(false)
  const [actionError, setActionError] = useState('')

  const scaleAnim = useRef(new Animated.Value(1)).current
  const pulseAnim = useRef(new Animated.Value(1)).current
  const loadingRef = useRef(false)

  // ── Reloj vivo (hora con minutos y segundos AM/PM) ──────────────
  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  // ── Estado cacheado para pintar al instante ─────────────────────
  useEffect(() => {
    ;(async () => {
      try {
        const s = await AsyncStorage.getItem(STORAGE_KEY_LAST_STATUS)
        if (s) setStatus(JSON.parse(s))
        const w = await AsyncStorage.getItem(STORAGE_KEY_LAST_WEEKLY)
        if (w) setWeekly(JSON.parse(w))
      } catch {}
    })()
  }, [])

  // ── Pulso mientras estás dentro / en evento ─────────────────────
  useEffect(() => {
    if (status && (status.isInside || status.inEvent)) {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.07, duration: 1500, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 1500, useNativeDriver: true })
        ])
      )
      pulse.start()
      return () => pulse.stop()
    }
    pulseAnim.setValue(1)
  }, [status && status.isInside, status && status.inEvent])

  const withAuth = useCallback(async (fn) => {
    try {
      return await fn()
    } catch (e) {
      if (e && e.message === 'Sesión expirada') {
        await clearSession()
        await ensureAuth()
        return await fn()
      }
      throw e
    }
  }, [])

  const loadAll = useCallback(async () => {
    if (loadingRef.current) return
    loadingRef.current = true
    setLoading(true)
    setAuthError('')
    try {
      await ensureAuth()
      setAuthRequired(false)

      const st = await withAuth(getStatus)
      if (st) {
        setStatus(st)
        try { await AsyncStorage.setItem(STORAGE_KEY_LAST_STATUS, JSON.stringify(st)) } catch {}
      }

      // Catálogo de destinos (solo la primera vez, barato)
      getCatalogs()
        .then(c => { if (c && c.precheckLocations) setLocations(c.precheckLocations) })
        .catch(() => {})

      const wk = await withAuth(getWeeklyReport).catch(() => null)
      if (wk) {
        setWeekly(wk)
        try { await AsyncStorage.setItem(STORAGE_KEY_LAST_WEEKLY, JSON.stringify(wk)) } catch {}
      }

      const now = new Date()
      const pad = n => String(n).padStart(2, '0')
      const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
      const from = new Date(now.getTime() - 6 * 86400000)
      const fromStr = `${from.getFullYear()}-${pad(from.getMonth() + 1)}-${pad(from.getDate())}`
      const ev = await withAuth(() => getEmployeeEvents(fromStr, today)).catch(() => [])
      if (Array.isArray(ev)) setEvents(ev)
    } catch (e) {
      const msg = (e && e.message) || ''
      if (msg === 'NO_SESSION') {
        setAuthRequired(true)
        setAuthError('Inicia sesión en la pestaña Ajustes para usar el checador.')
      } else if (msg === 'NO_PASSWORD') {
        setPassVisible(true)
      } else if (msg === 'Error de autenticación' || /autenticaci/i.test(msg)) {
        setPassVisible(true)
      } else {
        setAuthError(msg || 'No se pudo conectar con el checador.')
      }
    } finally {
      loadingRef.current = false
      setLoading(false)
    }
  }, [withAuth])

  useFocusEffect(useCallback(() => { loadAll() }, [loadAll]))

  async function handlePasswordSubmit() {
    if (!passValue) return
    setPassBusy(true)
    try {
      await loginWithPassword(passValue)
      setPassVisible(false)
      setPassValue('')
      await loadAll()
    } catch (e) {
      Alert.alert('No se pudo iniciar sesión', (e && e.message) || 'Credenciales inválidas')
    } finally {
      setPassBusy(false)
    }
  }

  async function getCoords() {
    try {
      const { status: perm } = await Location.getForegroundPermissionsAsync()
      if (perm !== 'granted') { setGpsDenied(true); return null }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low })
      return { latitude: loc.coords.latitude, longitude: loc.coords.longitude }
    } catch {
      setGpsDenied(true)
      return null
    }
  }

  async function handleCheckin(actionType, evName = '') {
    if (pressing) return
    setPressing(true)
    setActionError('')
    Animated.sequence([
      Animated.timing(scaleAnim, { toValue: 0.92, duration: 90, useNativeDriver: true }),
      Animated.timing(scaleAnim, { toValue: 1, duration: 90, useNativeDriver: true })
    ]).start()

    try {
      const coords = await getCoords()
      const data = await withAuth(() => doCheckin({
        actionType,
        eventName: evName || undefined,
        latitude: coords ? coords.latitude : undefined,
        longitude: coords ? coords.longitude : undefined
      }))
      const title =
        data.type === 'entry' ? '✅ Entrada registrada' :
        data.type === 'event_out' ? '🚗 Salida a ' + (evName || 'evento') :
        data.type === 'event_in' ? '🟩 Regreso de evento' :
        '🔴 Salida registrada'
      Alert.alert(title, `Hora: ${fmtTime(data.timestamp, true)}`)
      // Solo recargar estado (rápido) en lugar de todo loadAll (lento)
      try {
        await ensureAuth()
        const st = await withAuth(getStatus)
        if (st) {
          setStatus(st)
          try { await AsyncStorage.setItem(STORAGE_KEY_LAST_STATUS, JSON.stringify(st)) } catch {}
        }
        // Refrescar eventos/historial para mostrar la checada en tiempo real
        const now = new Date()
        const pad = n => String(n).padStart(2, '0')
        const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
        const from = new Date(now.getTime() - 6 * 86400000)
        const fromStr = `${from.getFullYear()}-${pad(from.getMonth() + 1)}-${pad(from.getDate())}`
        const ev = await withAuth(() => getEmployeeEvents(fromStr, today)).catch(() => [])
        if (Array.isArray(ev)) setEvents(ev)
      } catch {}
    } catch (e) {
      const msg = (e && e.message) || 'Error al registrar'
      if (msg === 'Sesión expirada' || /autenticaci/i.test(msg)) setPassVisible(true)
      else { setActionError(msg); Alert.alert('Error', msg) }
    } finally {
      setPressing(false)
    }
  }

  function onPressMain() {
    // Prioridad: si estás en evento, regresar. Si estás dentro, salir.
    // Si estás fuera, entrar. Esto asegura alternancia: entrada→salida→entrada→salida.
    if (inEvent) {
      handleCheckin('event_in')
      return
    }
    if (isInside) {
      handleCheckin('exit')
      return
    }
    handleCheckin('entry')
  }

  const isInside = !!(status && status.isInside)
  const inEvent = !!(status && status.inEvent)
  const action = (status && status.nextAction) || (inEvent ? 'event_in' : isInside ? 'exit' : 'entry')

  const mainLabel = inEvent ? 'REGRESO' : isInside ? 'SALIR' : 'ENTRAR'
  const mainEmoji = inEvent ? '🚗' : isInside ? '🟢' : '🔴'
  const mainColor = inEvent ? '#d97706' : isInside ? '#16a34a' : '#dc2626'

  const timeStr = clock.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })
  const dateStr = clock.toLocaleDateString('es-MX', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })

  const ot = computeOvertime(weekly)
  const histGroups = groupByDate(events)

  if (loading && !status && !authRequired && !passVisible) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="dark-content" backgroundColor="#fff" />
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Checador</Text>
          <Text style={styles.headerClock}>{timeStr}</Text>
        </View>
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#1a73e8" />
          <Text style={styles.loadingText}>Cargando estado...</Text>
        </View>
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" />

      {/* ── Mismo encabezado que el resto de las pestañas ───────── */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Checador</Text>
        <Text style={styles.headerClock}>{timeStr}</Text>
      </View>

      <View style={styles.container}>
        {/* ── Reloj y fecha en curso ─────────────────────────────── */}
        <View style={styles.clockCard}>
          <Text style={styles.clock}>{timeStr}</Text>
          <Text style={styles.date}>{dateStr}</Text>
        </View>

        {authRequired && (
          <View style={styles.authBox}>
            <Text style={styles.authText}>{authError}</Text>
            <TouchableOpacity style={styles.authBtn} onPress={loadAll}>
              <Text style={styles.authBtnText}>Reintentar</Text>
            </TouchableOpacity>
          </View>
        )}

        {actionError ? <Text style={styles.actionError}>{actionError}</Text> : null}

        <ScrollView
          contentContainerStyle={{ paddingBottom: 24, paddingHorizontal: 12 }}
          showsVerticalScrollIndicator={false}
        >
          {/* ── Botón principal: entra / sale / regresa ──────────── */}
          <View style={styles.centerBlock}>
            <Animated.View style={{ transform: [{ scale: Animated.multiply(scaleAnim, pulseAnim) }] }}>
              <TouchableOpacity
                style={[styles.mainBtn, { backgroundColor: mainColor }, pressing && styles.btnPressing]}
                onPress={onPressMain}
                disabled={pressing || authRequired}
                activeOpacity={0.75}
              >
                <Text style={styles.btnEmoji}>{mainEmoji}</Text>
                <Text style={styles.btnLabel}>{mainLabel}</Text>
              </TouchableOpacity>
            </Animated.View>

            <Text style={styles.btnHint}>
              {action === 'entry' ? 'Registra tu entrada' : action === 'exit' ? 'Registra tu salida' : 'Regresa de tu evento'}
            </Text>

            {isInside && !inEvent && (
              <TouchableOpacity
                style={styles.eventBtn}
                onPress={() => { setEventName(''); setShowEventModal(true) }}
                disabled={pressing}
              >
                <Text style={styles.eventBtnText}>🚗 Salida a Evento / Sitio</Text>
              </TouchableOpacity>
            )}

            {inEvent && (
              <View style={styles.eventBanner}>
                <Text style={styles.eventBannerTitle}>📍 En evento / fuera del sitio</Text>
                <Text style={styles.eventBannerSubtitle}>{status.currentEventName || 'Trabajo externo'}</Text>
              </View>
            )}
          </View>

          {/* ── Tarjeta de estado ─────────────────────────────────── */}
          <View style={styles.card}>
            <Row label="Estado">
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={[styles.dot, { backgroundColor: inEvent ? '#f59e0b' : isInside ? '#22c55e' : '#9ca3af' }]} />
                <Text style={[styles.rowValue, { color: inEvent ? '#d97706' : isInside ? '#16a34a' : '#64748b' }]}>
                  {inEvent ? 'En evento externo' : isInside ? 'Dentro' : 'Fuera'}
                </Text>
              </View>
            </Row>
            <Divider />
            <Row label="Entrada" value={status && status.lastEntry ? fmtTime(status.lastEntry) : '---'} />
            <Divider />
            <Row label="Salida" value={status && status.lastExit ? fmtTime(status.lastExit) : '---'} />
            <Divider />
            <Row label="Hoy" value={(status && status.totalHours) || '0h 0m'} valueStyle={styles.highlight} />
            {status && status.name ? (<><Divider /><Row label="Empleado" value={status.name} /></>) : null}
          </View>

          {/* ── Horas extra (LFT 66-68 / disposición México 2027) ── */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>⏰ Horas extra · LFT art. 66-68</Text>
            {!weekly ? (
              <Text style={styles.empty}>Sin datos de la semana</Text>
            ) : (
              <View>
                <Row label="Semana" value={`${weekly.monday || ''} → ${weekly.saturday || ''}`} />
                <Divider />
                <Row label="Trabajado" value={weekly.totalWeekHours || '0h'} />
                <Divider />
                <Row label="Extra >8h/día" value={fmtHM(ot.totalMin)} valueStyle={ot.hasOvertime ? styles.warn : styles.rowValue} />
                <Divider />
                <Row label="Primeras 9h (+25%)" value={fmtHM(ot.firstTier)} />
                <Divider />
                <Row label="Excedente (+50%)" value={fmtHM(ot.secondTier)} />
                {ot.rows.length > 0 && (
                  <View style={{ marginTop: 8 }}>
                    {ot.rows.map(r => (
                      <Text key={r.date} style={styles.otRow}>
                        • {r.dayName} {r.date}: {fmtHM(r.workedMin)} → extra {fmtHM(r.otMin)}
                      </Text>
                    ))}
                  </View>
                )}
                <Text style={styles.note}>
                  Recargo 25% sobre el día normal por las primeras 9 horas extra semanales y 50% sobre el día doble por las excedentes.
                </Text>
              </View>
            )}
          </View>

          {/* ── Panel de histórico ────────────────────────────────── */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>📋 Histórico</Text>
            <View style={styles.tabSelector}>
              <TouchableOpacity
                style={[styles.tabBtn, panelTab === 'weekly' && styles.tabActive]}
                onPress={() => setPanelTab('weekly')}
              >
                <Text style={[styles.tabText, panelTab === 'weekly' && styles.tabTextActive]}>Semanal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.tabBtn, panelTab === 'history' && styles.tabActive]}
                onPress={() => setPanelTab('history')}
              >
                <Text style={[styles.tabText, panelTab === 'history' && styles.tabTextActive]}>Entradas / Salidas</Text>
              </TouchableOpacity>
            </View>

            {panelTab === 'weekly' ? (
              weekly ? (
                <View>
                  <View style={styles.summaryRow}>
                    <View style={styles.summaryBox}>
                      <Text style={styles.summaryValue}>{weekly.totalWeekHours || '0h'}</Text>
                      <Text style={styles.summaryLabel}>Total semana</Text>
                    </View>
                    <View style={styles.summarySep} />
                    <View style={styles.summaryBox}>
                      <Text style={[styles.summaryValue, { color: '#d97706' }]}>{weekly.totalEventHours || '0h'}</Text>
                      <Text style={styles.summaryLabel}>En eventos</Text>
                    </View>
                  </View>
                  {(weekly.days || []).map(day => (
                    <View key={day.date} style={styles.dayCard}>
                      <View style={styles.dayHeader}>
                        <Text style={styles.dayName}>{day.dayName}</Text>
                        <Text style={styles.dayDate}>{day.date}</Text>
                        <View style={{ flex: 1 }} />
                        <Text style={styles.dayTotal}>{day.totalHours || '0h'}</Text>
                      </View>
                      <Row small label="Primera entrada" value={day.firstEntry ? fmtTime(day.firstEntry) : '---'} />
                      <Row small label="Última salida" value={day.lastExit ? fmtTime(day.lastExit) : '---'} />
                      {day.eventsCount > 0 && (
                        <Row small label={`Eventos (${day.eventsCount})`} value={fmtHM(day.eventMinutes || 0)} valueStyle={styles.warn} />
                      )}
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.empty}>Sin reporte semanal</Text>
              )
            ) : (
              histGroups.length === 0 ? (
                <Text style={styles.empty}>Sin registros en los últimos 7 días</Text>
              ) : (
                histGroups.map(g => (
                  <View key={g.date} style={styles.dayCard}>
                    <View style={styles.dayHeader}>
                      <Text style={styles.dayName}>{g.date}</Text>
                      <View style={{ flex: 1 }} />
                      <Text style={styles.dayTotal}>{g.items.length} ponches</Text>
                    </View>
                    {g.items.map((it, idx) => (
                      <View key={it.id || idx} style={styles.evRow}>
                        <Text style={styles.evIcon}>{(TYPE_LABEL[it.type] || {}).icon || '•'}</Text>
                        <Text style={styles.evLabel}>{(TYPE_LABEL[it.type] || {}).label || it.type}</Text>
                        <Text style={styles.evTime}>{it.formattedTime || fmtTime(it.timestamp)}</Text>
                      </View>
                    ))}
                  </View>
                ))
              )
            )}
          </View>

          {gpsDenied && (
            <Text style={styles.note}>
              Sin permiso de ubicación: el registro se guardará sin coordenadas GPS.
            </Text>
          )}
        </ScrollView>
      </View>

      {/* ── Modal: salida a evento / sitio ──────────────────────── */}
      <Modal visible={showEventModal} transparent animationType="fade" onRequestClose={() => setShowEventModal(false)}>
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>🚗 Salida a Evento / Sitio</Text>
            <Text style={styles.modalSubtitle}>Selecciona del catálogo o escribe el destino:</Text>

            {locations.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips} contentContainerStyle={{ paddingRight: 8 }}>
                {locations.map(loc => (
                  <TouchableOpacity
                    key={loc.id || loc.name}
                    style={[styles.chip, eventName === loc.name && styles.chipActive]}
                    onPress={() => setEventName(loc.name)}
                  >
                    <Text style={[styles.chipText, eventName === loc.name && styles.chipTextActive]}>{loc.name}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}

            <TextInput
              style={styles.modalInput}
              placeholder="Escribe o selecciona destino..."
              placeholderTextColor="#94a3b8"
              value={eventName}
              onChangeText={setEventName}
              autoCapitalize="words"
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalBtnCancel} onPress={() => setShowEventModal(false)}>
                <Text style={styles.modalBtnCancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalBtnConfirm}
                onPress={() => {
                  setShowEventModal(false)
                  handleCheckin('event_out', eventName || 'Comisión')
                }}
              >
                <Text style={styles.modalBtnConfirmText}>Registrar salida</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Modal: contraseña del checador (solo la primera vez) ── */}
      <Modal visible={passVisible} transparent animationType="fade" onRequestClose={() => setPassVisible(false)}>
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>🔐 Acceso al checador</Text>
            <Text style={styles.modalSubtitle}>
              Se pide una sola vez: queda guardada y a partir de esa la app
              se autentica sola al iniciar.
            </Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Contraseña del checador"
              placeholderTextColor="#94a3b8"
              value={passValue}
              onChangeText={setPassValue}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalBtnCancel} onPress={() => { setPassVisible(false); setPassValue('') }}>
                <Text style={styles.modalBtnCancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.modalBtnConfirm} onPress={handlePasswordSubmit} disabled={passBusy || !passValue}>
                <Text style={styles.modalBtnConfirmText}>{passBusy ? 'Entrando...' : 'Entrar'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  )
}

function groupByDate(items) {
  const groups = {}
  for (const item of items) {
    const date = (item.formattedDate || String(item.timestamp || '').slice(0, 10)) || 's/f'
    if (!groups[date]) groups[date] = { date, items: [] }
    groups[date].items.push(item)
  }
  return Object.values(groups).sort((a, b) => b.date.localeCompare(a.date))
}

function Row({ label, value, valueStyle, children, small }) {
  return (
    <View style={[styles.row, small && { paddingVertical: 3 }]}>
      <Text style={[styles.rowLabel, small && { fontSize: 12 }]}>{label}</Text>
      {children || <Text style={[styles.rowValue, valueStyle]}>{value}</Text>}
    </View>
  )
}

function Divider() {
  return <View style={styles.divider} />
}

// Paleta idéntica al resto de pestañas: encabezado blanco, contenido gris
// claro y acentos #1a73e8. Así la barra de estado y la barra de navegación
// (iconos oscuros sobre fondo claro) se ven igual que en Contactos/Drive.
const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#fff', paddingTop: TOP_INSET },
  header: {
    paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#fff',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderBottomWidth: 1, borderBottomColor: '#eee'
  },
  headerTitle: { fontSize: 20, fontWeight: '700', color: '#1e293b' },
  headerClock: { fontSize: 15, fontWeight: '700', color: '#1a73e8', fontVariant: ['tabular-nums'] },

  container: { flex: 1, backgroundColor: '#f5f5f5' },
  center: { flex: 1, backgroundColor: '#f5f5f5', alignItems: 'center', justifyContent: 'center' },
  loadingText: { color: '#666', marginTop: 12, fontSize: 14 },

  clockCard: {
    backgroundColor: '#fff', marginHorizontal: 12, marginTop: 12, borderRadius: 12,
    paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderColor: '#eee'
  },
  clock: { fontSize: 34, fontWeight: '300', color: '#1e293b', fontVariant: ['tabular-nums'] },
  date: { fontSize: 13, color: '#666', marginTop: 4, textTransform: 'capitalize' },

  centerBlock: { alignItems: 'center', marginTop: 16, marginBottom: 4 },
  mainBtn: {
    width: BTN_SIZE, height: BTN_SIZE, borderRadius: BTN_SIZE / 2,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.2, shadowRadius: 6, elevation: 5
  },
  btnPressing: { opacity: 0.7 },
  btnEmoji: { fontSize: 28, marginBottom: 2 },
  btnLabel: { color: '#fff', fontSize: 15, fontWeight: '800', letterSpacing: 2 },
  btnHint: { marginTop: 8, fontSize: 12, color: '#666' },

  eventBtn: {
    marginTop: 14, backgroundColor: '#fff', paddingVertical: 10, paddingHorizontal: 16,
    borderRadius: 10, borderWidth: 1, borderColor: '#ddd'
  },
  eventBtnText: { color: '#d97706', fontSize: 14, fontWeight: '700' },
  eventBanner: { marginTop: 14, backgroundColor: '#fff7ed', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: '#fed7aa' },
  eventBannerTitle: { color: '#9a3412', fontSize: 13, fontWeight: '700' },
  eventBannerSubtitle: { color: '#c2410c', fontSize: 12, marginTop: 2 },

  card: {
    backgroundColor: '#fff', borderRadius: 12, padding: 14, marginTop: 12,
    borderWidth: 1, borderColor: '#eee'
  },
  cardTitle: { color: '#333', fontSize: 13, fontWeight: '800', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.4 },

  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  rowLabel: { fontSize: 13, color: '#666', flex: 1 },
  rowValue: { fontSize: 13, color: '#1e293b', fontWeight: '600', textAlign: 'right', flex: 1 },
  highlight: { color: '#1a73e8', fontWeight: '800' },
  warn: { color: '#d97706', fontWeight: '700' },
  divider: { height: 1, backgroundColor: '#eee' },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },

  otRow: { fontSize: 12, color: '#666', paddingVertical: 2 },
  note: { fontSize: 11, color: '#888', marginTop: 10, lineHeight: 16 },
  empty: { fontSize: 13, color: '#999', fontStyle: 'italic', paddingVertical: 8 },

  tabSelector: { flexDirection: 'row', backgroundColor: '#f0f0f0', borderRadius: 10, padding: 4, marginBottom: 12 },
  tabBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  tabActive: { backgroundColor: '#1a73e8' },
  tabText: { color: '#666', fontSize: 12, fontWeight: '700' },
  tabTextActive: { color: '#fff' },

  summaryRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  summaryBox: { flex: 1, alignItems: 'center' },
  summaryValue: { color: '#1a73e8', fontSize: 20, fontWeight: '800' },
  summaryLabel: { color: '#666', fontSize: 11, marginTop: 2 },
  summarySep: { width: 1, height: 30, backgroundColor: '#e5e5e5' },

  dayCard: { backgroundColor: '#fafafa', borderRadius: 10, padding: 12, marginTop: 8, borderWidth: 1, borderColor: '#eee' },
  dayHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  dayName: { fontSize: 14, fontWeight: '700', color: '#1e293b', textTransform: 'capitalize', marginRight: 8 },
  dayDate: { fontSize: 12, color: '#666' },
  dayTotal: { fontSize: 13, fontWeight: '700', color: '#1a73e8' },

  evRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  evIcon: { fontSize: 13, marginRight: 8 },
  evLabel: { flex: 1, fontSize: 13, color: '#444' },
  evTime: { fontSize: 13, color: '#1e293b', fontWeight: '600' },

  authBox: { backgroundColor: '#fee2e2', borderRadius: 12, padding: 14, margin: 12 },
  authText: { color: '#7f1d1d', fontSize: 13, lineHeight: 18 },
  authBtn: { marginTop: 10, alignSelf: 'flex-start', backgroundColor: '#1a73e8', paddingVertical: 8, paddingHorizontal: 16, borderRadius: 8 },
  authBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  actionError: { color: '#c0392b', fontSize: 12, textAlign: 'center', marginTop: 8, marginHorizontal: 16 },

  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalCard: { backgroundColor: '#fff', borderRadius: 12, padding: 20, width: '100%', maxWidth: 360 },
  modalTitle: { color: '#1e293b', fontSize: 17, fontWeight: '800', marginBottom: 6 },
  modalSubtitle: { color: '#666', fontSize: 13, marginBottom: 14, lineHeight: 18 },
  modalInput: {
    backgroundColor: '#fafafa', borderWidth: 1, borderColor: '#ddd', borderRadius: 10,
    padding: 12, color: '#111', fontSize: 14, marginBottom: 18
  },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  modalBtnCancel: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8, backgroundColor: '#f0f0f0' },
  modalBtnCancelText: { color: '#333', fontSize: 14, fontWeight: '600' },
  modalBtnConfirm: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8, backgroundColor: '#1a73e8' },
  modalBtnConfirmText: { color: '#fff', fontSize: 14, fontWeight: '700' },

  chips: { maxHeight: 40, marginBottom: 12 },
  chip: {
    backgroundColor: '#f0f0f0', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16,
    marginRight: 8, borderWidth: 1, borderColor: '#ddd'
  },
  chipActive: { backgroundColor: '#1a73e8', borderColor: '#1a73e8' },
  chipText: { color: '#333', fontSize: 12, fontWeight: '600' },
  chipTextActive: { color: '#fff' }
})
