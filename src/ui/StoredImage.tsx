import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react'
import { compressBillImage, imageHash } from '../data/image'
import { imageRepository } from '../data/repository'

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
  const [entered, setEntered] = useState(false)
  const [source, setSource] = useState<{ id: string; url: string }>()
  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      setEntered(true)
    }, { rootMargin: '160px' })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (!entered) return
    let active = true
    let url: string | undefined
    void imageRepository.get(imageId).then(blob => {
      if (!active || !blob) return
      url = URL.createObjectURL(blob)
      setSource({ id: imageId, url })
    })
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
      setSource(undefined)
    }
  }, [imageId, entered])
  return <img {...props} ref={ref} src={source?.id === imageId ? source.url : undefined} />
}
