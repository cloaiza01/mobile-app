import React, { useState, useEffect } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, TextInput, FlatList, KeyboardAvoidingView, Platform, SafeAreaView, StatusBar, Modal, Linking } from 'react-native'
import * as FileSystem from 'expo-file-system/legacy'
import * as IntentLauncher from 'expo-intent-launcher'
import { listDriveFiles, downloadDriveFile, saveDriveCredentials, getDriveCredentials, clearDriveCredentials, setDrivePendingFile, fetchNextcloudAppPassword, createDriveFolder, deleteDriveItem, uploadDriveFileFromFile, createDriveDocument, moveDriveItem, ncGetShares, ncCreateShareLink, ncDeleteShare } from '../api'
import { useAuth } from '../AuthContext'
import * as DocumentPicker from 'expo-document-picker'
import OfficeViewerModal from './OfficeViewerModal'

const NC_SERVER = 'https://documentos.mipremiumx.com'

export default function DriveScreen({ navigation }) {
  const { user, server } = useAuth()
  const [creds, setCreds] = useState(null)
  const [loading, setLoading] = useState(true)
  const [files, setFiles] = useState([])
  const [currentPath, setCurrentPath] = useState('')
  const [history, setHistory] = useState([])
  const [fabOpen, setFabOpen] = useState(false)
  const [showFolderModal, setShowFolderModal] = useState(false)
  const [showDocModal, setShowDocModal] = useState(false)
  const [docType, setDocType] = useState('docx')
  const [newDocName, setNewDocName] = useState('')
  const [newFolderName, setNewFolderName] = useState('')
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState(null)
  const [officeFile, setOfficeFile] = useState(null)
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [renameModal, setRenameModal] = useState(null)
  const [renameValue, setRenameValue] = useState('')
  const [actionMenu, setActionMenu] = useState(null)

  useEffect(() => {
    ;(async () => {
      setError(null)
      const saved = await getDriveCredentials()
      if (saved && saved.ncPass) {
        setCreds(saved)
        loadFiles('', saved)
        return
      }
      if (saved) await clearDriveCredentials()
      const ncData = await fetchNextcloudAppPassword()
      if (ncData && ncData.user && ncData.appPassword) {
        const autoCreds = { server: NC_SERVER, user: ncData.user, pass: ncData.appPassword, ncUser: ncData.user, ncPass: ncData.appPassword }
        setCreds(autoCreds)
        await saveDriveCredentials(NC_SERVER, ncData.user, ncData.appPassword, ncData.user, ncData.appPassword)
        loadFiles('', autoCreds)
      } else {
        setLoading(false)
        setError('No se pudo conectar automáticamente. Ingresa tus datos.')
      }
    })()
  }, [user])

  const loadFiles = async (path, c) => {
    setLoading(true)
    setError(null)
    try {
      const cred = c || creds
      if (!cred) { setLoading(false); return }
      try {
        const result = await listDriveFiles(path, cred)
        setFiles(result)
        setCurrentPath(path)
      } catch (e) {
        if (e.message && e.message.includes('401')) {
          const ncData = await fetchNextcloudAppPassword()
          if (ncData && ncData.user && ncData.appPassword) {
            const freshCreds = { server: NC_SERVER, user: ncData.user, pass: ncData.appPassword, ncUser: ncData.user, ncPass: ncData.appPassword }
            setCreds(freshCreds)
            await saveDriveCredentials(NC_SERVER, ncData.user, ncData.appPassword, ncData.user, ncData.appPassword)
            const result = await listDriveFiles(path, freshCreds)
            setFiles(result)
            setCurrentPath(path)
          } else {
            throw e
          }
        } else {
          throw e
        }
      }
    } catch (e) {
      Alert.alert('Error', e.message)
    }
    setLoading(false)
  }

  const handleManualLogin = async (userIn, passIn) => {
    if (!userIn || !passIn) {
      Alert.alert('Error', 'Completa usuario y contraseña')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const ncData = await fetchNextcloudAppPassword()
      if (ncData && ncData.user && ncData.appPassword) {
        const c = { server: NC_SERVER, user: ncData.user, pass: ncData.appPassword, ncUser: ncData.user, ncPass: ncData.appPassword }
        setCreds(c)
        await saveDriveCredentials(NC_SERVER, ncData.user, ncData.appPassword, ncData.user, ncData.appPassword)
        loadFiles('', c)
        return
      }
      const uid = userIn.includes('@') ? userIn.split('@')[0] : userIn
      const c = { server: NC_SERVER, user: uid, pass: passIn, ncUser: uid, ncPass: passIn }
      setCreds(c)
      await saveDriveCredentials(NC_SERVER, uid, passIn, uid, passIn)
      loadFiles('', c)
    } catch (e) {
      const uid = userIn.includes('@') ? userIn.split('@')[0] : userIn
      const c = { server: NC_SERVER, user: uid, pass: passIn, ncUser: uid, ncPass: passIn }
      setCreds(c)
      await saveDriveCredentials(NC_SERVER, uid, passIn, uid, passIn)
      loadFiles('', c)
    }
    setLoading(false)
  }

  const handleFolder = (folderPath) => {
    setHistory(prev => [...prev, currentPath])
    loadFiles(folderPath)
  }

  const handleBack = () => {
    if (selectMode) { exitSelectMode(); return }
    if (history.length === 0) return
    const prev = history[history.length - 1]
    setHistory(h => h.slice(0, -1))
    loadFiles(prev)
  }

  const handleOpenFile = async (file) => {
    const ext = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : ''
    const isOffice = ['docx', 'xlsx', 'pptx', 'doc', 'xls', 'ppt', 'txt', 'md', 'pdf', 'csv', 'json'].includes(ext) || file.mimeType?.includes('word') || file.mimeType?.includes('excel') || file.mimeType?.includes('presentation') || file.mimeType?.includes('pdf') || file.mimeType?.includes('markdown')
    if (isOffice) {
      setOfficeFile(file)
      return
    }
    try {
      setLoading(true)
      const downloaded = await downloadDriveFile(file.path, creds)
      const localUri = FileSystem.cacheDirectory + 'drive_open_' + Date.now() + (ext ? '.' + ext : '')
      await FileSystem.writeAsStringAsync(localUri, downloaded.base64, { encoding: FileSystem.EncodingType.Base64 })
      setLoading(false)
      if (Platform.OS === 'android') {
        const contentUri = await FileSystem.getContentUriAsync(localUri)
        await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
          data: contentUri,
          flags: 1,
          type: downloaded.mimeType || '*/*',
        })
      } else {
        await Linking.openURL(localUri)
      }
    } catch (e) {
      setLoading(false)
      Alert.alert('Error', 'No se pudo abrir: ' + e.message)
    }
  }

  const handleAttachFile = async (file) => {
    try {
      setLoading(true)
      const downloaded = await downloadDriveFile(file.path, creds)
      setDrivePendingFile(downloaded)
      setLoading(false)
      Alert.alert('Listo', `"${downloaded.name}" se adjuntará al redactar un correo.`)
      navigation.navigate('Inbox')
    } catch (e) {
      setLoading(false)
      Alert.alert('Error', e.message)
    }
  }

  const handleFilePress = (item) => {
    if (selectMode) {
      toggleSelect(item.path)
      return
    }
    if (item.isFolder) {
      handleFolder(item.path)
      return
    }
    handleOpenFile(item)
  }

  const handleLongPress = (item) => {
    handleActionMenu(item)
  }

  const toggleSelect = (path) => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      if (next.size === 0) setSelectMode(false)
      return next
    })
  }

  const exitSelectMode = () => {
    setSelectMode(false)
    setSelectedIds(new Set())
  }

  const selectAll = () => {
    const allPaths = files.map(f => f.path)
    setSelectedIds(new Set(allPaths))
  }

  const batchDelete = () => {
    const count = selectedIds.size
    Alert.alert('Eliminar', `¿Eliminar ${count} elemento${count > 1 ? 's' : ''}?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: doBatchDelete },
    ])
  }

  const doBatchDelete = async () => {
    try {
      setLoading(true)
      const paths = Array.from(selectedIds)
      let c = creds
      let refreshed = false
      for (const p of paths) {
        try {
          await deleteDriveItem(p, c)
        } catch (e) {
          const msg = e.message || ''
          if ((msg.includes('401') || msg.includes('403')) && !refreshed) {
            const ncData = await fetchNextcloudAppPassword()
            if (ncData && ncData.user && ncData.appPassword) {
              c = { server: NC_SERVER, user: ncData.user, pass: ncData.appPassword, ncUser: ncData.user, ncPass: ncData.appPassword }
              setCreds(c)
              await saveDriveCredentials(NC_SERVER, ncData.user, ncData.appPassword, ncData.user, ncData.appPassword)
              refreshed = true
              await deleteDriveItem(p, c)
            } else {
              throw e
            }
          } else {
            throw e
          }
        }
      }
      exitSelectMode()
      await loadFiles(currentPath, c)
    } catch (e) {
      Alert.alert('Error', 'Error eliminando: ' + e.message)
      setLoading(false)
    }
  }

  const handleActionMenu = (item) => {
    setActionMenu(item)
  }

  const handleDownload = async (file) => {
    try {
      setLoading(true)
      const downloaded = await downloadDriveFile(file.path, creds)
      const ext = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : ''
      const localUri = FileSystem.cacheDirectory + 'drive_dl_' + Date.now() + (ext ? '.' + ext : '')
      await FileSystem.writeAsStringAsync(localUri, downloaded.base64, { encoding: FileSystem.EncodingType.Base64 })
      setLoading(false)
      if (Platform.OS === 'android') {
        const contentUri = await FileSystem.getContentUriAsync(localUri)
        await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
          data: contentUri,
          flags: 1,
          type: downloaded.mimeType || '*/*',
        })
      } else {
        await Linking.openURL(localUri)
      }
    } catch (e) {
      setLoading(false)
      Alert.alert('Error', 'No se pudo descargar: ' + e.message)
    }
  }

  const handleShare = async (item) => {
    try {
      setLoading(true)
      const result = await ncCreateShareLink(item.path)
      setLoading(false)
      if (result?.ok && result.share?.url) {
        const shareUrl = result.share.url
        Alert.alert('Enlace de compartir', shareUrl, [
          { text: 'Copiar enlace', onPress: async () => {
            try {
              const Clipboard = await import('expo-clipboard')
              await Clipboard.default.setStringAsync(shareUrl)
              Alert.alert('Copiado', 'El enlace se copio al portapapeles')
            } catch {
              Alert.alert('Enlace', shareUrl)
            }
          }},
          { text: 'Compartir', onPress: () => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(shareUrl)}`) },
          { text: 'Cerrar', style: 'cancel' },
        ])
      } else {
        Alert.alert('Error', result?.error || 'No se pudo crear el enlace')
      }
    } catch (e) {
      setLoading(false)
      Alert.alert('Error', 'No se pudo compartir: ' + e.message)
    }
  }

  const handleRename = (item) => {
    setRenameValue(item.name)
    setRenameModal(item)
  }

  const doRename = async (item, newName) => {
    try {
      setLoading(true)
      const parts = item.path.split('/')
      parts[parts.length - 1] = newName
      const newPath = parts.join('/')
      await moveDriveItem(item.path, newPath, creds)
      await loadFiles(currentPath)
    } catch (e) {
      setLoading(false)
      Alert.alert('Error', 'No se pudo renombrar: ' + e.message)
    }
  }

  const confirmDelete = (item) => {
    Alert.alert('Eliminar', `¿Eliminar "${item.name}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Eliminar', style: 'destructive', onPress: () => doDelete(item) },
    ])
  }

  const doDelete = async (item) => {
    try {
      setLoading(true)
      let c = creds
      try {
        await deleteDriveItem(item.path, c)
      } catch (e) {
        const msg = e.message || ''
        if ((msg.includes('401') || msg.includes('403'))) {
          const ncData = await fetchNextcloudAppPassword()
          if (ncData && ncData.user && ncData.appPassword) {
            c = { server: NC_SERVER, user: ncData.user, pass: ncData.appPassword, ncUser: ncData.user, ncPass: ncData.appPassword }
            setCreds(c)
            await saveDriveCredentials(NC_SERVER, ncData.user, ncData.appPassword, ncData.user, ncData.appPassword)
            await deleteDriveItem(item.path, c)
          } else {
            throw e
          }
        } else {
          throw e
        }
      }
      await loadFiles(currentPath, c)
    } catch (e) {
      Alert.alert('Error', e.message)
      setLoading(false)
    }
  }

  const handleCreateFolder = async () => {
    const name = newFolderName.trim()
    if (!name) return
    setShowFolderModal(false)
    setNewFolderName('')
    try {
      setLoading(true)
      const folderPath = currentPath ? currentPath + '/' + name : name
      await createDriveFolder(folderPath, creds)
      await loadFiles(currentPath)
    } catch (e) {
      Alert.alert('Error', e.message)
      setLoading(false)
    }
  }

  const handleCreateDocument = async () => {
    const raw = newDocName.trim()
    if (!raw) return
    const name = raw.endsWith('.' + docType) ? raw : `${raw}.${docType}`
    setShowDocModal(false)
    setNewDocName('')
    try {
      setLoading(true)
      const docPath = currentPath ? currentPath + '/' + name : name
      await createDriveDocument(docPath, docType, creds)
      await loadFiles(currentPath)
      setOfficeFile({ path: docPath, name })
    } catch (e) {
      Alert.alert('Error', e.message)
      setLoading(false)
    }
  }

  const handleUploadFile = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: true,
      })
      if (result.canceled || !result.assets || result.assets.length === 0) return
      setUploading(true)
      setFabOpen(false)
      for (const file of result.assets) {
        const remotePath = currentPath ? currentPath + '/' + file.name : file.name
        try {
          await uploadDriveFileFromFile(file.uri, remotePath, file.mimeType || 'application/octet-stream', creds)
        } catch (uploadErr) {
          Alert.alert('Error subiendo archivo', `${file.name}: ${uploadErr.message}`)
        }
      }
      setUploading(false)
      await loadFiles(currentPath)
    } catch (e) {
      setUploading(false)
      Alert.alert('Error', 'No se pudo subir: ' + e.message)
    }
  }

  const handleLogout = async () => {
    await clearDriveCredentials()
    setCreds(null)
    setFiles([])
    setCurrentPath('')
    setHistory([])
    setError(null)
  }

  if (!creds) {
    return (
      <DriveLoginScreen
        user={user}
        error={error}
        loading={loading}
        onLogin={handleManualLogin}
      />
    )
  }

  const checkedCount = selectedIds.size

  return (
    <SafeAreaView style={s.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#fff" />
      <View style={s.header}>
        <Text style={s.headerTitle}>Drive</Text>
      </View>
      {selectMode && (
        <View style={s.selectToolbar}>
          <TouchableOpacity onPress={exitSelectMode} style={{ padding: 8 }}>
            <Text style={{ fontSize: 18, color: '#1a73e8' }}>✕</Text>
          </TouchableOpacity>
          <Text style={s.selectCount}>{checkedCount} seleccionado{checkedCount !== 1 ? 's' : ''}</Text>
          <TouchableOpacity onPress={selectAll} style={{ padding: 8 }}>
            <Text style={{ color: '#1a73e8', fontSize: 13, fontWeight: '600' }}>Todos</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={batchDelete} disabled={checkedCount === 0} style={{ padding: 8 }}>
            <Text style={{ color: checkedCount === 0 ? '#ccc' : '#dc2626', fontSize: 13, fontWeight: '600' }}>🗑️</Text>
          </TouchableOpacity>
        </View>
      )}
      <View style={s.container}>
        <View style={s.toolbar}>
          <TouchableOpacity onPress={handleBack} disabled={!selectMode && history.length === 0}>
            <Text style={[s.toolbarBtn, !selectMode && history.length === 0 && s.disabled]}>{selectMode ? '✕' : '< Atrás'}</Text>
          </TouchableOpacity>
          <Text style={s.pathText} numberOfLines={1}>{currentPath || '/'}</Text>
          <TouchableOpacity onPress={handleLogout}>
            <Text style={s.toolbarBtn}>Salir</Text>
          </TouchableOpacity>
        </View>
        {loading || uploading ? (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <ActivityIndicator size="large" color="#1a73e8" />
            {uploading && <Text style={{ marginTop: 12, color: '#666' }}>Subiendo archivos...</Text>}
          </View>
        ) : (
          <FlatList
            data={files}
            keyExtractor={(item) => item.path}
            renderItem={({ item }) => {
              const checked = selectedIds.has(item.path)
              return (
                <TouchableOpacity
                  style={[s.fileItem, checked && s.fileItemSelected]}
                  onPress={() => handleFilePress(item)}
                  onLongPress={() => handleLongPress(item)}
                >
                  {selectMode && (
                    <View style={[s.checkbox, checked && s.checkboxChecked]}>
                      {checked && <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>✓</Text>}
                    </View>
                  )}
                  <Text style={s.fileIcon}>{item.isFolder ? '\u{1F4C1}' : getIcon(item.mimeType)}</Text>
                  <View style={s.fileInfo}>
                    <Text style={s.fileName} numberOfLines={1}>{item.name}</Text>
                    {!item.isFolder && item.size ? <Text style={s.fileSize}>{formatSize(item.size)}</Text> : null}
                  </View>
                  {!selectMode && (
                    <TouchableOpacity onPress={() => handleActionMenu(item)} style={{ padding: 8 }}>
                      <Text style={s.fileAction}>{item.isFolder ? '\u203A' : '\u2026'}</Text>
                    </TouchableOpacity>
                  )}
                </TouchableOpacity>
              )
            }}
            ListEmptyComponent={<Text style={s.empty}>Carpeta vacía</Text>}
          />
        )}
      </View>

      <TouchableOpacity style={s.fab} onPress={() => setFabOpen(!fabOpen)} activeOpacity={0.8}>
        <Text style={s.fabIcon}>{fabOpen ? '\u2715' : '\u2795'}</Text>
      </TouchableOpacity>

      {fabOpen && (
        <View style={s.fabMenu}>
          <TouchableOpacity style={s.fabOption} onPress={() => { setFabOpen(false); setShowFolderModal(true) }}>
            <Text style={s.fabOptionIcon}>{'\u{1F4C2}'}</Text>
            <Text style={s.fabOptionText}>Nueva carpeta</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.fabOption} onPress={() => { setFabOpen(false); setDocType('docx'); setShowDocModal(true) }}>
            <Text style={s.fabOptionIcon}>{'\u{1F4DD}'}</Text>
            <Text style={s.fabOptionText}>Nuevo documento Word (.docx)</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.fabOption} onPress={() => { setFabOpen(false); setDocType('xlsx'); setShowDocModal(true) }}>
            <Text style={s.fabOptionIcon}>{'\u{1F4CA}'}</Text>
            <Text style={s.fabOptionText}>Nueva hoja Excel (.xlsx)</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.fabOption} onPress={handleUploadFile}>
            <Text style={s.fabOptionIcon}>{'\u{1F4E4}'}</Text>
            <Text style={s.fabOptionText}>Subir archivos</Text>
          </TouchableOpacity>
        </View>
      )}

      <Modal visible={showFolderModal} transparent animationType="fade" onRequestClose={() => setShowFolderModal(false)}>
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Nueva carpeta</Text>
            <TextInput
              style={s.modalInput}
              value={newFolderName}
              onChangeText={setNewFolderName}
              placeholder="Nombre de la carpeta"
              autoFocus
            />
            <View style={s.modalActions}>
              <TouchableOpacity style={s.modalCancel} onPress={() => { setShowFolderModal(false); setNewFolderName('') }}>
                <Text style={s.modalCancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.modalConfirm} onPress={handleCreateFolder}>
                <Text style={s.modalConfirmText}>Crear</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={showDocModal} transparent animationType="fade" onRequestClose={() => setShowDocModal(false)}>
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>{docType === 'docx' ? 'Nuevo documento Word' : 'Nueva hoja Excel'}</Text>
            <TextInput
              style={s.modalInput}
              value={newDocName}
              onChangeText={setNewDocName}
              placeholder={docType === 'docx' ? 'Nombre_documento' : 'Nombre_hoja'}
              autoFocus
            />
            <View style={s.modalActions}>
              <TouchableOpacity style={s.modalCancel} onPress={() => { setShowDocModal(false); setNewDocName('') }}>
                <Text style={s.modalCancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.modalConfirm} onPress={handleCreateDocument}>
                <Text style={s.modalConfirmText}>Crear y Abrir</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <OfficeViewerModal
        visible={!!officeFile}
        file={officeFile}
        creds={creds}
        onClose={() => setOfficeFile(null)}
      />

      <Modal visible={!!renameModal} transparent animationType="fade" onRequestClose={() => setRenameModal(null)}>
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Renombrar</Text>
            <TextInput
              style={s.modalInput}
              value={renameValue}
              onChangeText={setRenameValue}
              placeholder="Nuevo nombre"
              autoFocus
            />
            <View style={s.modalActions}>
              <TouchableOpacity style={s.modalCancel} onPress={() => { setRenameModal(null); setRenameValue('') }}>
                <Text style={s.modalCancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.modalConfirm} onPress={async () => {
                if (renameValue && renameValue !== renameModal.name) {
                  await doRename(renameModal, renameValue)
                }
                setRenameModal(null)
                setRenameValue('')
              }}>
                <Text style={s.modalConfirmText}>Renombrar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!actionMenu} transparent animationType="fade" onRequestClose={() => setActionMenu(null)}>
        <View style={s.modalOverlay}>
          <View style={s.actionMenuSheet}>
            <Text style={s.actionMenuTitle}>{actionMenu?.name || ''}</Text>
            <Text style={s.actionMenuSubtitle}>{actionMenu?.isFolder ? 'Carpeta' : 'Archivo'}</Text>
            <View style={s.actionMenuDivider} />
            {actionMenu?.isFolder ? (
              <>
                <TouchableOpacity style={s.actionMenuItem} onPress={() => { const i = actionMenu; setActionMenu(null); handleFolder(i.path) }}>
                  <Text style={s.actionMenuIcon}>📂</Text><Text style={s.actionMenuText}>Abrir carpeta</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.actionMenuItem} onPress={() => { const i = actionMenu; setActionMenu(null); handleShare(i) }}>
                  <Text style={s.actionMenuIcon}>🔗</Text><Text style={s.actionMenuText}>Compartir enlace</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.actionMenuItem} onPress={() => { const i = actionMenu; setActionMenu(null); handleRename(i) }}>
                  <Text style={s.actionMenuIcon}>✏️</Text><Text style={s.actionMenuText}>Renombrar</Text>
                </TouchableOpacity>
                <View style={s.actionMenuDivider} />
                <TouchableOpacity style={s.actionMenuItem} onPress={() => { const i = actionMenu; setActionMenu(null); confirmDelete(i) }}>
                  <Text style={s.actionMenuIcon}>🗑️</Text><Text style={[s.actionMenuText, { color: '#dc2626' }]}>Eliminar</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <TouchableOpacity style={s.actionMenuItem} onPress={() => { const i = actionMenu; setActionMenu(null); handleOpenFile(i) }}>
                  <Text style={s.actionMenuIcon}>📄</Text><Text style={s.actionMenuText}>Abrir / Editar</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.actionMenuItem} onPress={() => { const i = actionMenu; setActionMenu(null); handleDownload(i) }}>
                  <Text style={s.actionMenuIcon}>⬇️</Text><Text style={s.actionMenuText}>Descargar</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.actionMenuItem} onPress={() => { const i = actionMenu; setActionMenu(null); handleAttachFile(i) }}>
                  <Text style={s.actionMenuIcon}>📧</Text><Text style={s.actionMenuText}>Adjuntar al correo</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.actionMenuItem} onPress={() => { const i = actionMenu; setActionMenu(null); handleShare(i) }}>
                  <Text style={s.actionMenuIcon}>🔗</Text><Text style={s.actionMenuText}>Compartir enlace</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.actionMenuItem} onPress={() => { const i = actionMenu; setActionMenu(null); handleRename(i) }}>
                  <Text style={s.actionMenuIcon}>✏️</Text><Text style={s.actionMenuText}>Renombrar</Text>
                </TouchableOpacity>
                <View style={s.actionMenuDivider} />
                <TouchableOpacity style={s.actionMenuItem} onPress={() => { const i = actionMenu; setActionMenu(null); confirmDelete(i) }}>
                  <Text style={s.actionMenuIcon}>🗑️</Text><Text style={[s.actionMenuText, { color: '#dc2626' }]}>Eliminar</Text>
                </TouchableOpacity>
              </>
            )}
            <View style={s.actionMenuDivider} />
            <TouchableOpacity style={s.actionMenuItem} onPress={() => setActionMenu(null)}>
              <Text style={[s.actionMenuText, { textAlign: 'center', color: '#64748b', fontWeight: '600' }]}>Cancelar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  )
}

function DriveLoginScreen({ user, error, loading, onLogin }) {
  const [userIn, setUserIn] = useState(user || '')
  const [passIn, setPassIn] = useState('')

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.container}>
      <View style={s.loginScroll}>
        <Text style={s.title}>Conectar a Drive</Text>
        {error ? <Text style={s.errorText}>{error}</Text> : null}
        <Text style={s.label}>Usuario</Text>
        <TextInput style={s.input} value={userIn} onChangeText={setUserIn} placeholder="usuario" autoCapitalize="none" />
        <Text style={s.label}>Contraseña</Text>
        <TextInput style={s.input} value={passIn} onChangeText={setPassIn} placeholder="contraseña" secureTextEntry />
        <TouchableOpacity style={s.loginBtn} onPress={() => onLogin(userIn, passIn)} disabled={loading}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.loginBtnText}>Conectar</Text>}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  )
}

function getIcon(mimeType) {
  if (!mimeType) return '\u{1F4C4}'
  if (mimeType.startsWith('image/')) return '\u{1F5BC}'
  if (mimeType.startsWith('video/')) return '\u{1F3AC}'
  if (mimeType.startsWith('audio/')) return '\u{1F3B5}'
  if (mimeType.includes('pdf')) return '\u{1F4D5}'
  if (mimeType.includes('spreadsheet') || mimeType.includes('excel')) return '\u{1F4CA}'
  if (mimeType.includes('presentation') || mimeType.includes('powerpoint')) return '\u{1F4FD}'
  if (mimeType.includes('word') || mimeType.includes('document')) return '\u{1F4DD}'
  if (mimeType.includes('zip') || mimeType.includes('rar') || mimeType.includes('tar')) return '\u{1F5DC}'
  return '\u{1F4C4}'
}

function formatSize(bytes) {
  if (!bytes) return ''
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

const s = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#fff', paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0 },
  header: { paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#eee' },
  headerTitle: { fontSize: 20, fontWeight: '700', color: '#1e293b' },
  container: { flex: 1, backgroundColor: '#fff' },
  loginScroll: { padding: 24, justifyContent: 'center', flex: 1 },
  title: { fontSize: 22, fontWeight: '700', textAlign: 'center', marginBottom: 12, color: '#333' },
  errorText: { color: '#dc2626', fontSize: 13, textAlign: 'center', marginBottom: 12, backgroundColor: '#fef2f2', padding: 8, borderRadius: 6 },
  label: { fontSize: 14, fontWeight: '600', color: '#333', marginBottom: 6, marginTop: 16 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, fontSize: 15, backgroundColor: '#fff' },
  loginBtn: { backgroundColor: '#1a73e8', borderRadius: 8, padding: 14, alignItems: 'center', marginTop: 24 },
  loginBtnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  toolbar: { flexDirection: 'row', alignItems: 'center', padding: 10, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#e0e0e0' },
  toolbarBtn: { fontSize: 14, color: '#1a73e8', fontWeight: '500', paddingHorizontal: 8 },
  disabled: { opacity: 0.3 },
  pathText: { flex: 1, textAlign: 'center', fontSize: 13, color: '#666' },
  selectToolbar: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#e8f0fe', paddingHorizontal: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#c2d7f5' },
  selectCount: { flex: 1, fontSize: 14, fontWeight: '600', color: '#1a73e8', marginLeft: 8 },
  fileItem: { flexDirection: 'row', alignItems: 'center', padding: 14, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  fileItemSelected: { backgroundColor: '#e8f0fe' },
  checkbox: { width: 22, height: 22, borderRadius: 4, borderWidth: 2, borderColor: '#aaa', marginRight: 10, alignItems: 'center', justifyContent: 'center' },
  checkboxChecked: { backgroundColor: '#1a73e8', borderColor: '#1a73e8' },
  fileIcon: { fontSize: 24, marginRight: 12 },
  fileInfo: { flex: 1 },
  fileName: { fontSize: 15, color: '#333' },
  fileSize: { fontSize: 12, color: '#999', marginTop: 2 },
  fileAction: { fontSize: 18, color: '#1a73e8', marginLeft: 8 },
  empty: { textAlign: 'center', color: '#999', marginTop: 40, fontSize: 15 },
  fab: { position: 'absolute', bottom: 24, right: 24, width: 56, height: 56, borderRadius: 28, backgroundColor: '#1a73e8', justifyContent: 'center', alignItems: 'center', elevation: 6, shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.25, shadowRadius: 4 },
  fabIcon: { fontSize: 24, color: '#fff' },
  fabMenu: { position: 'absolute', bottom: 92, right: 24, backgroundColor: '#fff', borderRadius: 12, elevation: 8, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 6, overflow: 'hidden' },
  fabOption: { flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  fabOptionIcon: { fontSize: 20, marginRight: 12 },
  fabOptionText: { fontSize: 15, color: '#333' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  modalCard: { backgroundColor: '#fff', borderRadius: 12, padding: 20, width: '100%', maxWidth: 340 },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#1e293b', marginBottom: 16 },
  modalInput: { borderWidth: 1, borderColor: '#ddd', borderRadius: 8, padding: 12, fontSize: 15, marginBottom: 16 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12 },
  modalCancel: { padding: 10 },
  modalCancelText: { fontSize: 15, color: '#666' },
  modalConfirm: { backgroundColor: '#1a73e8', borderRadius: 8, paddingVertical: 10, paddingHorizontal: 20 },
  modalConfirmText: { fontSize: 15, color: '#fff', fontWeight: '600' },
  actionMenuSheet: { backgroundColor: '#fff', borderRadius: 14, paddingVertical: 8, width: '100%', maxWidth: 340 },
  actionMenuTitle: { fontSize: 16, fontWeight: '700', color: '#1e293b', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 2 },
  actionMenuSubtitle: { fontSize: 13, color: '#64748b', paddingHorizontal: 20, paddingBottom: 8 },
  actionMenuDivider: { height: 1, backgroundColor: '#f0f0f0', marginVertical: 4 },
  actionMenuItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 20 },
  actionMenuIcon: { fontSize: 18, marginRight: 12, width: 24, textAlign: 'center' },
  actionMenuText: { fontSize: 15, color: '#334155', flex: 1 },
})
