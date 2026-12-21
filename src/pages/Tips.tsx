import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import ledgerSticker from '../assets/nav/ledger.svg'
import subscriptionSticker from '../assets/nav/subscriptions.svg'
import gearSticker from '../assets/nav/gear.svg'
import profileSticker from '../assets/nav/profile.svg'
import type { RecordIconId } from '../data/icon-catalog'
import { triggerFeedback } from '../native/feedback'
import { SubHeader } from '../ui/controls'
import { Icon, IconBadge, RecordIcon as StickerIcon } from '../ui/icons'
import { RecordIcon, Spark, SwitchTabs } from '../ui/p4'

const navMiniTabs = [
  { id: 'ledger', label: '明细', icon: ledgerSticker },
  { id: 'subscriptions', label: '契约', icon: subscriptionSticker },
  { id: 'gear', label: '装备', icon: gearSticker },
  { id: 'profile', label: '我的', icon: profileSticker },
] as const

/* ======================== 记账技巧 ======================== */

function LongPressEntryDemo() {
  const [pressing, setPressing] = useState(false)
  const [open, setOpen] = useState(false)
  const [feedback, setFeedback] = useState<string>('按住中间「记账」不放试试')
  const timer = useRef<number | undefined>(undefined)
  const triggered = useRef(false)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  function stopPress() {
    window.clearTimeout(timer.current)
    timer.current = undefined
    setPressing(false)
  }

  function startPress(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return
    event.preventDefault()
    triggered.current = false
    setPressing(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      triggered.current = true
      setPressing(false)
      setOpen(true)
      triggerFeedback('select')
      setFeedback('点下方模板体验闪电与铅笔的区别')
    }, 320)
  }

  function releasePress() {
    const held = triggered.current
    stopPress()
    if (!held) {
      triggerFeedback('key')
      if (open) {
        setOpen(false)
        setFeedback('按住中间「记账」不放试试')
      } else {
        setFeedback('别马上松手，按住 0.3 秒就会弹出')
      }
    }
  }

  return (
    <div className="tip-demo tip-demo-nav">
      <div className="tip-nav-popup" data-open={open || undefined}>
        {open ? (
          <div className="tip-template-tray">
            <div className="tip-template-tray-head">
              <strong>模板速记</strong>
              <button type="button" className="tip-mini-reset" onClick={() => { setOpen(false); setFeedback('按住中间「记账」不放试试') }}>
                收起
              </button>
            </div>
            <div className="editor-template-list tip-template-list">
              <button type="button" data-type="expense"
                onClick={() => { triggerFeedback('select'); setFeedback('闪电模板：一点直接入账 −¥18') }}>
                <IconBadge appearance={{ icon: 'coffee' }} className="editor-template-icon" size={24} />
                <strong>冰美式</strong>
                <span className="editor-template-price">
                  <b>−¥18</b>
                  <Icon name="lightning" active size={14} />
                </span>
              </button>
              <button type="button" data-type="expense"
                onClick={() => { triggerFeedback('select'); setFeedback('铅笔模板：预填分类与金额，等你微调') }}>
                <IconBadge appearance={{ icon: 'noodles' }} className="editor-template-icon" size={24} />
                <strong>午饭</strong>
                <span className="editor-template-price">
                  <b>−¥25</b>
                  <Icon name="edit" size={14} />
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="tip-status-pill" role="status">{feedback}</div>
        )}
      </div>

      <div className="tip-bottom-nav" aria-label="底部导航栏演示">
        {navMiniTabs.slice(0, 2).map(tab => (
          <span key={tab.id} className="tip-nav-tab" aria-hidden="true">
            <img src={tab.icon} alt="" draggable={false} />
            <span>{tab.label}</span>
          </span>
        ))}
        <button
          type="button"
          className="tip-nav-entry"
          data-pressing={pressing ? '' : undefined}
          aria-label="按住记账键体验弹出模板速记"
          onPointerDown={startPress}
          onPointerUp={releasePress}
          onPointerCancel={stopPress}
          onPointerLeave={stopPress}
          onContextMenu={event => event.preventDefault()}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              triggerFeedback('select')
              setOpen(value => !value)
              setFeedback('点下方模板体验闪电与铅笔的区别')
            }
          }}>
          <svg className="entry-charge" viewBox="0 0 76 76" aria-hidden="true">
            <circle cx="38" cy="38" r="34" pathLength="1" />
          </svg>
          <RecordIcon />
          <span className="nav-entry-label">记账</span>
        </button>
        {navMiniTabs.slice(2).map(tab => (
          <span key={tab.id} className="tip-nav-tab" aria-hidden="true">
            <img src={tab.icon} alt="" draggable={false} />
            <span>{tab.label}</span>
          </span>
        ))}
      </div>
      {open && <div className="tip-status-pill tip-status-dark" role="status">{feedback}</div>}
    </div>
  )
}

const swipeActionWidth = 104

