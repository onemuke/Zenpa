import { useEffect, useMemo, useState } from 'react'
import { entryNoteHistory, suggestEntryNotes, type CategoryNoteSummary, type TemplateUsage } from '../data/quick-entry'
import type { Bill, Template } from '../data/model'
import { useRepository } from './RepositoryProvider'

const emptyBills: Bill[] = []

export function useBillsInRange(start: string, end: string, enabled = true, fallback?: Bill[]) {
  const repository = useRepository()
  const [state, setState] = useState<{ key: string; bills: Bill[] }>()
  const key = start + '\0' + end

  useEffect(() => {
    if (!enabled) return
    let active = true
    const sub = repository.observeBillsInRange(
      start,
      end,
      bills => { if (active) setState({ key, bills }) },
      () => {},
    )
    return () => { active = false; sub.unsubscribe() }
  }, [repository, start, end, key, enabled])

  if (!enabled) return fallback ?? emptyBills
  return state?.key === key ? state.bills : fallback ?? emptyBills
}

export function useBillsByCategory(categoryId: string | undefined, start = '', end = '\uffff', enabled = true) {
  const repository = useRepository()
  const [state, setState] = useState<{ key: string; bills: Bill[] }>()
  const key = (categoryId ?? '') + '\0' + start + '\0' + end

  useEffect(() => {
    if (!enabled || !categoryId) return
    let active = true
    const sub = repository.observeBillsByCategory(
      categoryId,
      start,
      end,
      bills => { if (active) setState({ key, bills }) },
      () => {},
    )
    return () => { active = false; sub.unsubscribe() }
  }, [repository, categoryId, start, end, key, enabled])

  if (!enabled || !categoryId) return emptyBills
  return state?.key === key ? state.bills : emptyBills
}

export function useBillsByIds(ids: readonly string[], enabled = true) {
  const repository = useRepository()
  const stableKey = useMemo(() => [...new Set(ids.filter(Boolean))].sort().join('\0'), [ids])
  const [state, setState] = useState<{ key: string; map: Map<string, Bill> }>(() => ({ key: '', map: new Map() }))

  useEffect(() => {
    if (!enabled || !stableKey) return
    let active = true
    const list = stableKey.split('\0')
    const sub = repository.observeBillsByIds(
      list,
      bills => {
        if (active) setState({ key: stableKey, map: new Map(bills.map(row => [row.id, row])) })
      },
      () => {},
    )
    return () => { active = false; sub.unsubscribe() }
  }, [repository, stableKey, enabled])

  return useMemo(() => (enabled && stableKey && state.key === stableKey ? state.map : new Map<string, Bill>()), [enabled, stableKey, state])
}

const emptyUsage: TemplateUsage = new Map()

export function useTemplateUsage(enabled: boolean) {
  const repository = useRepository()
  const [usage, setUsage] = useState(emptyUsage)
  useEffect(() => {
    if (!enabled) return
    let active = true
    const load = () => repository.readTemplateUsage().then(rows => {
      if (active) setUsage(new Map(rows))
    })
    void load()
    const unsubscribe = repository.subscribeChanges(load)
    return () => { active = false; unsubscribe() }
  }, [repository, enabled])
  return enabled ? usage : emptyUsage
}

export function useNoteSuggestions(enabled: boolean, note: string, templates: Template[], categoryId?: string, itemId?: string, bill?: Bill) {
  const repository = useRepository()
  const [summary, setSummary] = useState<{ categoryId: string; rows: CategoryNoteSummary[] }>()
  useEffect(() => {
    if (!enabled || !categoryId) return
    let active = true
    void repository.readCategoryNoteSummary(categoryId).then(rows => {
      if (active) setSummary({ categoryId, rows })
    })
    return () => { active = false }
  }, [repository, enabled, categoryId])
  const history = useMemo(() => enabled && categoryId && summary?.categoryId === categoryId
    ? entryNoteHistory(templates, summary.rows, categoryId, itemId, bill) : [],
  [enabled, categoryId, summary, templates, itemId, bill])
  return useMemo(() => suggestEntryNotes(history, note), [history, note])
}
