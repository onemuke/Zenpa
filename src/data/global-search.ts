import { parseAmount } from './format'

export function searchKey(value: string) {
  return value.normalize('NFKC').trim().toLowerCase()
}

export function parseSearchTerms(query: string) {
  return searchKey(query).replace(/−/g, '-').replace(/([+¥-])\s+(?=[¥\d])/g, '$1')
    .replace(/(\d)\s+元/g, '$1元').split(/\s+/).filter(Boolean).map(text => {
      const numeric = text.replace(/^([+-]?)¥/, '$1').replace(/元$/, '').replaceAll(',', '')
      const sign = numeric.startsWith('-') ? 'expense' as const : numeric.startsWith('+') ? 'income' as const : undefined
      return { text, sign, amount: parseAmount(numeric.replace(/^[+-]/, '')), currency: /[¥元]/.test(text) }
    })
}