function SwipeBillDemo() {
  const [open, setOpen] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [dragShift, setDragShift] = useState(0)
  const [repeats, setRepeats] = useState(0)
  const [deleted, setDeleted] = useState(false)
  const [feedback, setFeedback] = useState('向左滑这行账单，或轻点展开按钮')
  const pointer = useRef<{ id: number; x: number; y: number; offset: number; shift: number; locked: boolean }>(undefined)
  const suppress = useRef(false)

  const shift = dragging ? dragShift : open ? -swipeActionWidth : 0
  const progress = Math.min(1, Math.max(0, -shift / swipeActionWidth))

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || deleted) return
    suppress.current = false
    const current = open ? -swipeActionWidth : 0
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, offset: current, shift: current, locked: false }
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current
    if (!start || start.id !== event.pointerId) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (!start.locked) {
      if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) { pointer.current = undefined; return }
      if (Math.abs(dx) <= 10 || Math.abs(dx) < Math.abs(dy) * 1.2 || (dx > 0 && !open)) return
      start.locked = true
      suppress.current = true
      event.currentTarget.setPointerCapture(event.pointerId)
      setDragging(true)
      if (!open) triggerFeedback('select')
    }
    start.shift = Math.min(0, Math.max(-swipeActionWidth, start.offset + dx))
    setDragShift(start.shift)
  }

  function onPointerFinish(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current
    pointer.current = undefined
    if (!start?.locked) return
    setDragging(false)
    const shouldOpen = event.type === 'pointerup' && start.shift <= -swipeActionWidth / 3
    setOpen(shouldOpen)
    setFeedback(shouldOpen ? '点黄色 +1 再记一笔，或点红色删除' : '向左滑这行账单，或轻点展开按钮')
  }

  return (
    <div className="tip-demo tip-demo-bill">
      <div className="tip-day-card">
        <div className="tip-day-head">
          <span>12月20日 <small>今天</small></span>
          <b>支 ¥{18 * (1 + repeats)}</b>
        </div>
        <div className="tip-day-body">
          {deleted ? (
            <div className="tip-deleted-row">
              <span>已删除「手冲冰美式 −¥18」</span>
              <button type="button" className="tip-undo-btn" onClick={() => {
                triggerFeedback('select')
                setDeleted(false)
                setOpen(false)
                setFeedback('已撤销删除，账单回到列表')
              }}>撤销</button>
            </div>
          ) : (
            <div className="ledger-swipe tip-swipe-demo" data-swipe-open={open ? '' : undefined} data-dragging={dragging ? '' : undefined}>
              <div className="ledger-swipe-actions" style={{ '--swipe-progress': progress } as CSSProperties}>
                <button type="button" aria-label="再记一笔 手冲冰美式" onClick={() => {
                  triggerFeedback('select')
                  setOpen(false)
                  setRepeats(n => n + 1)
                  setFeedback('已按今天再记一笔「手冲冰美式 −¥18」')
                }}>
                  <span className="swipe-repeat-mark" aria-hidden="true"><span>+</span>1</span>
                </button>
                <button type="button" aria-label="删除 手冲冰美式" onClick={() => {
                  triggerFeedback('select')
                  setOpen(false)
                  setDeleted(true)
                  setFeedback('删除后会弹出撤销条，误删也不怕')
                }}>
                  <Icon name="delete" size={20} />
                </button>
              </div>
              <div
                className="record-row ledger-swipe-face tip-bill-face"
                data-type="expense"
                data-dragging={dragging ? '' : undefined}
                style={{ translate: `${shift}px 0` }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerFinish}
                onPointerCancel={onPointerFinish}
                onClick={() => {
                  if (suppress.current) { suppress.current = false; return }
                  triggerFeedback('select')
                  const next = !open
                  setOpen(next)
                  setFeedback(next ? '点黄色 +1 再记一笔，或点红色删除' : '向左滑这行账单，或轻点展开按钮')
                }}>
                <span className="ledger-row-category" aria-hidden="true">
                  <IconBadge appearance={{ icon: 'coffee' }} />
                </span>
                <span className="row-copy">
                  <span className="ledger-row-title">
                    <strong>手冲冰美式{repeats > 0 ? ` ×${repeats + 1}` : ''}</strong>
                  </span>
                  <small>餐饮</small>
                </span>
                <span className="row-money expense">
                  <bdi><span>−¥</span>18</bdi>
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className={`tip-status-pill ${repeats > 0 || deleted ? 'tip-status-dark' : ''}`} role="status">{feedback}</div>
    </div>
  )
}

const quickPrices = [22, 28, 35] as const

function SplitTapBillDemo() {
  const [zone, setZone] = useState<'none' | 'full' | 'amount'>('none')
  const [price, setPrice] = useState<number>(28)

  return (
    <div className="tip-demo tip-demo-bill">
      <div className="tip-day-card">
        <div className="record-row tip-split-face" data-zone={zone}>
          <button
            type="button"
            className="ledger-row-main tip-zone-left"
            aria-pressed={zone === 'full'}
            onClick={() => { triggerFeedback('select'); setZone('full') }}>
            <span className="ledger-row-category" aria-hidden="true">
              <IconBadge appearance={{ icon: 'noodles' }} />
            </span>
            <span className="row-copy">
              <span className="ledger-row-title"><strong>午饭</strong></span>
              <small>餐饮 · 牛肉面</small>
            </span>
          </button>
          <button
            type="button"
            className="row-money expense tip-zone-right"
            aria-pressed={zone === 'amount'}
            onClick={() => { triggerFeedback('select'); setZone('amount') }}>
            <bdi><span>−¥</span>{price}</bdi>
          </button>
        </div>
      </div>

      {zone === 'none' && (
        <div className="tip-status-pill" role="status">点左边「午饭」或右边「−¥{price}」试试</div>
      )}
      {zone === 'full' && (
        <div className="tip-result-box tip-result-full" role="status">
          <strong>进入「编辑账单」</strong>
          <span>可改分类、备注、图片、存模板或删除</span>
        </div>
      )}
      {zone === 'amount' && (
        <div className="tip-result-box tip-result-amount" role="status">
          <div className="tip-result-head">
            <strong>秒弹改金额面板</strong>
            <span>点个数字试试：</span>
          </div>
          <div className="tip-price-chips">
            {quickPrices.map(value => (
              <button
                key={value}
                type="button"
                aria-pressed={price === value}
                onClick={() => { triggerFeedback('key'); setPrice(value) }}>
                ¥{value}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

const tvMonths = [
  { ch: '10', label: '2026年10月', income: '6,800', expense: '2,140' },
  { ch: '11', label: '2026年11月', income: '7,200', expense: '2,890' },
  { ch: '12', label: '2026年12月', income: '8,500', expense: '1,620' },
] as const

function TvSwipeDemo() {
  const [index, setIndex] = useState(2)
  const [staticKey, setStaticKey] = useState(0)
  const [feedback, setFeedback] = useState('左右滑电视屏幕切月 · 点收入/支出看图表')
  const drag = useRef<{ id: number; x: number; y: number; swiped: boolean }>(undefined)
  const current = tvMonths[index]

  function switchTo(next: number) {
    const clamped = Math.max(0, Math.min(tvMonths.length - 1, next))
    if (clamped === index) return
    triggerFeedback('select')
    setIndex(clamped)
    setStaticKey(k => k + 1)
    setFeedback(`已切到 ${tvMonths[clamped].label}（主页顶下拉 / 底上拉也能切）`)
  }

  return (
    <div className="tip-demo tip-demo-tv">
      <div className="ledger-summary tip-tv-summary" style={{ '--channel': Number(current.ch) } as CSSProperties}>
        <div className="ledger-deck tip-tv-deck">
          <svg className="ledger-antennas tip-tv-antennas" viewBox="0 0 110 44" aria-hidden="true" focusable="false">
            <g fill="none" strokeLinecap="round">
              <path d="M53 37 22 13M62 37 87 6" stroke="var(--tv-edge)" strokeWidth="5" />
              <path d="M53 37 22 13M62 37 87 6" stroke="#92948a" strokeWidth="2.5" />
            </g>
            <path d="M44 44v-4q0-5 6-5h16q6 0 6 5v4Z" fill="var(--tv-back)" stroke="var(--tv-edge)" strokeWidth="2" />
            <g fill="var(--tv-shell)" stroke="var(--tv-edge)" strokeWidth="1.4">
              <circle cx="22" cy="13" r="3.5" />
              <circle cx="87" cy="6" r="3.5" />
            </g>
          </svg>
          <div
            className="ledger-screen tip-tv-screen"
            onPointerDown={event => {
              if (!event.isPrimary || event.button !== 0) return
              drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, swiped: false }
            }}
            onPointerMove={event => {
              const start = drag.current
              if (!start || start.id !== event.pointerId || start.swiped) return
              const dx = Math.abs(event.clientX - start.x)
              const dy = Math.abs(event.clientY - start.y)
              if (dy > 10 && dy > dx) drag.current = undefined
              else if (dx > 12 && dx > dy * 1.3) {
                start.swiped = true
                event.currentTarget.setPointerCapture(event.pointerId)
              }
            }}
            onPointerUp={event => {
              const start = drag.current
              drag.current = undefined
              if (!start || start.id !== event.pointerId || !start.swiped) return
              const dx = event.clientX - start.x
              if (Math.abs(dx) < 32) return
              switchTo(index + (dx > 0 ? -1 : 1))
            }}
            onPointerCancel={() => { drag.current = undefined }}
            onClickCapture={event => {
              if (drag.current?.swiped) event.stopPropagation()
            }}>
            <div className="ledger-screen-head tip-tv-head">
              <button
                type="button"
                className="ledger-month tip-tv-month-btn"
                aria-label="切换示例月份"
                onClick={() => switchTo((index + tvMonths.length - 1) % tvMonths.length)}>
                <span className="ledger-month-pill">
                  <span>{current.label}</span>
                  <Icon name="caret-down" size={11} />
                </span>
              </button>
              <span className="ledger-tuner" aria-hidden="true" />
              <div className="ledger-osd-meta" aria-hidden="true">
                <span className="ledger-osd-ch">CH.{current.ch}</span>
                <span className="ledger-osd-bars" />
              </div>
            </div>
            <div className="ledger-screen-split tip-tv-split">
              <button
                type="button"
                className="ledger-total ledger-total-income"
                onClick={() => { triggerFeedback('select'); setFeedback(`↗ 点「收入」直达 ${current.label} 收入统计图`) }}>
                <span className="ledger-total-label">收入</span>
                <span className="tip-tv-val">{current.income}</span>
              </button>
              <button
                type="button"
                className="ledger-total ledger-total-expense"
                onClick={() => { triggerFeedback('select'); setFeedback(`↗ 点「支出」直达 ${current.label} 支出统计图`) }}>
                <span className="ledger-total-label">支出</span>
                <span className="tip-tv-val">{current.expense}</span>
              </button>
            </div>
            <span className="ledger-screen-glare" aria-hidden="true" />
            <span className="ledger-screen-scanlines" aria-hidden="true" />
            {staticKey > 0 && <span key={staticKey} className="ledger-screen-static tip-tv-static" aria-hidden="true" />}
          </div>
        </div>
      </div>
      <div className={`tip-status-pill ${staticKey > 0 || feedback.startsWith('↗') ? 'tip-status-dark' : ''}`} role="status">
        {feedback}
      </div>
    </div>
  )
}

function SaveTemplateDemo() {
  const [saved, setSaved] = useState(false)

  return (
    <div className="tip-demo tip-demo-header">
      <div className="tip-editor-bar">
        <span className="editor-tool tip-tool-static" aria-hidden="true">
          <Icon name="arrow-left" size={20} />
        </span>
        <span className="editor-title tip-editor-title">编辑账单</span>
        <div className="editor-actions">
          <button
            type="button"
            className="editor-tool tip-bookmark-spot"
            data-saved={saved}
            aria-pressed={saved}
            aria-label={saved ? '已存为模板，点击重置' : '点击体验存为模板'}
            onClick={() => { triggerFeedback('select'); setSaved(value => !value) }}>
            <Icon name="bookmark-add" active={saved} size={21} />
            <Icon className="editor-tool-mark" name={saved ? 'check' : 'plus'} size={13} />
          </button>
          <span className="editor-tool danger-text tip-tool-static" aria-hidden="true">
            <Icon name="delete" size={20} />
          </span>
        </div>
      </div>
      <div className={`tip-status-pill ${saved ? 'tip-status-dark' : ''}`} role="status">
        {saved ? '已存为模板 · 下次长按「记账」直接用（再点重置）' : '点右上角带「+」的书签试试'}
      </div>
    </div>
  )
}

type ContextCase = 'gear' | 'sale' | 'contract'

const contextCases: Record<ContextCase, {
  label: string
  icon: RecordIconId
  amount: string
  tabClass: string
  tabIcon: 'plus' | 'game' | 'receipt'
  tabLabel: string
  linkedLabel: string
  linkedKind: 'purchase' | 'sale' | 'renew'
  hint: string
}> = {
  gear: {
    label: '数码',
    icon: 'phone',
    amount: '−¥1,299',
    tabClass: 'editor-tab-gear',
    tabIcon: 'plus',
    tabLabel: '加入装备库',
    linkedLabel: '装备 · 无线耳机',
    linkedKind: 'purchase',
    hint: '记支出同时入库，自动算日均成本，不重复记账',
  },
  sale: {
    label: '闲置回血',
    icon: 'resale',
    amount: '+¥680',
    tabClass: 'editor-tab-gear',
    tabIcon: 'game',
    tabLabel: '选择出售装备',
    linkedLabel: '出售 · 旧手机',
    linkedKind: 'sale',
    hint: '直接选旧装备标为已出售，净花费自动扣除回血',
  },
  contract: {
    label: '会员服务',
    icon: 'repeat',
    amount: '−¥15',
    tabClass: 'editor-tab-contract',
    tabIcon: 'receipt',
    tabLabel: '选择契约',
    linkedLabel: '契约 · 音乐会员',
    linkedKind: 'renew',
    hint: '对齐本期扣款；已记过的账单点开编辑也能补关联',
  },
}

function ContextualTabsDemo() {
  const [active, setActive] = useState<ContextCase>('gear')
  const [linked, setLinked] = useState(false)
  const item = contextCases[active]

  return (
    <div className="tip-demo tip-demo-context">
      <div className="tip-cat-picker" role="group" aria-label="选择示例分类">
        {(Object.keys(contextCases) as ContextCase[]).map(key => {
          const row = contextCases[key]
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active === key}
              onClick={() => { triggerFeedback('select'); setActive(key); setLinked(false) }}>
              <IconBadge appearance={{ icon: row.icon }} size={22} />
              <span>{row.label}</span>
            </button>
          )
        })}
      </div>

      <div className="tip-panel-peek">
        <div className="tip-tabs-row">
          {linked ? (
            <button
              type="button"
              className="editor-tab editor-tab-group tip-tab-btn"
              data-kind={item.linkedKind}
              onClick={() => { triggerFeedback('select'); setLinked(false) }}>
              <span className="editor-tab-main">
                <Icon name="check-circle" size={14} active />
                <span>{item.linkedLabel}</span>
              </span>
            </button>
          ) : (
            <button
              type="button"
              className={`editor-tab ${item.tabClass} tip-tab-btn`}
              onClick={() => { triggerFeedback('select'); setLinked(true) }}>
              <Icon name={item.tabIcon} size={14} />
              <span>{item.tabLabel}</span>
            </button>
          )}
        </div>
        <div className="tip-amount-bar">
          <span className="tip-amount-cat">
            <IconBadge appearance={{ icon: item.icon }} size={22} />
            <strong>{item.label}</strong>
          </span>
          <b data-income={active === 'sale' || undefined}>{item.amount}</b>
        </div>
      </div>

      <div className={`tip-status-pill ${linked ? 'tip-status-dark' : ''}`} role="status">
        {linked ? `已联动「${item.linkedLabel}」· 点页签可取消` : item.hint}
      </div>
    </div>
  )
}

/* ======================== 装备分类与玩法 ======================== */

type GearKindTab = 'computer' | 'hardware' | 'game' | 'vehicle'

const gearKindMeta: Record<GearKindTab, { label: string; icon: RecordIconId }> = {
  computer: { label: '组装电脑', icon: 'desktop' },
  hardware: { label: '电脑硬件', icon: 'cpu' },
  game: { label: '实体游戏', icon: 'cartridge' },
  vehicle: { label: '车辆', icon: 'car' },
}

function GearKindsDemo() {
  const [kind, setKind] = useState<GearKindTab>('computer')
  const [upgraded, setUpgraded] = useState(false)
  const [joinedPc, setJoinedPc] = useState(false)
  const [gameSold, setGameSold] = useState(false)

  return (
    <div className="tip-demo tip-demo-gear-kinds">
      <div className="tip-cat-picker tip-cat-picker-4" role="group" aria-label="选择装备特色分类">
        {(Object.keys(gearKindMeta) as GearKindTab[]).map(key => {
          const item = gearKindMeta[key]
          return (
            <button
              key={key}
              type="button"
              aria-pressed={kind === key}
              onClick={() => { triggerFeedback('select'); setKind(key) }}>
              <IconBadge appearance={{ icon: item.icon }} size={22} />
              <span>{item.label}</span>
            </button>
          )
        })}
      </div>

      {kind === 'computer' && (
        <div className="tip-gear-card">
          <div className="tip-gear-top">
            <IconBadge appearance={{ icon: 'desktop' }} size={28} />
            <div className="tip-gear-meta">
              <strong>主力台式机</strong>
              <small>在用 3 配件 · 历史 {upgraded ? '1' : '0'} 配件</small>
            </div>
            <div className="tip-gear-price">
              <small>当前配置价</small>
              <b>{upgraded ? '¥10,980' : '¥8,980'}</b>
            </div>
          </div>
          <div className="tip-gear-parts">
            <span className="tip-gear-part">
              <StickerIcon name="cpu" size={16} /> i5-14600K <b>¥1,980</b>
            </span>
            <span className="tip-gear-part" data-highlight={upgraded || undefined}>
              <StickerIcon name="gpu" size={16} /> {upgraded ? 'RTX 4080S' : 'RTX 4070'} <b>{upgraded ? '¥6,200' : '¥4,200'}</b>
            </span>
          </div>
          <div className="tip-gear-foot">
            <span className="tip-gear-note">
              {upgraded ? '旧 RTX 4070 已转入历史配件，整机总价自动重算' : '点右侧试试更换显卡，旧配件可保留或同步出售'}
            </span>
            <button type="button" className="tip-mini-action" onClick={() => { triggerFeedback('select'); setUpgraded(v => !v) }}>
              {upgraded ? '恢复原配' : '更换配件'}
            </button>
          </div>
        </div>
      )}

      {kind === 'hardware' && (
        <div className="tip-gear-card">
          <div className="tip-gear-top">
            <IconBadge appearance={{ icon: 'ram' }} size={28} />
            <div className="tip-gear-meta">
              <strong>32G DDR5 内存</strong>
              <small>{joinedPc ? '随整机 · 主力台式机' : '独立收藏 · 电脑硬件'}</small>
            </div>
            <div className="tip-gear-price">
              <small>购入价</small>
              <b>¥799</b>
            </div>
          </div>
          <div className="tip-gear-foot">
            <span className="tip-gear-note">
              {joinedPc ? '已归入「主力台式机」，总价合并统计不重复算' : '硬件既可单独收藏，也能随时塞进某台组装电脑'}
            </span>
            <button type="button" className="tip-mini-action" onClick={() => { triggerFeedback('select'); setJoinedPc(v => !v) }}>
              {joinedPc ? '移出整机' : '加入整机'}
            </button>
          </div>
        </div>
      )}

      {kind === 'game' && (
        <div className="tip-gear-card">
          <div className="tip-gear-top">
            <IconBadge appearance={{ icon: 'cartridge' }} size={28} />
            <div className="tip-gear-meta">
              <strong>塞尔达传说 · Switch</strong>
              <small>{gameSold ? '已出售 · 持有 30 天' : '实体卡带 · 持有 30 天'}</small>
            </div>
            <div className="tip-gear-price">
              <small>{gameSold ? '净花费' : '购入价'}</small>
              <b>{gameSold ? '¥60' : '¥340'}</b>
            </div>
          </div>
          <div className="tip-gear-foot">
            <span className="tip-gear-note">
              {gameSold ? '回血 +¥280 · 通关实际只花 ¥60（日均 ¥2.00）' : '记录所属平台与购入价，通关出二手立刻算净成本'}
            </span>
            <button type="button" className="tip-mini-action" onClick={() => { triggerFeedback('select'); setGameSold(v => !v) }}>
              {gameSold ? '撤销出售' : '通关回血'}
            </button>
          </div>
        </div>
      )}

      {kind === 'vehicle' && (
        <div className="tip-gear-card">
          <div className="tip-gear-top">
            <IconBadge appearance={{ icon: 'car' }} size={28} />
            <div className="tip-gear-meta">
              <strong>日常座驾</strong>
              <small>自动归集汽车分类支出</small>
            </div>
            <div className="tip-gear-price">
              <small>月均用车</small>
              <b>¥1,020</b>
            </div>
          </div>
          <div className="tip-gear-parts">
            <span className="tip-gear-part"><StickerIcon name="fuel" size={16} /> 加油 <b>¥480</b></span>
            <span className="tip-gear-part"><StickerIcon name="repair" size={16} /> 保养 <b>¥420</b></span>
            <span className="tip-gear-part"><StickerIcon name="parking" size={16} /> 停车 <b>¥120</b></span>
          </div>
          <div className="tip-gear-foot">
            <span className="tip-gear-note">平时记在「汽车」分类的加油、保养与停车费会自动算进养车成本，无需手动绑定</span>
          </div>
        </div>
      )}
    </div>
  )
}

function GearSellDemo() {
  const [sold, setSold] = useState(false)

  return (
    <div className="tip-demo tip-demo-sell">
      <div className="tip-gear-card" data-sold={sold || undefined}>
        <div className="tip-gear-top">
          <IconBadge appearance={{ icon: 'phone' }} size={28} />
          <div className="tip-gear-meta">
            <strong>旧款手机</strong>
            <small>持有 365 天 · 日均 {sold ? '¥7.12' : '¥13.70'}</small>
          </div>
          <div className="tip-gear-price">
            <small>{sold ? '净花费' : '购入价'}</small>
            <b>{sold ? '¥2,599' : '¥4,999'}</b>
          </div>
        </div>

        <div className="tip-sell-bar">
          {sold ? (
            <>
              <span className="tip-sold-stamp">已出售</span>
              <span className="tip-recover-pill">回血 +¥2,400</span>
            </>
          ) : (
            <span className="tip-gear-note">详情页底部点「出售」，可同步记一笔二手收入</span>
          )}
          <button
            type="button"
            className={sold ? 'tip-mini-action' : 'tip-mini-primary'}
            onClick={() => { triggerFeedback('select'); setSold(v => !v) }}>
            {sold ? '撤销出售' : '出售'}
          </button>
        </div>
      </div>

      <div className={`tip-status-pill ${sold ? 'tip-status-dark' : ''}`} role="status">
        {sold ? '已归入「历史装备」，收入账单与净花费同步算好' : '点右侧「出售」看看回血与日均成本变化'}
      </div>
    </div>
  )
}

function GearLinkBillDemo() {
  const [linked, setLinked] = useState(false)

  return (
    <div className="tip-demo tip-demo-sell">
      <div className="tip-gear-card">
        <div className="tip-gear-top">
          <IconBadge appearance={{ icon: 'headphones' }} size={28} />
          <div className="tip-gear-meta">
            <strong>降噪耳机</strong>
            <small>{linked ? '已关联 12/10 支出账单' : '新增装备 · 尚未关联账单'}</small>
          </div>
          <div className="tip-gear-price">
            <small>购入价</small>
            <b>{linked ? '¥1,299' : '待填写'}</b>
          </div>
        </div>
        <div className="tip-sell-bar">
          {linked ? (
            <span className="tip-linked-badge">
              <Icon name="check-circle" size={14} active />已关联购入账单
            </span>
          ) : (
            <span className="tip-gear-note">直接挑一笔已记过的数码支出，自动带入金额和日期</span>
          )}
          <button
            type="button"
            className={linked ? 'tip-mini-action' : 'tip-mini-primary'}
            onClick={() => { triggerFeedback('select'); setLinked(v => !v) }}>
            {linked ? '解除关联' : '关联购入账单'}
          </button>
        </div>
      </div>
      <div className={`tip-status-pill ${linked ? 'tip-status-dark' : ''}`} role="status">
        {linked ? '已自动同步 ¥1,299 与 12/10，不会重复多记一笔账' : '点右侧「关联购入账单」体验不重复算钱'}
      </div>
    </div>
  )
}

/* ======================== 契约简介与玩法 ======================== */

const demoContracts = [
  {
    id: 'music',
    tier: 'standard' as const,
    category: '会员服务',
    rank: 'RANK 3',
    icon: 'brand-netease' as RecordIconId,
    name: '音乐会员',
    price: '¥15',
    unit: '月',
    stamp: '12天后',
    payment: 'pending' as const,
    renewal: '1/02 续费',
  },
  {
    id: 'icloud',
    tier: 'gold' as const,
    category: '云服务',
    rank: 'RANK 8',
    icon: 'brand-apple' as RecordIconId,
    name: 'iCloud+ 200G',
    price: '¥21',
    unit: '月',
    stamp: '今日到期',
    payment: 'due' as const,
    renewal: '12/20 扣款',
  },
  {
    id: 'rent',
    tier: 'max' as const,
    category: '居住',
    rank: 'RANK MAX',
    icon: 'home' as RecordIconId,
    name: '月租房租',
    price: '¥3,200',
    unit: '月',
    stamp: '5天后',
    payment: 'pending' as const,
    renewal: '12/25 缴费',
  },
] as const

function ContractFanDemo() {
  const [index, setIndex] = useState(1)
  const [feedback, setFeedback] = useState('左右滑卡册或点侧卡切换 · 点正面卡看详情')
  const drag = useRef<{ id: number; x: number; y: number; horizontal: boolean }>(undefined)
  const suppress = useRef(false)

  function selectCard(target: number) {
    const clamped = Math.max(0, Math.min(demoContracts.length - 1, target))
    if (clamped === index) return
    triggerFeedback('card')
    setIndex(clamped)
    const row = demoContracts[clamped]
    setFeedback(`${row.name}（${row.rank}）· ${row.price}/${row.unit} · ${row.renewal}`)
  }

  return (
    <div className="tip-demo tip-demo-fan">
      <div
        className="subscription-fan tip-fan-stage"
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return
          suppress.current = false
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, horizontal: false }
        }}
        onPointerMove={event => {
          const start = drag.current
          if (!start || start.id !== event.pointerId || start.horizontal) return
          const dx = Math.abs(event.clientX - start.x)
          const dy = Math.abs(event.clientY - start.y)
          if (dy > 10 && dy > dx) drag.current = undefined
          else if (dx > 12 && dx > dy * 1.2) {
            start.horizontal = true
            suppress.current = true
            event.currentTarget.setPointerCapture(event.pointerId)
          }
        }}
        onPointerUp={event => {
          const start = drag.current
          drag.current = undefined
          if (!start || start.id !== event.pointerId || !start.horizontal) return
          const dx = event.clientX - start.x
          if (Math.abs(dx) < 28) return
          selectCard(index + (dx < 0 ? 1 : -1))
        }}
        onPointerCancel={() => { drag.current = undefined }}
        onClickCapture={event => {
          if (suppress.current) { suppress.current = false; event.stopPropagation() }
        }}>
        {demoContracts.map((card, i) => {
          const slot = i - index
          const style = {
            '--slot': slot,
            '--drag': '0px',
            '--tilt': (slot === 0 ? -2 : slot * 10) + 'deg',
            '--card-scale': slot === 0 ? 1 : .78,
            '--card-yaw': (slot * -12) + 'deg',
            '--card-glint': '0%',
          } as CSSProperties
          return (
            <button
              key={card.id}
              type="button"
              className="subscription-ticket tip-fan-ticket"
              data-slot={slot}
              data-tier={card.tier}
              style={style}
              aria-label={slot === 0 ? `查看 ${card.name} 详情` : `切换到 ${card.name}`}
              onClick={() => {
                if (slot !== 0) { selectCard(i); return }
                triggerFeedback('card')
                setFeedback(`打开「${card.name}」详情：可改实付价、看缴费记录或暂停`)
              }}>
              <span className="binder-tags">
                <span>{card.category}</span>
                <span className="binder-rank">{card.rank}</span>
              </span>
              <span className="tip-fan-art">
                <StickerIcon name={card.icon} size={46} />
                <span className="subscription-stamp" data-payment={card.payment}>{card.stamp}</span>
              </span>
              <span className="binder-name tip-fan-name">{card.name}</span>
              <span className="binder-price tip-fan-price">
                <strong>{card.price}</strong>
                <span>/{card.unit}</span>
              </span>
              <span className="binder-renewal tip-fan-renewal">
                <Icon name="calendar-clock" size={12} />{card.renewal}
              </span>
            </button>
          )
        })}
      </div>
      <div className="tip-status-pill" role="status">{feedback}</div>
    </div>
  )
}

function ContractPayDemo() {
  const [paid, setPaid] = useState(false)

  return (
    <div className="tip-demo tip-demo-contract-row">
      <div className="tip-contract-card">
        <div className="tip-contract-main">
          <IconBadge appearance={{ icon: 'brand-apple' }} size={26} />
          <div className="tip-gear-meta">
            <strong>iCloud+ 200G</strong>
            <small>{paid ? '下期扣款 · 1月20日' : '每月 20 日扣款 · ¥21'}</small>
          </div>
          <span className="subscription-stamp" data-payment={paid ? 'paid' : 'due'}>
            {paid ? '已扣' : '今日到期'}
          </span>
        </div>
        <div className="tip-contract-foot">
          <span className="tip-gear-note">
            {paid ? '已记入 12月20日 明细 −¥21，下期自动顺延' : '不会后台乱记账，确认扣款才写入明细'}
          </span>
          <button
            type="button"
            className={paid ? 'tip-mini-action' : 'tip-mini-primary'}
            onClick={() => { triggerFeedback('select'); setPaid(v => !v) }}>
            {paid ? '重置演示' : '确认扣款'}
          </button>
        </div>
      </div>
      <div className={`tip-status-pill ${paid ? 'tip-status-dark' : ''}`} role="status">
        {paid ? '实付涨价或外币换汇，确认时都能直接改价' : '点「确认扣款」体验入账与下期顺延'}
      </div>
    </div>
  )
}

function ContractHistoryLinkDemo() {
  const [linked, setLinked] = useState(false)

  return (
    <div className="tip-demo tip-demo-contract-row">
      <div className="tip-contract-card">
        <div className="tip-contract-main">
          <IconBadge appearance={{ icon: 'brand-netease' }} size={26} />
          <div className="tip-gear-meta">
            <strong>音乐会员 · 11月期</strong>
            <small>{linked ? '已关联 11/15 账单 −¥15 · RANK +1' : '未关联历史扣款账单'}</small>
          </div>
          <button
            type="button"
            className={linked ? 'tip-mini-action' : 'tip-mini-primary'}
            onClick={() => { triggerFeedback('select'); setLinked(v => !v) }}>
            {linked ? '已关联 ✓' : '关联旧账单'}
          </button>
        </div>
      </div>
      <div className={`tip-status-pill ${linked ? 'tip-status-dark' : ''}`} role="status">
        {linked ? '老账单直接补齐契约期次，不重复记账、累计花费更准' : '点「关联旧账单」试试把历史支出对齐到期次'}
      </div>
    </div>
  )
}

/* ======================== 页面组装 ======================== */

type TipTab = 'ledger' | 'gear' | 'contract'

const tabLabels: Record<TipTab, string> = {
  ledger: '记账',
  gear: '装备',
  contract: '契约',
}

const tabLeads: Record<TipTab, string> = {
  ledger: '藏得比较深的顺手操作，下面都能直接点滑试试',
  gear: '把大件数码、主机、游戏与车辆放进装备库，自动算持有日均与回血',
  contract: '统一管理会员、房租与周期扣款，到期提醒、先确认再入账',
}

type TipItem = {
  id: string
  where: string
  title: string
  copy: string
  Demo: () => React.JSX.Element
}

const tipsByTab: Record<TipTab, readonly TipItem[]> = {
  ledger: [
    {
      id: 'long-press',
      where: '底部导航栏',
      title: '长按「记账」弹出模板速记',
      copy: '按住底部凸起的「记账」不放，直接唤起模板；闪电一点入账，铅笔先预填等你改价。',
      Demo: LongPressEntryDemo,
    },
    {
      id: 'swipe-bill',
      where: '明细 · 账单行',
      title: '左滑账单 +1 再记或删除',
      copy: '向左滑开任意账单，点黄色 +1 按今天再记一笔同款，点红色垃圾桶可删并撤销。',
      Demo: SwipeBillDemo,
    },
    {
      id: 'quick-amount',
      where: '明细 · 账单行',
      title: '点右侧金额直接改数字',
      copy: '同一行藏着两个点击区：点左边打开完整编辑，直接点右边金额秒弹键盘改价。',
      Demo: SplitTapBillDemo,
    },
    {
      id: 'tv-swipe',
      where: '明细 · 顶部电视',
      title: '划电视切月，点数字看图表',
      copy: '在电视屏幕上左右滑动切换月份（页面顶下拉 / 底上拉也能切）；点收入或支出数字直达图表。',
      Demo: TvSwipeDemo,
    },
    {
      id: 'save-template',
      where: '编辑账单 · 右上角',
      title: '旧账单顺手存为模板',
      copy: '不用专门新建模板——点开任意已记账单，点右上角「书签+」图标即可保存。',
      Demo: SaveTemplateDemo,
    },
    {
      id: 'contextual-link',
      where: '记一笔 · 金额栏上方',
      title: '选对分类自动浮出装备与契约入口',
      copy: '选数码、闲置回血或会员分类时，金额栏上方会冒出联动页签，顺手入库或关联扣款期次。',
      Demo: ContextualTabsDemo,
    },
  ],
  gear: [
    {
      id: 'gear-kinds',
      where: '装备 · 特色分类',
      title: '组装电脑、硬件、游戏、车辆各有专属算法',
      copy: '这 4 类装备支持专属管理：整机可换配件、硬件可入整机、游戏看通关净成本、车辆自动汇总养车支出。',
      Demo: GearKindsDemo,
    },
    {
      id: 'gear-sell',
      where: '装备 · 详情页',
      title: '出售回血同步记收入，自动算净花费',
      copy: '出二手时在详情页点「出售」并同步记收入，净花费和日均成本自动扣除回血额，装备归档到「历史装备」。',
      Demo: GearSellDemo,
    },
    {
      id: 'gear-from-bill',
      where: '装备 · 新增 / 详情',
      title: '从已有支出直接入库，不重复记账',
      copy: '先记了账也没关系——新增装备时点「关联购入账单」，或编辑旧账单点「加入装备库」，金额日期自动对齐。',
      Demo: GearLinkBillDemo,
    },
  ],
  contract: [
    {
      id: 'contract-fan',
      where: '契约 · 总览',
      title: '会员、房租与周期扣款，划卡一眼看清',
      copy: '按月、按年或按固定天数续费的项目都能建成契约；左右滑扇形卡册切换，持续续费还会提升 RANK 等级。',
      Demo: ContractFanDemo,
    },
    {
      id: 'contract-pay',
      where: '契约 · 总览 / 日历',
      title: '到期提醒，点「确认扣款」才正式入账',
      copy: '临近扣款会在总览与日历高亮提醒，确认实付后自动生成明细账单并推算下期，避免乱记假账。',
      Demo: ContractPayDemo,
    },
    {
      id: 'contract-link',
      where: '契约 · 详情 → 缴费记录',
      title: '以前记过的账单，事后也能补关联到期次',
      copy: '建好契约后，进「缴费记录」把过去记过的支出账单关联上，既不重复记账，也能补齐累计花费与 RANK。',
      Demo: ContractHistoryLinkDemo,
    },
  ],
}

export function Tips({ back, backLabel = '明细', onRecord }: {
  back: () => void
  backLabel?: string
  onRecord?: () => void
}) {
  const [tab, setTab] = useState<TipTab>('ledger')
  const list = tipsByTab[tab]

  return (
    <div className="tips-page">
      <SubHeader title="使用技巧" back={back} backLabel={backLabel} />
      <SwitchTabs
        label="技巧分组"
        options={tabLabels}
        value={tab}
        onChange={next => { triggerFeedback('select'); setTab(next) }}
      />
      <p className="tips-lead">
        <Spark className="tips-lead-spark" />
        <span>{tabLeads[tab]}</span>
      </p>
      <div className="tips-list" key={tab}>
        {list.map(({ id, where, title, copy, Demo }, index) => (
          <article key={id} className="tip-card">
            <header className="tip-head">
              <span className="tip-index">{String(index + 1).padStart(2, '0')}</span>
              <div className="tip-head-copy">
                <span className="tip-where">{where}</span>
                <h2>{title}</h2>
              </div>
            </header>
            <p className="tip-copy">{copy}</p>
            <div className="tip-stage">
              <Demo />
            </div>
          </article>
        ))}
      </div>
      {onRecord && (
        <footer className="tips-footer">
          <button type="button" className="primary-button tips-record-btn" onClick={onRecord}>
            <Icon name="plus" size={19} />去记一笔
          </button>
        </footer>
      )}
    </div>
  )
}
