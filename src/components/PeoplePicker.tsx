import { useEffect, useMemo, useRef, useState } from 'react'
import { getPersonDisplayName, type Person } from '../lib/people'

type PeoplePickerProps = {
  label: string
  people: Person[]
  selectedIds: string[]
  onChange: (ids: string[]) => void
}

export default function PeoplePicker({ label, people, selectedIds, onChange }: PeoplePickerProps) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const selectedPeople = useMemo(
    () => selectedIds.map((id) => people.find((person) => person.id === id)).filter((person): person is Person => Boolean(person)),
    [people, selectedIds],
  )
  const filteredPeople = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase()
    return people.filter((person) => !normalized || getPersonDisplayName(person).toLocaleLowerCase().includes(normalized))
  }, [people, query])

  useEffect(() => {
    if (!open) return
    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', handleOutsidePointerDown)
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown)
  }, [open])

  const togglePerson = (id: string) => {
    onChange(selectedIds.includes(id) ? selectedIds.filter((selectedId) => selectedId !== id) : [...selectedIds, id])
  }

  return (
    <div ref={rootRef} className="relative min-w-0">
      <label className="admin-label">
        {label}
        <input
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setOpen(true) }}
          className="admin-field"
          placeholder={'Search ' + label.toLocaleLowerCase() + '…'}
          aria-expanded={open}
          aria-controls={label.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-') + '-people-options'}
        />
      </label>
      {selectedPeople.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {selectedPeople.map((person) => (
            <span key={person.id} className="inline-flex max-w-full items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] py-1 pl-1 pr-2 text-xs text-[var(--text)]">
              {person.profile_poster_url
                ? <img src={person.profile_poster_url} alt="" className="h-7 w-7 rounded-full object-cover" />
                : <span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-full bg-[var(--page)] text-[var(--muted)]">♙</span>}
              <span className="max-w-40 truncate">{getPersonDisplayName(person)}</span>
              <button type="button" onClick={() => togglePerson(person.id)} className="ml-1 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--page)] hover:text-[var(--text)]" aria-label={'Remove ' + getPersonDisplayName(person)}>×</button>
            </span>
          ))}
        </div>
      )}
      {open && (
        <div id={label.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-') + '-people-options'} role="listbox" aria-label={label + ' choices'} aria-multiselectable="true" className="absolute left-0 right-0 top-full z-40 mt-2 max-h-64 overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2 shadow-2xl">
          {filteredPeople.length === 0
            ? <p className="px-3 py-3 text-sm text-[var(--muted)]">No matching people. Add this person in the Actors & Directors section first.</p>
            : filteredPeople.map((person) => {
              const selected = selectedIds.includes(person.id)
              return (
                <button
                  key={person.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => togglePerson(person.id)}
                  className={selected ? 'flex w-full items-center gap-3 rounded-lg border border-[var(--accent)] bg-[var(--page)] p-2 text-left' : 'flex w-full items-center gap-3 rounded-lg border border-transparent p-2 text-left transition hover:border-[var(--line)] hover:bg-[var(--page)]'}
                >
                  {person.profile_poster_url
                    ? <img src={person.profile_poster_url} alt="" loading="lazy" className="h-12 w-9 shrink-0 rounded-md border border-[var(--line)] object-cover" />
                    : <span aria-hidden="true" className="grid h-12 w-9 shrink-0 place-items-center rounded-md border border-[var(--line)] bg-[var(--page)] text-[var(--muted)]">♙</span>}
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--text)]">{getPersonDisplayName(person)}</span>
                  <span className="shrink-0 text-xs font-semibold text-[var(--accent)]">{selected ? 'Added' : 'Add'}</span>
                </button>
              )
            })}
        </div>
      )}
      <p className="mt-2 text-xs text-[var(--muted)]">{selectedPeople.length} selected · Select multiple names to build the list.</p>
    </div>
  )
}
