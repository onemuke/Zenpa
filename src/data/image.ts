import type { WorkspaceBackup } from './model'

const maxFileSize = 20 * 1024 * 1024
const maxSide = 960
const longImageMaxSide = 1920

export async function compressBillImage(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('请选择图片文件')
  if (file.size > maxFileSize) throw new Error('图片不能超过 20 MB')

  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const { naturalWidth: width, naturalHeight: height } = image
    const longest = Math.max(width, height)
    // 长小票和支付截图需要保留更多像素，放大后才能看清明细。
    const limit = longest >= 2 * Math.min(width, height) ? longImageMaxSide : maxSide
    const scale = Math.min(1, limit / longest)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error()
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob?.type === 'image/webp') resolve(blob)
        else reject()
      }, 'image/webp', 0.72)
    })
  } catch {
    throw new Error('无法读取这张图片')
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function imageHash(blob: Blob) {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return Array.from(new Uint8Array(digest, 0, 16), byte => byte.toString(16).padStart(2, '0')).join('')
}

export function referencedImages(data: WorkspaceBackup) {
  const ids = new Set<string>()
  for (const book of data.books) {
    for (const rows of [book.data.bills, book.data.gear, book.data.subscriptions]) {
      for (const row of rows) if (row.imageId) ids.add(row.imageId)
    }
  }
  return ids
}
