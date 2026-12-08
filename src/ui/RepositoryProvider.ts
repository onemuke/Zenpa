import { createContext, useContext } from 'react'
import type { repositoryForBook } from '../data/repository'

export const RepositoryContext = createContext<ReturnType<typeof repositoryForBook> | null>(null)

export function useRepository() {
  const repository = useContext(RepositoryContext)
  if (!repository) throw new Error('尚未打开账本')
  return repository
}
