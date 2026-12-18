import React, { useState, useCallback } from 'react'
import { View, Text, FlatList, StyleSheet, TouchableOpacity } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { getHistory, getWeeklyReport } from '../api'

export default function HistoryScreen() {
  const [activeTab, setActiveTab] = useState('weekly') // 'weekly' or 'history'
  const [weeklyData, setWeeklyData] = useState(null)
  const [history, setHistory] = useState([])
  const [days, setDays] = useState(7)
  const [loading, setLoading] = useState(true)

  useFocusEffect(useCallback(() => {
    if (activeTab === 'weekly') loadWeekly()
    else loadHistory()
  }, [activeTab, days]))

  async function loadWeekly() {
    try {
      setLoading(true)
      const data = await getWeeklyReport()
      setWeeklyData(data)
    } catch (e) {
      console.warn('Weekly report error:', e.message)
    } finally {
      setLoading(false)
    }
  }

  async function loadHistory() {
    try {
      setLoading(true)
      const data = await getHistory(days)
      setHistory(data || [])
    } catch (e) {
      console.warn('History error:', e.message)
    } finally {
      setLoading(false)
    }
  }

  function groupByDate(items) {
    const groups = {}
    for (const item of items) {
      const date = item.timestamp.slice(0, 10)
      if (!groups[date]) groups[date] = { date, entries: [], exits: [], events: [] }
      if (item.type === 'entry') groups[date].entries.push(item)
      else if (item.type === 'exit') groups[date].exits.push(item)
      else if (item.type === 'event_out') groups[date].events.push(item)
    }
    return Object.values(groups).sort((a, b) => b.date.localeCompare(a.date))
  }

  const groups = groupByDate(history)

  return (
    <View style={styles.container}>
      <View style={styles.tabSelector}>
        <TouchableOpacity
          style={[styles.mainTabBtn, activeTab === 'weekly' && styles.mainTabActive]}
          onPress={() => setActiveTab('weekly')}
        >
          <Text style={[styles.mainTabText, activeTab === 'weekly' && styles.mainTabTextActive]}>
            📅 Reporte Semanal (Lun-Sáb)
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.mainTabBtn, activeTab === 'history' && styles.mainTabActive]}
          onPress={() => setActiveTab('history')}
        >
          <Text style={[styles.mainTabText, activeTab === 'history' && styles.mainTabTextActive]}>
            📋 Historial
          </Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'weekly' ? (
        <View style={{ flex: 1 }}>
          {weeklyData && (
            <View style={styles.weeklySummaryCard}>
              <Text style={styles.weeklySummaryTitle}>
                Semana: {weeklyData.monday} al {weeklyData.saturday}
              </Text>
              <View style={styles.weeklySummaryRow}>
                <View style={{ alignItems: 'center' }}>
                  <Text style={styles.weeklySummaryValue}>{weeklyData.totalWeekHours}</Text>
                  <Text style={styles.weeklySummaryLabel}>Total Horas</Text>
                </View>
                <View style={{ height: 30, width: 1, backgroundColor: '#334155' }} />
                <View style={{ alignItems: 'center' }}>
                  <Text style={[styles.weeklySummaryValue, { color: '#f59e0b' }]}>{weeklyData.totalEventHours}</Text>
                  <Text style={styles.weeklySummaryLabel}>En Eventos</Text>
                </View>
              </View>
            </View>
          )}

          <FlatList
            data={weeklyData?.days || []}
            keyExtractor={item => item.date}
            renderItem={({ item: day }) => (
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.dayName}>{day.dayName}</Text>
                  <Text style={styles.dateStr}>{day.date}</Text>
                  <View style={{ flex: 1 }} />
                  <Text style={styles.totalHours}>{day.totalHours}</Text>
                </View>
                <View style={styles.cardBody}>
                  <View style={styles.row}>
                    <Text style={styles.rowLabel}>🟢 Entrada Taller</Text>
                    <Text style={styles.rowValue}>{day.firstEntry ? fmtTime(day.firstEntry) : '---'}</Text>
                  </View>
                  <View style={styles.row}>
                    <Text style={styles.rowLabel}>🔴 Salida Taller</Text>
                    <Text style={styles.rowValue}>{day.lastExit ? fmtTime(day.lastExit) : '---'}</Text>
                  </View>
                  {day.eventsCount > 0 && (
                    <View style={styles.row}>
                      <Text style={[styles.rowLabel, { color: '#f59e0b' }]}>🚗 Eventos Externos ({day.eventsCount})</Text>
                      <Text style={[styles.rowValue, { color: '#f59e0b' }]}>{Math.floor(day.eventMinutes / 60)}h {day.eventMinutes % 60}m</Text>
                    </View>
                  )}
                </View>
              </View>
            )}
          />
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <View style={styles.tabs}>
            {[3, 7, 14, 30].map(d => (
              <TouchableOpacity key={d} style={[styles.tab, days === d && styles.tabActive]} onPress={() => setDays(d)}>
                <Text style={[styles.tabText, days === d && styles.tabTextActive]}>{d}d</Text>
              </TouchableOpacity>
            ))}
          </View>

          <FlatList
            data={groups}
            keyExtractor={item => item.date}
            renderItem={({ item: group }) => {
              return (
                <View style={styles.card}>
                  <View style={styles.cardHeader}>
                    <Text style={styles.dayName}>{group.date}</Text>
                  </View>
                  <View style={styles.cardBody}>
                    {group.entries.length > 0 && (
                      <View style={styles.row}>
                        <Text style={styles.rowLabel}>🟢 Entrada</Text>
                        <Text style={styles.rowValue}>{fmtTime(group.entries[0].timestamp)}</Text>
                      </View>
                    )}
                    {group.exits.length > 0 && (
                      <View style={styles.row}>
                        <Text style={styles.rowLabel}>🔴 Salida</Text>
                        <Text style={styles.rowValue}>{fmtTime(group.exits[group.exits.length - 1].timestamp)}</Text>
                      </View>
                    )}
                  </View>
                </View>
              )
            }}
          />
        </View>
      )}
    </View>
  )
}

