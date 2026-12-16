import { imagePath, readBackupFiles } from '../data/archive'
import { writeBinary } from './file-export'
import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { createBackup, readBackup } from '../data/backup'
import { referencedImages } from '../data/image'
import { localDate, validDate } from '../data/format'
import { workspaceRepository } from '../data/repository'

const directory = Directory.Documents
const folder = 'Zenpa'
const backupKey = 'zenpa:auto-backup'
const backupEvent = 'zenpa:auto-backup-status'
type BackupState = { day?: string; filename?: string; digest?: string; at?: number; failed?: boolean }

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

export interface AutoBackupFile {
  name: string
  day: string
  size?: number
}

const backupName = /^zenpa-backup-\d{4}-\d{2}-\d{2}(?:-\d+)?\.json$/

async function backupFiles() {
  const { files } = await Filesystem.readdir({ path: folder, directory })
  return files
    .filter(file => file.type === 'file' && backupName.test(file.name) && validDate(file.name.slice(13, 23)))
    .map(file => ({ name: file.name, day: file.name.slice(13, 23), size: file.size, mtime: file.mtime }))
    .sort((a, b) => b.day.localeCompare(a.day) || b.mtime - a.mtime ||
      Number(b.name === state.filename) - Number(a.name === state.filename))
}

export async function listAutoBackups(): Promise<AutoBackupFile[]> {
  if (!Capacitor.isNativePlatform()) return []
  try {
    return (await backupFiles()).slice(0, 3)
  } catch {
    return []
  }
}

export async function readAutoBackupFile(name: string) {
  const { data } = await Filesystem.readFile({ path: folder + '/' + name, directory, encoding: Encoding.UTF8 })
  return readBackupFiles(typeof data === 'string' ? data : await data.text(), async path => {
    const file = await Filesystem.readFile({ path: folder + '/' + path, directory })
    if (typeof file.data !== 'string') return file.data
    const bytes = Uint8Array.from(atob(file.data), char => char.charCodeAt(0))
    return new Blob([bytes], { type: 'image/webp' })
  })
}

export function writeAutoBackup(manual = false) {
  if (!Capacitor.isNativePlatform()) return Promise.resolve(false)
  pending = pending.then(async () => {
    const permission = await Filesystem.checkPermissions()
    const allowed = permission.publicStorage === 'granted' ||
      (manual && (await Filesystem.requestPermissions()).publicStorage === 'granted')
    if (!allowed) throw new Error('Storage permission')
    const day = localDate()
    const existing = new Set<string>()
    const listing = await Filesystem.readdir({ directory, path: folder + '/images' }).catch(() => undefined)
    for (const file of listing?.files ?? []) {
      if (file.type === 'file' && /^[a-f0-9]{32}\.webp$/.test(file.name)) existing.add(file.name.slice(0, 32))
    }
    const { data: snapshot, images } = await workspaceRepository.backupFiles(existing)
    const checksum = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(snapshot))))
    const digest = Array.from(checksum, byte => byte.toString(16).padStart(2, '0')).join('')
    const previous = state.filename && backupName.test(state.filename) ? state.filename : undefined
    const exists = !manual && previous && state.digest === digest && await Filesystem.stat({
      path: folder + '/' + previous, directory,
    }).then(() => true).catch(() => false)
    for (const [id, blob] of images) await writeBinary(folder + '/' + imagePath(id), blob)
    let currentFilename = previous
    if (!exists) {
      const serialized = createBackup(snapshot)
      let filename = state.day === day && previous ? previous : 'zenpa-backup-' + day + '.json'
      const path = folder + '/' + filename
      const temporary = path + '.tmp'
      try {
        await Filesystem.writeFile({ path: temporary, data: serialized, directory, encoding: Encoding.UTF8, recursive: true })
        await Filesystem.rename({ from: temporary, to: path, directory })
      } catch {
        await Filesystem.deleteFile({ path: temporary, directory }).catch(() => {})
        // 重装后，旧安装创建的同名文件可能无法覆盖。
        filename = 'zenpa-backup-' + day + '-' + String(Date.now()).slice(-4) + '.json'
        await Filesystem.writeFile({ path: folder + '/' + filename, data: serialized, directory, encoding: Encoding.UTF8, recursive: true })
      }
      currentFilename = filename
      updateState({ day, filename, digest, at: Date.now() })
    }
    if (!exists || state.failed) {
      const files = await backupFiles()
      const kept = files.slice(0, 3)
      for (const file of files.slice(3)) {
        await Filesystem.deleteFile({ path: folder + '/' + file.name, directory }).catch(() => {})
      }
      if (existing.size) {
        const retained = new Set<string>(referencedImages(snapshot))
        let allReadable = true
        for (const file of kept) {
          if (file.name === currentFilename) continue
          try {
            const { data } = await Filesystem.readFile({ path: folder + '/' + file.name, directory, encoding: Encoding.UTF8 })
            const parsed = readBackup(typeof data === 'string' ? data : await data.text())
            for (const id of referencedImages(parsed)) retained.add(id)
          } catch {
            allReadable = false
            break
          }
        }
        if (allReadable) {
          for (const id of existing) {
            if (!retained.has(id)) {
              await Filesystem.deleteFile({ path: folder + '/' + imagePath(id), directory }).catch(() => {})
            }
          }
        }
      }
      if (state.failed) updateState({ ...state, failed: false })
    }
    return true
  }).catch(() => {
    updateState({ ...state, failed: true })
    return false
  })
  return pending
}
