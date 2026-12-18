import { useEffect, useRef } from 'react'
import { Platform } from 'react-native'
import * as Notifications from 'expo-notifications'
import * as Device from 'expo-device'
import { getToken, getEmails, registerPushToken, unregisterPushToken, logout as apiLogout } from './api'

try {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  })
} catch (e) { console.warn('setNotificationHandler failed:', e) }

let lastUnreadCount = -1
let pushTokenRegistered = false
let currentExpoPushToken = null

export function resetPushState() {
  pushTokenRegistered = false
  currentExpoPushToken = null
  lastUnreadCount = -1
}

export async function unregisterCurrentPush() {
  if (currentExpoPushToken) {
    try {
      await unregisterPushToken(currentExpoPushToken)
    } catch (e) { console.warn('[Push] Error unregistering token:', e) }
    currentExpoPushToken = null
  }
  pushTokenRegistered = false
}

async function setupExpoPushToken() {
  if (pushTokenRegistered) return
  if (!getToken()) return

  try {
    if (!Device.isDevice) {
      console.log('[Push] Notificaciones push no disponibles en emulador')
      return
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync()
    let finalStatus = existingStatus

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync()
      finalStatus = status
    }

    if (finalStatus !== 'granted') {
      console.log('[Push] Permiso de notificaciones denegado')
      return
    }

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Correos',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#1a73e8',
      })
      await Notifications.setNotificationChannelAsync('whatsapp', {
        name: 'WhatsApp',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#25D366',
      })
    }

    const tokenData = await Notifications.getExpoPushTokenAsync({
      projectId: '314b39c1-0a56-458b-9dfe-9d77c3488e05'
    })
    const expoPushToken = tokenData.data

    if (!expoPushToken) {
      console.log('[Push] No se pudo obtener el Expo Push Token')
      return
    }

    console.log('[Push] Expo Push Token obtenido:', expoPushToken)

    await registerPushToken(expoPushToken)
    currentExpoPushToken = expoPushToken
    pushTokenRegistered = true
    console.log('[Push] Token registrado exitosamente en el servidor')
  } catch (err) {
    console.warn('[Push] Error configurando push token:', err.message)
  }
}

export function useEmailNotifications() {
  const intervalRef = useRef(null)

  useEffect(() => {
    if (!getToken()) return

    setupExpoPushToken()

    intervalRef.current = setInterval(async () => {
      try {
        if (!getToken()) return
        const data = await getEmails(1)
        const items = data.items || []
        const unread = items.filter(i => !i.read).length

        if (lastUnreadCount >= 0 && unread > lastUnreadCount) {
          const count = unread - lastUnreadCount
          await Notifications.scheduleNotificationAsync({
            content: {
              title: 'Nuevo correo' + (count > 1 ? ` (${count})` : ''),
              body: count === 1
                ? (items[0]?.subject || 'Tienes un nuevo correo')
                : `${count} correos nuevos`,
              channelId: 'default',
            },
            trigger: null,
          })
        }
        lastUnreadCount = unread
      } catch (e) { console.warn('[Poll] Error polling inbox:', e) }
    }, 60000)

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
      lastUnreadCount = -1
    }
  }, [])
}
