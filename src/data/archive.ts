import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { createBackup, parseBackup } from './backup'
import { imageHash, referencedImages } from './image'
import type { WorkspaceBackup } from './model'

export interface BackupFiles {
  data: WorkspaceBackup
  images: Map<string, Blob>
}

export const imagePath = (id: string) => 'images/' + id + '.webp'

export async function createZip({ data, images }: BackupFiles) {
  const files: Record<string, Uint8Array> = { 'backup.json': strToU8(createBackup(data)) }
  for (const id of referencedImages(data)) {
    const blob = images.get(id)
    if (!blob) throw new Error('备份缺少图片')
    files[imagePath(id)] = new Uint8Array(await blob.arrayBuffer())
  }
  return new Blob([zipSync(files, { level: 0 })], { type: 'application/zip' })
}

export async function readBackupFiles(json: string, read: (path: string) => Promise<Blob>): Promise<BackupFiles & { exportedAt: string }> {
  const { data, exportedAt } = parseBackup(json)
  const images = new Map<string, Blob>()
  for (const id of referencedImages(data)) {
    const blob = await read(imagePath(id))
    if (await imageHash(blob) !== id) throw new Error('备份图片已损坏')
    images.set(id, blob)
  }
  return { data, images, exportedAt }
}

export async function readZip(file: Blob) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let files
  try {
    files = unzipSync(bytes, { filter: entry =>
      entry.name === 'backup.json' || /^images\/[a-f0-9]{32}\.webp$/.test(entry.name) })
  } catch { throw new Error('请选择有效的钱波 ZIP 备份') }
  if (!files['backup.json']) throw new Error('备份缺少账本数据')
  return readBackupFiles(strFromU8(files['backup.json']), async path => {
    if (!files[path]) throw new Error('备份缺少图片')
    return new Blob([files[path]], { type: 'image/webp' })
  })
}
