import { StoredImage } from './StoredImage'
import { useRef, useState, type CSSProperties } from 'react'
import type { CoverCrop } from '../data/model'
import { DialogPresence } from './animation'
import { Sheet } from './controls'

const center = { x: 0.5, y: 0.5, zoom: 1 }
const clamp = (value: number) => Math.max(0, Math.min(1, value))

export function coverStyle(crop = center) {
  const position = `${crop.x * 100}% ${crop.y * 100}%`
  return { '--cover-position': position, '--cover-zoom': crop.zoom } as CSSProperties
}

type Cover = { imageId?: string; coverCrop?: CoverCrop }

export function useCoverEditor(initial: Cover, kind: 'gear' | 'subscription') {
  const [cover, setCover] = useState(initial)
  const [pending, setPending] = useState<Cover>()
  const close = () => setPending(undefined)
  return {
    ...cover,
    replaceImage: (imageId?: string) => setCover({ imageId }),
    adjust: (imageId: string) => setPending(imageId === cover.imageId ? cover : { imageId }),
    editor: <DialogPresence>{pending?.imageId && <CropSheet key="crop" src={pending.imageId}
      initial={pending.coverCrop} kind={kind} close={close} save={coverCrop => {
        setCover({ imageId: pending.imageId, coverCrop })
        close()
      }} />}</DialogPresence>,
  }
}

function CropSheet({ src, initial, kind, close, save }: {
  src: string; initial?: CoverCrop; kind: 'gear' | 'subscription'; close: () => void; save: (crop?: CoverCrop) => void
}) {
  const [crop, setCrop] = useState(initial ?? center)
  const drag = useRef<{ id: number; left: number; top: number; start: CoverCrop } | null>(null)
  return <Sheet title="拖动调整封面" close={close}>
    <div className="sheet-scroll cover-editor">
      <div className="cover-frame" data-kind={kind}
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          drag.current = { id: event.pointerId, left: event.clientX, top: event.clientY, start: crop }
        }}
        onLostPointerCapture={event => { if (drag.current?.id === event.pointerId) drag.current = null }}
        onPointerMove={event => {
          const origin = drag.current
          if (origin?.id !== event.pointerId) return
          const img = event.currentTarget.querySelector('img')!
          if (!img.naturalWidth) return
          const { clientWidth: w, clientHeight: h, naturalWidth: iw, naturalHeight: ih } = img
          const scale = Math.max(w / iw, h / ih) * origin.start.zoom
          // 位置按超出取景框的距离归一化，卡片尺寸变化时仍能贴齐边缘。
          const dx = iw * scale - w
          const dy = ih * scale - h
          setCrop({
            x: dx > 0.01 ? clamp(origin.start.x - (event.clientX - origin.left) / dx) : origin.start.x,
            y: dy > 0.01 ? clamp(origin.start.y - (event.clientY - origin.top) / dy) : origin.start.y,
            zoom: origin.start.zoom,
          })
        }}>
        <StoredImage className="binder-cover" imageId={src} style={coverStyle(crop)} alt="封面预览" draggable={false} />
      </div>
      <label>缩放<input type="range" min="1" max="4" step="0.01" value={crop.zoom}
        onChange={event => setCrop({ ...crop, zoom: event.currentTarget.valueAsNumber })} /></label>
    </div>
    <footer className="sheet-footer">
      <button type="button" className="secondary-button" onClick={() => setCrop(center)}>重置</button>
      <button type="button" className="primary-button" onClick={() => save(crop.x === .5 && crop.y === .5 && crop.zoom === 1 ? undefined : crop)}>使用封面</button>
    </footer>
  </Sheet>
}
