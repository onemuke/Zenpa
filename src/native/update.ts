import { APP_VERSION } from '../data/model'

export type UpdateSource =
  | { kind: 'manifest'; url: string }
  | { kind: 'github'; repo: string }

export interface ReleaseUpdate {
  version: string
  notes: string
  pageUrl: string
  downloadUrl: string
  publishedAt?: string
}

export type UpdateCheckResult =
  | { status: 'available'; update: ReleaseUpdate }
  | { status: 'latest' }
  | { status: 'error'; message: string }

export const UPDATE_REPO = 'onemuke/Zenpa'
export const UPDATE_SOURCES: readonly UpdateSource[] = [
  // 后续接入自有域名直连源时，可在首位添加：
  // { kind: 'manifest', url: 'https://zenpa.example.com/latest.json' },
  { kind: 'github', repo: UPDATE_REPO },
]

const checkedAtKey = 'zenpa:update-checked-at'
const dismissedKey = 'zenpa:update-dismissed'
const autoCheckIntervalMs = 24 * 60 * 60 * 1000
const requestTimeoutMs = 8000

interface ParsedVersion {
  core: [number, number, number]
  pre: Array<number | string>
}

function normalizeVersion(raw: string) {
  return raw.trim().replace(/^v/i, '').split('+')[0]
}

function parseVersion(raw: string): ParsedVersion | null {
  const cleaned = normalizeVersion(raw)
  const match = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?$/.exec(cleaned)
  if (!match) return null
  const core: [number, number, number] = [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)]
  const pre = match[4]
    ? match[4].split('.').map(part => (/^\d+$/.test(part) ? Number(part) : part.toLowerCase()))
    : []
  return { core, pre }
}

/** 返回正数表示 a > b，0 表示相等，负数表示 a < b。 */
export function compareVersions(a: string, b: string) {
  const left = parseVersion(a)
  const right = parseVersion(b)
  if (!left || !right) return normalizeVersion(a).localeCompare(normalizeVersion(b), undefined, { numeric: true })
  for (let i = 0; i < 3; i += 1) {
    if (left.core[i] !== right.core[i]) return left.core[i] - right.core[i]
  }
  if (left.pre.length === 0 && right.pre.length === 0) return 0
  if (left.pre.length === 0) return 1
  if (right.pre.length === 0) return -1
  const length = Math.max(left.pre.length, right.pre.length)
  for (let i = 0; i < length; i += 1) {
    const l = left.pre[i]
    const r = right.pre[i]
    if (l === undefined) return -1
    if (r === undefined) return 1
    if (l === r) continue
    if (typeof l === 'number' && typeof r === 'number') return l - r
    if (typeof l === 'number') return -1
    if (typeof r === 'number') return 1
    return l.localeCompare(r)
  }
  return 0
}

function cleanNotes(raw: unknown) {
  if (typeof raw !== 'string') return ''
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim()
}

function safeHttpsUrl(raw: unknown) {
  if (typeof raw !== 'string') return ''
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'https:' ? parsed.href : ''
  } catch {
    return ''
  }
}

async function fetchJson(url: string, headers: Record<string, string>) {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), requestTimeoutMs)
  try {
    const response = await fetch(url, { headers, cache: 'no-store', signal: controller.signal })
    return response
  } finally {
    window.clearTimeout(timer)
  }
}

async function querySource(source: UpdateSource): Promise<ReleaseUpdate | 'none'> {
  if (source.kind === 'manifest') {
    const response = await fetchJson(source.url, { Accept: 'application/json' })
    if (response.status === 404) return 'none'
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const payload = await response.json() as Record<string, unknown>
    const version = typeof payload.version === 'string' ? normalizeVersion(payload.version) : ''
    const downloadUrl = safeHttpsUrl(payload.downloadUrl)
    const pageUrl = safeHttpsUrl(payload.pageUrl) || downloadUrl
    if (!version || !pageUrl) throw new Error('无效的更新清单')
    return {
      version,
      notes: cleanNotes(payload.notes),
      pageUrl,
      downloadUrl: downloadUrl || pageUrl,
      publishedAt: typeof payload.publishedAt === 'string' ? payload.publishedAt : undefined,
    }
  }

  const response = await fetchJson(`https://api.github.com/repos/${source.repo}/releases/latest`, {
    Accept: 'application/vnd.github+json',
  })
  if (response.status === 404) return 'none'
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const payload = await response.json() as {
    tag_name?: unknown
    name?: unknown
    body?: unknown
    html_url?: unknown
    published_at?: unknown
    assets?: Array<{ name?: unknown; browser_download_url?: unknown }>
  }
  const version = normalizeVersion(typeof payload.tag_name === 'string' ? payload.tag_name : typeof payload.name === 'string' ? payload.name : '')
  const pageUrl = safeHttpsUrl(payload.html_url) || `https://github.com/${source.repo}/releases`
  if (!version) throw new Error('无效的发布版本')
  const apkAsset = Array.isArray(payload.assets)
    ? payload.assets.find(item => typeof item?.name === 'string' && item.name.toLowerCase().endsWith('.apk') && safeHttpsUrl(item.browser_download_url))
    : undefined
  const downloadUrl = apkAsset ? safeHttpsUrl(apkAsset.browser_download_url) : pageUrl
  return {
    version,
    notes: cleanNotes(payload.body),
    pageUrl,
    downloadUrl: downloadUrl || pageUrl,
    publishedAt: typeof payload.published_at === 'string' ? payload.published_at : undefined,
  }
}

function readCheckedAt() {
  try { return Number(localStorage.getItem(checkedAtKey) ?? 0) } catch { return 0 }
}

function writeCheckedAt(timestamp: number) {
  try { localStorage.setItem(checkedAtKey, String(timestamp)) } catch { /* ignore */ }
}

export function dismissedUpdateVersion() {
  try { return localStorage.getItem(dismissedKey) ?? '' } catch { return '' }
}

export function dismissUpdateVersion(version: string) {
  try { localStorage.setItem(dismissedKey, normalizeVersion(version)) } catch { /* ignore */ }
}

export function shouldAutoCheckUpdate(now = Date.now()) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false
  return now - readCheckedAt() >= autoCheckIntervalMs
}

export async function checkForUpdate(options: { sources?: readonly UpdateSource[]; currentVersion?: string } = {}): Promise<UpdateCheckResult> {
  const sources = options.sources ?? UPDATE_SOURCES
  const currentVersion = options.currentVersion ?? APP_VERSION
  let lastError = ''

  for (const source of sources) {
    try {
      const release = await querySource(source)
      writeCheckedAt(Date.now())
      if (release === 'none') return { status: 'latest' }
      if (compareVersions(release.version, currentVersion) > 0) {
        return { status: 'available', update: release }
      }
      return { status: 'latest' }
    } catch (cause) {
      lastError = cause instanceof Error ? cause.message : '网络请求失败'
    }
  }

  return { status: 'error', message: lastError || '暂时无法连接更新服务' }
}

export function openUpdateUrl(url: string) {
  const target = safeHttpsUrl(url)
  if (!target) return
  const link = document.createElement('a')
  link.href = target
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  document.body.appendChild(link)
  link.click()
  link.remove()
}
