import { useId, type ReactNode } from 'react'
import { domMax, LayoutGroup, LazyMotion, m } from 'motion/react'
import { motionSpring, useAnimationPreference } from './animation'

// 共享布局动画仅用于分段选择器，随使用它的页面一起加载。
export function TabLayout({ id, children }: { id: string; children: ReactNode }) {
  return <LazyMotion features={domMax} strict><LayoutGroup id={id}>{children}</LayoutGroup></LazyMotion>
}

export function SwitchTabs<T extends string>({ label, options, value, onChange }: {
  label: string; options: Record<T, ReactNode>; value: T; onChange: (key: T) => void
}) {
  const { reduced } = useAnimationPreference()
  const id = useId()
  return <TabLayout id={id}><div className="segmented switch-tabs" role="group" aria-label={label}>
    {(Object.keys(options) as T[]).map(key => <button type="button" key={key}
      aria-pressed={key === value} onClick={() => onChange(key)}>
      {key === value && <m.span className="switch-tab-active" aria-hidden="true"
        layoutId={reduced ? undefined : 'active-view'} transition={motionSpring} />}
      {options[key]}
    </button>)}
  </div></TabLayout>
}
