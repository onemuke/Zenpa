import { useState } from 'react'
import { Sheet } from './controls'
import { Icon } from './icons'
import { StoredImage } from './StoredImage'

export function BillImagePreview({ imageId, close, remove }: {
  imageId: string; close: () => void; remove?: () => void
}) {
  const [zoomed, setZoomed] = useState(false)
  return <Sheet title="图片备注" close={close}>
    <div className="sheet-scroll bill-image-preview">
      <button type="button" aria-label={zoomed ? '缩小图片' : '放大图片'} aria-pressed={zoomed}
        onClick={() => setZoomed(value => !value)}>
        <StoredImage imageId={imageId} alt="账单备注图片" draggable={false} />
      </button>
    </div>
    {remove && <footer className="sheet-footer">
      <button className="secondary-button danger-text" type="button" onClick={remove}>
        <Icon name="delete" size={18} />删除图片
      </button>
    </footer>}
  </Sheet>
}
