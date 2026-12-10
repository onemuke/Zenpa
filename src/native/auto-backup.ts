import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { createBackup } from '../data/backup'
import { localDate, validDate } from '../data/format'
import { workspaceRepository } from '../data/repository'

const directory = Directory.Documents
const folder = 'Bookie'
const backupKey = 'bookie:auto-backup'
const backupEvent = 'bookie:auto-backup-status'
type BackupState = { day?: string; digest?: string; at?: number; failed?: boolean }

function readState(): BackupState {
  try { return JSON.parse(localStorage.getItem(backupKey) ?? '{}') ?? {} } catch { return {} }
}
let state = readState()
let pending = Promise.resolve(true)
export const getAutoBackupState = () => state
export function observeAutoBackup(change: () => void) {
  window.addEventListener(backupEvent, change)
  return () => window.removeEventListener(backupEvent, change)
}
function updateState(value: BackupState) {
  state = value
  try { localStorage.setItem(backupKey, JSON.stringify(state)) } catch { /* Keep the current session state. */ }
  window.dispatchEvent(new Event(backupEvent))
}

export function writeAutoBackup(manual = false) {
  if (!Capacitor.isNativePlatform()) return Promise.resolve(false)
  pending = pending.then(async () => {
    const permission = await Filesystem.checkPermissions()
    const allowed = permission.publicStorage === 'granted' ||
      (manual && (await Filesystem.requestPermissions()).publicStorage === 'granted')
    if (!allowed) throw new Error('Storage permission')
    const day = localDate()
    const snapshot = await workspaceRepository.createWorkspaceBackup()
    const checksum = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(snapshot))))
    const digest = Array.from(checksum, byte => byte.toString(16).padStart(2, '0')).join('')
    const path = folder + '/bookie-backup-' + day + '.json'
    const exists = state.day === day && state.digest === digest && await Filesystem.stat({ path, directory })
      .then(() => true).catch(() => false)
    if (!exists) {
      const temporary = path + '.tmp'
      try {
        await Filesystem.writeFile({ path: temporary, data: createBackup(snapshot), directory, encoding: Encoding.UTF8, recursive: true })
        await Filesystem.rename({ from: temporary, to: path, directory })
      } catch (error) {
        await Filesystem.deleteFile({ path: temporary, directory }).catch(() => {})
        throw error
      }
      updateState({ day, digest, at: Date.now() })
    }
    if (!exists || state.failed) {
      const { files } = await Filesystem.readdir({ path: folder, directory })
      const backups = files.filter(file => file.type === 'file' && /^bookie-backup-\d{4}-\d{2}-\d{2}\.json$/.test(file.name)
        && validDate(file.name.slice(14, 24))).map(file => file.name).sort().reverse()
      for (const file of backups.slice(3)) await Filesystem.deleteFile({ path: folder + '/' + file, directory })
      if (state.failed) updateState({ ...state, failed: false })
    }
    return true
  }).catch(() => {
    updateState({ ...state, failed: true })
    return false
  })
  return pending
}
