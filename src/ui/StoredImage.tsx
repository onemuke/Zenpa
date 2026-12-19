import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react'
import { compressBillImage, imageHash } from '../data/image'
import { imageRepository } from '../data/repository'

type CacheEntry = { url: string; refs: number; revokeTimer?: number }
const urlCache = new Map<string, CacheEntry>()
const inflight = new Map<string, Promise<string | undefined>>()
const REVOKE_GRACE_MS = 30_000

const observerCallbacks = new WeakMap<Element, () => void>()
let sharedObserver: IntersectionObserver | undefined

function getObserver() {
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue
        const cb = observerCallbacks.get(entry.target)
        if (cb) {
          observerCallbacks.delete(entry.target)
          sharedObserver?.unobserve(entry.target)
          cb()
        }
      }
    }, { rootMargin: '160px' })
  }
  return sharedObserver
}

function retainUrl(imageId: string): Promise<string | undefined> {
  const cached = urlCache.get(imageId)
  if (cached) {
    if (cached.revokeTimer !== undefined) {
      window.clearTimeout(cached.revokeTimer)
      cached.revokeTimer = undefined
    }
    cached.refs++
    return Promise.resolve(cached.url)
  }
  let pending = inflight.get(imageId)
  if (!pending) {
    pending = imageRepository.get(imageId).then(blob => {
      inflight.delete(imageId)
      if (!blob) return undefined
      const existing = urlCache.get(imageId)
      if (existing) return existing.url
      const url = URL.createObjectURL(blob)
      urlCache.set(imageId, { url, refs: 0 })
      return url
    }).catch(() => {
      inflight.delete(imageId)
      return undefined
    })
    inflight.set(imageId, pending)
  }
  return pending.then(url => {
    if (!url) return undefined
    const entry = urlCache.get(imageId)
    if (entry) {
      if (entry.revokeTimer !== undefined) {
        window.clearTimeout(entry.revokeTimer)
        entry.revokeTimer = undefined
      }
      entry.refs++
    }
    return url
  })
}

function releaseUrl(imageId: string) {
  const entry = urlCache.get(imageId)
  if (!entry) return
  entry.refs = Math.max(0, entry.refs - 1)
  if (entry.refs === 0 && entry.revokeTimer === undefined) {
    entry.revokeTimer = window.setTimeout(() => {
      const current = urlCache.get(imageId)
      if (current && current.refs === 0) {
        URL.revokeObjectURL(current.url)
        urlCache.delete(imageId)
      }
    }, REVOKE_GRACE_MS)
  }
}

export function useImagePicker() {
  const owner = useRef(new Map<string, Blob>())
  useEffect(() => imageRepository.registerDrafts(owner.current), [])
  return async (file: File) => {
    const blob = await compressBillImage(file)
    const id = await imageHash(blob)
    owner.current.set(id, blob)
    return id
  }
}

export function StoredImage({ imageId, ...props }: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & { imageId: string }) {
  const ref = useRef<HTMLImageElement>(null)
  const [entered, setEntered] = useState(() => urlCache.has(imageId))
  const [source, setSource] = useState<{ id: string; url: string }>(() => {
    const cached = urlCache.get(imageId)
    return cached ? { id: imageId, url: cached.url } : { id: '', url: '' }
  })

  useEffect(() => {
    if (entered) return
    const node = ref.current
    if (!node) return
    const observer = getObserver()
    observerCallbacks.set(node, () => setEntered(true))
    observer.observe(node)
    return () => {
      observerCallbacks.delete(node)
      observer.unobserve(node)
    }
  }, [entered])

  useEffect(() => {
    if (!entered) return
    let active = true
    let retained = false
    void retainUrl(imageId).then(url => {
      if (!url) return
      if (!active) {
        releaseUrl(imageId)
        return
      }
      retained = true
      setSource({ id: imageId, url })
    })
    return () => {
      active = false
      if (retained) releaseUrl(imageId)
    }
  }, [imageId, entered])

  return <img {...props} ref={ref} decoding="async" loading="lazy" src={source.id === imageId ? source.url : undefined} />
}
