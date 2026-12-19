import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info'
import { useState } from 'react'
import type { IconProps } from '@phosphor-icons/react'
import { ArrowDownIcon } from '@phosphor-icons/react/dist/csr/ArrowDown'
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { ArrowUpIcon } from '@phosphor-icons/react/dist/csr/ArrowUp'
import { ArrowsClockwiseIcon } from '@phosphor-icons/react/dist/csr/ArrowsClockwise'
import { BellSimpleIcon } from '@phosphor-icons/react/dist/csr/BellSimple'
import { BookOpenIcon } from '@phosphor-icons/react/dist/csr/BookOpen'
import { BookmarkIcon } from '@phosphor-icons/react/dist/csr/Bookmark'
import { BookmarkSimpleIcon } from '@phosphor-icons/react/dist/csr/BookmarkSimple'
import { CalendarBlankIcon } from '@phosphor-icons/react/dist/csr/CalendarBlank'
import { CalendarCheckIcon } from '@phosphor-icons/react/dist/csr/CalendarCheck'
import { CameraIcon } from '@phosphor-icons/react/dist/csr/Camera'
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft'
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight'
import { ChartLineUpIcon } from '@phosphor-icons/react/dist/csr/ChartLineUp'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { CheckCircleIcon } from '@phosphor-icons/react/dist/csr/CheckCircle'
import { DatabaseIcon } from '@phosphor-icons/react/dist/csr/Database'
import { DotsThreeIcon } from '@phosphor-icons/react/dist/csr/DotsThree'
import { DownloadSimpleIcon } from '@phosphor-icons/react/dist/csr/DownloadSimple'
import { EyeIcon } from '@phosphor-icons/react/dist/csr/Eye'
import { EyeSlashIcon } from '@phosphor-icons/react/dist/csr/EyeSlash'
import { FadersHorizontalIcon } from '@phosphor-icons/react/dist/csr/FadersHorizontal'
import { FileCsvIcon } from '@phosphor-icons/react/dist/csr/FileCsv'
import { GameControllerIcon } from '@phosphor-icons/react/dist/csr/GameController'
import { GaugeIcon } from '@phosphor-icons/react/dist/csr/Gauge'
import { ImageIcon } from '@phosphor-icons/react/dist/csr/Image'
import { LightningIcon } from '@phosphor-icons/react/dist/csr/Lightning'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { PauseIcon } from '@phosphor-icons/react/dist/csr/Pause'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { PlayIcon } from '@phosphor-icons/react/dist/csr/Play'
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus'
import { ProhibitIcon } from '@phosphor-icons/react/dist/csr/Prohibit'
import { PushPinIcon } from '@phosphor-icons/react/dist/csr/PushPin'
import { ReceiptIcon } from '@phosphor-icons/react/dist/csr/Receipt'
import { RepeatIcon } from '@phosphor-icons/react/dist/csr/Repeat'
import { SlidersHorizontalIcon } from '@phosphor-icons/react/dist/csr/SlidersHorizontal'
import { SquaresFourIcon } from '@phosphor-icons/react/dist/csr/SquaresFour'
import { TrashIcon } from '@phosphor-icons/react/dist/csr/Trash'
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple'
import { XIcon } from '@phosphor-icons/react/dist/csr/X'
import { categoryIconFallback, iconCatalog, iconColors, iconGroups, iconKeys, resolveIcon } from '../data/icon-catalog'
import type { IconAppearance, IconColor, IconGroup, RecordIconId } from '../data/icon-catalog'
import type { BillType, Category } from '../data/model'
import { OptionField } from './OptionPicker'

