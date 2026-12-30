import AnimatedCount from './AnimatedCount'
import { translateAdminText } from '../lib/adminI18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getPersonDisplayName, type Person, type PersonRole } from '../lib/people'

type PeoplePickerProps = {
  label: string
  people: Person[]
  selectedIds: string[]
  onChange: (ids: string[]) => void
  role?: PersonRole
  columns?: 1 | 2
  onQuickAdd?: (name: string, role: PersonRole) => Promise<Person>
}

export default function PeoplePicker({ label, people, selectedIds, onChange, role, columns = 2, onQuickAdd }: PeoplePickerProps) {
  const pickerId = role ?? 'people'
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [quickAddOpen, setQuickAddOpen] = useState(false)
  const [quickAddName, setQuickAddName] = useState('')
  const [quickAddBusy, setQuickAddBusy] = useState(false)
  const [quickAddError, setQuickAddError] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const selectedPeople = useMemo(
    () => selectedIds.map((id) => people.find((person) => person.id === id)).filter((person): person is Person => Boolean(person)),
    [people, selectedIds],
  )
  const filteredPeople = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase()
    return people
      .filter((person) => !normalized || getPersonDisplayName(person).toLocaleLowerCase().includes(normalized))
      .sort((a, b) => (Date.parse(b.created_at ?? '') || 0) - (Date.parse(a.created_at ?? '') || 0) || getPersonDisplayName(a).localeCompare(getPersonDisplayName(b)))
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
    setQuery('')
    setOpen(false)
  }

  const addPersonQuickly = async () => {
    if (!onQuickAdd || !role || !quickAddName.trim() || quickAddBusy) return
    setQuickAddBusy(true)
    setQuickAddError('')
    try {
      const person = await onQuickAdd(quickAddName, role)
      onChange(selectedIds.includes(person.id) ? selectedIds : [...selectedIds, person.id])
      setQuickAddName('')
      setQuickAddOpen(false)
      setOpen(false)
    } catch (error) {
      setQuickAddError(error instanceof Error ? error.message : 'This person could not be added.')
    } finally {
      setQuickAddBusy(false)
    }
  }

  return (
    <div ref={rootRef} className="relative min-w-0">
      <label className="admin-label" htmlFor={`${pickerId}-people-search`}>
        {label}
      </label>
      <div className="admin-search-wrap mt-2">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="admin-search-icon">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4" />
        </svg>
        <input
          id={`${pickerId}-people-search`}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setOpen(true) }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setOpen(false)
              event.preventDefault()
            }
          }}
          className="admin-field admin-search-field pr-14"
          placeholder={translateAdminText(role === 'actor' ? 'Search cast…' : role === 'director' ? 'Search directors…' : 'Search people…')}
          aria-expanded={open}
          aria-controls={`${pickerId}-people-options`}
        />
        {query.length > 0 && (
          <button
            type="button"
            aria-label={translateAdminText(role === 'actor' ? 'Clear cast search' : role === 'director' ? 'Clear directors search' : 'Clear people search')}
            title={translateAdminText("Clear search")}
            onClick={() => { setQuery(''); setOpen(true) }}
            className="absolute right-2 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--text)] shadow-sm transition hover:border-[var(--accent)] hover:bg-[var(--accent)]/10 active:scale-95"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="h-5 w-5">
              <path d="m18 6-12 12M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>
      {onQuickAdd && role && <div className="mt-2">
        <button type="button" onClick={() => { setQuickAddOpen((current) => !current); setQuickAddError(''); setOpen(false) }} className="text-xs font-semibold text-[var(--accent)] underline underline-offset-2">{quickAddOpen ? translateAdminText('Cancel quick add') : translateAdminText(role === 'actor' ? '+ Quick add cast member' : '+ Quick add director')}</button>
        {quickAddOpen && <div className="mt-2 rounded-lg border border-[var(--line)] bg-[var(--page)]/60 p-3">
          <label className="admin-label">{translateAdminText("Full name")}<input autoFocus value={quickAddName} onChange={(event) => setQuickAddName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void addPersonQuickly() } }} className="admin-field mt-2" placeholder={translateAdminText("First and family name")} /></label>
          {quickAddError && <p role="alert" className="mt-2 text-xs text-amber-600">{translateAdminText(quickAddError)}</p>}
          <button type="button" disabled={quickAddBusy || !quickAddName.trim()} onClick={() => void addPersonQuickly()} className="admin-secondary mt-2">{quickAddBusy ? translateAdminText('Adding…') : translateAdminText('Add & select')}</button>
        </div>}
      </div>}
      {selectedPeople.length > 0 && (
        <div className={columns === 2 ? "mt-3 grid grid-cols-2 gap-2" : "mt-3 grid grid-cols-1 gap-2"}>
          {selectedPeople.map((person) => (
            <span key={person.id} className="flex min-w-0 w-full items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] py-1 pl-1 pr-2 text-xs text-[var(--text)]">
              {person.profile_poster_url
                ? <img src={person.profile_poster_url} alt="" className="h-7 w-7 rounded-full object-cover" />
                : <span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-full bg-[var(--page)] text-[var(--muted)]">♙</span>}
              <span className="max-w-40 truncate">{getPersonDisplayName(person)}</span>
              <button
                type="button"
                onClick={() => togglePerson(person.id)}
                className="ml-1 grid h-7 w-7 shrink-0 place-items-center rounded-full border border-transparent text-rose-500 transition hover:border-rose-500/30 hover:bg-rose-500/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500"
                aria-label={translateAdminText(role === 'actor' ? 'Remove this cast member from the title' : 'Remove this director from the title')}
                title={translateAdminText("Remove from this title")}
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                  <path d="M3 6h18" />
                  <path d="M8 6V4h8v2" />
                  <path d="m19 6-1 14H6L5 6" />
                  <path d="M10 11v5M14 11v5" />
                </svg>
              </button>
            </span>
          ))}
        </div>
      )}
      {open && (
        <div id={`${pickerId}-people-options`} role="listbox" aria-label={translateAdminText(role === 'actor' ? 'Cast choices' : role === 'director' ? 'Directors choices' : 'people choices')} aria-multiselectable="true" className="absolute left-0 right-0 top-[4.5rem] z-40 max-h-64 overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2 shadow-2xl">
          {filteredPeople.length === 0
            ? <p className="px-3 py-3 text-sm text-[var(--muted)]">{translateAdminText(onQuickAdd ? 'No matching people yet. Use Quick add above to create one.' : 'No matching people. Add this person in the Cast section first.')}</p>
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
                  <span className="shrink-0 text-xs font-semibold text-[var(--accent)]">{selected ? translateAdminText('Added') : translateAdminText('Add')}</span>
                </button>
              )
            })}
        </div>
      )}
      <p className="mt-2 text-xs text-[var(--muted)]"><AnimatedCount value={selectedPeople.length} /> {translateAdminText('selected')} · {translateAdminText('Search to add another person.')}</p>
    </div>
  )
}
