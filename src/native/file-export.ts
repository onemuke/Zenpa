import { Capacitor, registerPlugin } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'

const nativeExport = registerPlugin<{
  shareFile(options: { filename: string; content: string; mime: string; title: string }): Promise<{ filename: string }>
}>('NativeExport')

function browserDownload(filename: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const link = document.createElement('a')
  link.download = filename
  link.href = url
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function exportTextFile(filename: string, content: string, mime: string, title: string): Promise<string> {
  if (!Capacitor.isNativePlatform()) {
    browserDownload(filename, content, mime)
    return '已开始下载 ' + filename
  }

  // 同时尝试在 Documents/Zenpa/ 留存一份，再拉起 Android 系统分享/保存面板。
  let savedLocal = false
  try {
    await Filesystem.writeFile({
      path: 'Zenpa/' + filename,
      data: content,
      directory: Directory.Documents,
      encoding: Encoding.UTF8,
      recursive: true,
    })
    savedLocal = true
  } catch {
    // 公共目录不可写时继续拉起系统分享，不阻塞导出。
  }

  try {
    await nativeExport.shareFile({ filename, content, mime: mime.split(';')[0], title })
    return savedLocal ? '已拉起分享，并同步存至 Documents/Zenpa/' : '已拉起系统分享'
  } catch (error) {
    if (savedLocal) return '已保存至 Documents/Zenpa/' + filename
    throw error
  }
}
