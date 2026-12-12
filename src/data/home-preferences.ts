export const homeModuleLabels = { cashflow: '月度收支', assets: '资产概览', shortcuts: '快捷入口' } as const
export type HomeModule = keyof typeof homeModuleLabels

export interface HomePreferences {
  order: HomeModule[]
  hidden: HomeModule[]
  statsPeriod: 'current' | 'previous'
}

const modules = Object.keys(homeModuleLabels) as HomeModule[]

export const defaultHome: HomePreferences = {
  order: modules, hidden: [], statsPeriod: 'current',
}

export function isHomePreferences(value: unknown): value is HomePreferences {
  if (value === null || typeof value !== 'object') return false
  const { hidden, order, statsPeriod } = value as Record<string, unknown>
  const validModules = (items: unknown): items is HomeModule[] =>
    Array.isArray(items) && items.every(item => modules.includes(item)) && new Set(items).size === items.length
  return validModules(order) && order.length === modules.length && validModules(hidden)
    && (statsPeriod === 'current' || statsPeriod === 'previous')
}
