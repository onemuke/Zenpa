import type { Tag } from '../data/model'

export function TagChoices({ tags, selected, onChange }: { tags: Tag[]; selected: string[]; onChange: (ids: string[]) => void }) {
  if (!tags.length) return null
  return <details className="bill-tags" open={selected.length ? true : undefined}>
    <summary>标签{selected.length ? ' · 已选 ' + selected.length : ''}</summary>
    <div className="tag-options" role="group" aria-label="标签">
      {tags.map(tag => <button type="button" className="tag-option" key={tag.id} aria-pressed={selected.includes(tag.id)}
        onClick={() => onChange(selected.includes(tag.id) ? selected.filter(id => id !== tag.id) : [...selected, tag.id])}>
        {tag.name}
      </button>)}
    </div>
  </details>
}
