import { useMemo } from 'react'
import { AnimatePresence, m, useIsPresent } from 'motion/react'
import { money } from '../data/format'
import type { Currency } from '../data/model'
import { motionEase, motionTime, useAnimationPreference } from './animation'

export function AnimatedMoney({ amount, currency, className }: { amount: bigint | number; currency?: Currency; className?: string }) {
  const { reduced } = useAnimationPreference()
  const value = money(amount, currency)
  return <strong className={className} data-amount={value}>
    {reduced ? value : <span className="money-change">
      <AnimatePresence initial={false}><MoneyDigits key={value} value={value} /></AnimatePresence>
    </span>}
  </strong>
}

function MoneyDigits({ value }: { value: string }) {
  const present = useIsPresent()
  return <m.span aria-hidden={!present || undefined} initial={{ opacity: 0, y: '35%' }} animate={{ opacity: 1, y: 0 }}
    exit={{ opacity: 0, y: '-30%', transition: { duration: motionTime.micro, ease: motionEase } }}
    transition={{ duration: motionTime.data, ease: motionEase }}>{value}</m.span>
}

export function useChartMotion() {
  const { reduced } = useAnimationPreference()
  return {
    isAnimationActive: !reduced,
    animationDuration: reduced ? 0 : motionTime.data * 1000,
    animationBegin: 0,
    animationEasing: 'ease-out' as const,
  }
}

// The chart sees a new dataset when the plotted values change, including after a month switch.
export function useChartSeries<T extends Record<string, string | number>>(rows: T[]): T[] {
  const serialized = JSON.stringify(rows)
  return useMemo(() => JSON.parse(serialized) as T[], [serialized])
}