function fmtTime(isoStr) {
  return new Date(isoStr).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0f172a', padding: 16 },
  tabSelector: { flexDirection: 'row', gap: 8, marginBottom: 16, backgroundColor: '#1e293b', padding: 4, borderRadius: 12 },
  mainTabBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 8 },
  mainTabActive: { backgroundColor: '#2563eb' },
  mainTabText: { color: '#94a3b8', fontSize: 13, fontWeight: '700' },
  mainTabTextActive: { color: '#ffffff' },
  weeklySummaryCard: { backgroundColor: '#1e293b', padding: 16, borderRadius: 14, marginBottom: 16, borderWidth: 1, borderColor: '#334155' },
  weeklySummaryTitle: { color: '#94a3b8', fontSize: 12, fontWeight: '700', textTransform: 'uppercase', marginBottom: 12, textAlign: 'center' },
  weeklySummaryRow: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
  weeklySummaryValue: { color: '#38bdf8', fontSize: 22, fontWeight: '800' },
  weeklySummaryLabel: { color: '#64748b', fontSize: 11, marginTop: 2 },
  tabs: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 10, backgroundColor: '#1e293b', alignItems: 'center' },
  tabActive: { backgroundColor: '#2563eb' },
  tabText: { color: '#64748b', fontSize: 14, fontWeight: '600' },
  tabTextActive: { color: '#fff' },
  card: { backgroundColor: '#1e293b', borderRadius: 14, marginBottom: 12, overflow: 'hidden' },
  cardHeader: { flexDirection: 'row', alignItems: 'center', padding: 14, paddingBottom: 8 },
  dayName: { fontSize: 16, fontWeight: '700', color: '#e2e8f0', textTransform: 'capitalize', marginRight: 8 },
  dateStr: { fontSize: 14, color: '#94a3b8' },
  totalHours: { fontSize: 14, fontWeight: '700', color: '#3b82f6' },
  cardBody: { paddingHorizontal: 14, paddingBottom: 14 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  rowLabel: { fontSize: 13, color: '#94a3b8' },
  rowValue: { fontSize: 13, color: '#e2e8f0', fontWeight: '600' },
  noData: { fontSize: 13, color: '#475569', fontStyle: 'italic' },
  empty: { textAlign: 'center', color: '#475569', marginTop: 40, fontSize: 14 }
})
