import { Capacitor, registerPlugin } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'

const nativeExport = registerPlugin<{
  shareFile(options: { filename: string; cached: boolean; mime: string; title: string }): Promise<{ filename: string }>
}>('NativeExport')

// Capacitor 的二进制写入使用 Base64 分块，避免整个 ZIP 同时跨桥。
export async function writeBinary(path: string, blob: Blob, directory = Directory.Documents) {
  const chunk = 768 * 1024
  const temporary = path + '.tmp'
  try {
    for (let offset = 0; offset < blob.size; offset += chunk) {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve((reader.result as string).split(',')[1])
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob.slice(offset, offset + chunk))
      })
      const options = { path: temporary, directory, data }
      if (offset === 0) await Filesystem.writeFile({ ...options, recursive: true })
      else await Filesystem.appendFile(options)
    }
    await Filesystem.rename({ from: temporary, to: path, directory })
  } catch (error) {
    await Filesystem.deleteFile({ path: temporary, directory }).catch(() => {})
    throw error
  }
}

export function exportTextFile(filename: string, content: string, mime: string, title: string) {
  return exportBinaryFile(filename, new Blob([content], { type: mime }), title)
}

export async function exportBinaryFile(filename: string, blob: Blob, title: string): Promise<string> {
  if (!Capacitor.isNativePlatform()) {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.download = filename
    link.href = url
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    return '已开始下载 ' + filename
  }

  let cached = false
  try {
    await writeBinary('Zenpa/' + filename, blob)
  } catch {
    await writeBinary('exports/' + filename, blob, Directory.Cache)
    cached = true
  }
  try {
    await nativeExport.shareFile({ filename, cached, mime: blob.type.split(';')[0], title })
    return cached ? '已拉起系统分享' : '已拉起分享，并同步存至 Documents/Zenpa/'
  } catch (error) {
    if (!cached) return '已保存至 Documents/Zenpa/' + filename
    throw error
  }
}