// 与 SquaresFour(bold) 保持同粗细、同圆角：左上/右上/左下三格保留，右下格位改为斜放小铅笔避免角标遮挡。
function CategoriesManageIcon({ size = 20, weight: _weight, ...props }: GlyphProps & { weight?: string }) {
  return <svg width={size} height={size} viewBox="0 0 256 256" fill="currentColor" {...props}>
    <path d="M100,36H56A20,20,0,0,0,36,56v44a20,20,0,0,0,20,20h44a20,20,0,0,0,20-20V56A20,20,0,0,0,100,36ZM96,96H60V60H96ZM200,36H156a20,20,0,0,0-20,20v44a20,20,0,0,0,20,20h44a20,20,0,0,0,20-20V56A20,20,0,0,0,200,36Zm-4,60H160V60h36Zm-96,40H56a20,20,0,0,0-20,20v44a20,20,0,0,0,20,20h44a20,20,0,0,0,20-20V156A20,20,0,0,0,100,136Zm-4,60H60V160H96Z" />
    <path d="M142,218 L150,186 L202,134 L226,158 L174,210 Z M150,186 L174,210 M178,158 L202,182"
      fill="none" stroke="currentColor" strokeWidth="20" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

const functions = {
  'arrow-left': ArrowLeftIcon,
  'arrow-down': ArrowDownIcon,
  'arrow-up': ArrowUpIcon,
  'calendar': CalendarBlankIcon,
  'calendar-clock': CalendarCheckIcon,
  'gauge': GaugeIcon,
  'plus': PlusIcon,
  'receipt': ReceiptIcon,
  'repeat': RepeatIcon,
  'search': MagnifyingGlassIcon,
  'settings': SlidersHorizontalIcon,
  'filter': FadersHorizontalIcon,
  'chart': ChartLineUpIcon,
  'game': GameControllerIcon,
  'caret-down': CaretDownIcon,
  'caret-left': CaretLeftIcon,
  'caret-right': CaretRightIcon,
  'close': XIcon,
  'check': CheckIcon,
  'check-circle': CheckCircleIcon,
  'info': InfoIcon,
  'bell': BellSimpleIcon,
  'book': BookOpenIcon,
  'pause': PauseIcon,
  'play': PlayIcon,
  'edit': PencilSimpleIcon,
  'image': ImageIcon,
  'camera': CameraIcon,
  'lightning': LightningIcon,
  'delete': TrashIcon,
  'upload': UploadSimpleIcon,
  'download': DownloadSimpleIcon,
  'csv': FileCsvIcon,
  'database': DatabaseIcon,
  'categories': SquaresFourIcon,
  'categories-manage': CategoriesManageIcon,
  'bookmark': BookmarkIcon,
  'bookmark-add': BookmarkSimpleIcon,
  'pin': PushPinIcon,
  'show': EyeIcon,
  'hide': EyeSlashIcon,
  'flip': ArrowsClockwiseIcon,
  'prohibit': ProhibitIcon,
  'more': DotsThreeIcon,
} as const

const customIcons = import.meta.glob<string>('../assets/icons/*.{png,webp,svg}', { eager: true, import: 'default' })
const features = {
  statements: 'receipt',
  statistics: 'chart',
  budgets: 'gauge',
  calendar: 'calendar',
} as const

type FunctionIcon = keyof typeof functions
type GlyphProps = Pick<IconProps, 'size' | 'className' | 'style'>

export function Icon({ name, size = 20, active = false, ...props }: GlyphProps & { name: FunctionIcon; active?: boolean }) {
  const Glyph = functions[name]
  const weight = active ? 'fill' : 'bold'
  return <Glyph size={size} weight={weight} aria-hidden="true" focusable="false"
    data-icon={name} data-weight={weight} {...props} />
}

function customIcon(id: string) {
  const path = `../assets/icons/${id}`
  return customIcons[`${path}.png`] ?? customIcons[`${path}.webp`] ?? customIcons[`${path}.svg`]
}

export function FeatureIcon({ name, size = 20, glyph = false }: { name: keyof typeof features; size?: number; glyph?: boolean }) {
  const asset = !glyph && customIcon('feature-' + name)
  if (asset) return <img className="feature-icon-image" width={size} height={size} src={asset}
    alt="" aria-hidden="true" draggable={false} data-icon={'feature-' + name} />
  return <Icon name={features[name]} size={size} />
}

export function RecordIcon({ name, size = 20 }: { name?: string; size?: number; active?: boolean }) {
  const { id } = resolveIcon({ icon: name })
  return <img className="record-icon-image" width={size} height={size} src={customIcon(id)}
    alt="" aria-hidden="true" draggable={false} data-icon={id} />
}

export function IconBadge({ appearance, fallback, size = 20, className = 'record-icon', active }: {
  appearance?: IconAppearance; fallback?: RecordIconId; size?: number; className?: string; active?: boolean
}) {
  const { id, palette, color } = resolveIcon(appearance, fallback)
  const hasCustom = !!customIcon(id)
  return <span className={className + ' icon-badge'} data-tone={color} data-custom={hasCustom || undefined}
    style={{ color: palette.ink, backgroundColor: hasCustom ? undefined : palette.tint }}>
    <RecordIcon name={id} size={size} active={active} />
  </span>
}

export function CategoryBadge({ category, type, ...props }: {
  category?: Category; type?: BillType; size?: number; className?: string; active?: boolean
}) {
  return <IconBadge appearance={category} fallback={categoryIconFallback(category?.type ?? type)} {...props} />
}

export function IconPicker({ value, onChange, color, tabs, brandFirst }: { brandFirst?: boolean; tabs?: boolean; value: string; onChange: (value: RecordIconId) => void; color?: IconColor }) {
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState<IconGroup | 'all'>('all')
  const terms = search.normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean)
  const choices = iconKeys.filter(id => {
    const [label, kind, , keywords] = iconCatalog[id]
    const text = [label, keywords, id].join(' ')
    return (group === 'all' || group === kind) && terms.every(term => text.includes(term))
  })
  return <div className="icon-selection">
    <div className="icon-selection-filters">
      <label className="search-field">
        <Icon name="search" size={17} />
        <input type="search" aria-label="搜索图标" placeholder="搜索图标" value={search}
          onChange={event => setSearch(event.currentTarget.value)} />
      </label>
      {tabs ? <div className="icon-group-tabs" role="group" aria-label="图标分组">
        {(['all', ...(brandFirst ? ['brand', ...Object.keys(iconGroups).filter(k => k !== 'brand')] : Object.keys(iconGroups))] as (IconGroup | 'all')[]).map(key =>
          <button key={key} type="button" aria-pressed={group === key} onClick={() => setGroup(key)}>
            {key === 'all' ? '全部' : iconGroups[key]}
          </button>)}
      </div> : <OptionField title="图标分组" aria-label="图标分组" className="icon-group-select" columns={2} value={group}
        options={[{ value: 'all', label: '全部' }, ...(Object.keys(iconGroups) as IconGroup[]).map(key => ({ value: key, label: iconGroups[key] }))]}
        onChange={next => setGroup(next as IconGroup | 'all')} />}
    </div>
    {choices.length ? <div className="icon-picker" role="group" aria-label="可选图标">
      {choices.map(id => {
        const { label, palette } = resolveIcon({ icon: id, color: id === value ? color : undefined })
        return <button type="button" key={id} aria-label={label} title={label} aria-pressed={id === value}
          style={tabs ? undefined : { color: palette.ink }} onClick={() => onChange(id)}>
          <RecordIcon name={id} size={22} active={id === value} />
          <small>{label}</small>
        </button>
      })}
    </div> : <p className="quiet-row" role="status">没有匹配的图标</p>}
  </div>
}

export function AppearancePicker({ value, color, onIcon, onColor }: {
  value: string; color?: IconColor; onIcon: (icon: RecordIconId) => void; onColor: (color: IconColor | undefined) => void
}) {
  const preview = resolveIcon({ icon: value, color })
  return <div className="appearance-picker">
    <div className="icon-preview" role="status">
      <IconBadge className="record-icon" appearance={{ icon: value, color }} size={24} />
      <span><strong>图标预览</strong><small>{preview.label} · {preview.palette.label}</small></span>
    </div>
    <IconPicker value={value} onChange={onIcon} color={color} />
    <div className="icon-color-picker" role="group" aria-label="主题色">
      <button type="button" className="icon-color-auto" aria-pressed={color === undefined} onClick={() => onColor(undefined)}>默认色</button>
      {(Object.keys(iconColors) as IconColor[]).map(tone => {
        const palette = iconColors[tone]
        return <button type="button" key={tone} title={palette.label} aria-label={palette.label}
          style={{ backgroundColor: palette.tint, color: palette.ink }} aria-pressed={color === tone} onClick={() => onColor(tone)}>
          {color === tone ? <Icon name="check-circle" size={19} active /> : <span className="color-dot" />}
        </button>
      })}
    </div>
  </div>
}
