import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { slugifyTitle, type CatalogKind, type CatalogTitle } from '../lib/catalog'
import { applyPalette, defaultCopy, defaultSeo, getPalette, type PageSeo, type Palette, type SiteCopy } from '../lib/siteStorage'

type AdminTab = 'catalogue' | 'downloads' | 'content' | 'seo' | 'appearance'
type DownloadQuality = '360p' | '480p' | '720p' | '1080p'
type DownloadVersion = 'subbed' | 'dubbed'
const downloadVersions: DownloadVersion[] = ['subbed', 'dubbed']
const downloadQualities: DownloadQuality[] = ['360p', '480p', '720p', '1080p']
type Draft = Omit<CatalogTitle, 'id'> & { id?: string }
const emptyDraft: Draft = { title: '', kind: 'movie', year: new Date().getFullYear(), genre: '', short_description: '', full_description: '', actors: '', director: '', poster_url: null, banner_url: null, featured: false }

function matchesTitleSearch(item: CatalogTitle, query: string) {
  const normalizedQuery = String(query ?? '').trim().toLocaleLowerCase()
  if (!normalizedQuery) return true
  return [item.title, item.year, item.genre].some((value) =>
    String(value ?? '').toLocaleLowerCase().includes(normalizedQuery)
  )
}

function TitleSearch({ value, onChange, resultCount, totalCount }: { value: string; onChange: (value: string) => void; resultCount: number; totalCount: number }) {
  return <div className="mt-5">
    <label className="admin-label">Search titles
      <div className="admin-search-wrap mt-2">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="admin-search-icon"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
        <input type="search" value={value} onChange={(event) => onChange(event.target.value)} className="admin-field admin-search-field" placeholder="Search by title, year, or genre" />
      </div>
    </label>
    {value.trim() && (resultCount === 0
      ? <p className="mt-2 text-sm text-[var(--muted)]">No titles found. Try a different title, year, or genre.</p>
      : <p className="mt-2 text-xs text-[var(--muted)]">Showing {resultCount} of {totalCount} titles</p>)}
  </div>
}
const pageLabels: Record<string, string> = { home: 'Home', categories: 'Categories', login: 'Sign in', register: 'Registration', admin: 'Admin panel' }
const sectionLabels: Record<string, string> = { homeHero: 'Home hero', recommendations: 'Recommended titles', account: 'Account section', about: 'About Glacier', categories: 'Categories page' }

export default function AdminPage() {
  const [tab, setTab] = useState<AdminTab>('catalogue')
  const [titles, setTitles] = useState<CatalogTitle[]>([])
  const [downloadLinks, setDownloadLinks] = useState<Record<string, Partial<Record<DownloadVersion, Partial<Record<DownloadQuality, string>>>>>>({})
  const [downloadTitleId, setDownloadTitleId] = useState('')
  const [catalogueSearch, setCatalogueSearch] = useState('')
  const [downloadSearch, setDownloadSearch] = useState('')
  const [downloadSearchOpen, setDownloadSearchOpen] = useState(false)
  const downloadPickerRef = useRef<HTMLDivElement>(null)
  const [downloadDraft, setDownloadDraft] = useState<Record<DownloadVersion, Record<DownloadQuality, string>>>({
    subbed: { '360p': '', '480p': '', '720p': '', '1080p': '' },
    dubbed: { '360p': '', '480p': '', '720p': '', '1080p': '' },
  })
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [copy, setCopy] = useState<Record<string, SiteCopy>>(defaultCopy)
  const [seo, setSeo] = useState<Record<string, PageSeo>>(defaultSeo)
  const [palette, setPalette] = useState<Palette>(getPalette())
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [savingDownloadLinks, setSavingDownloadLinks] = useState(false)
  const [initialDataReady, setInitialDataReady] = useState(false)
  const sortedTitles = useMemo(() => [...titles].sort((a, b) => a.title.localeCompare(b.title)), [titles])
  const filteredCatalogueTitles = useMemo(() => sortedTitles.filter((item) => matchesTitleSearch(item, catalogueSearch)), [sortedTitles, catalogueSearch])
  const filteredDownloadTitles = useMemo(() => sortedTitles.filter((item) => matchesTitleSearch(item, downloadSearch)), [sortedTitles, downloadSearch])
  const selectedDownloadTitle = sortedTitles.find((item) => item.id === downloadTitleId)

  useEffect(() => {
    if (!downloadSearchOpen) return
    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (downloadPickerRef.current && !downloadPickerRef.current.contains(event.target as Node)) {
        setDownloadSearchOpen(false)
      }
    }
    document.addEventListener('pointerdown', handleOutsidePointerDown)
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown)
  }, [downloadSearchOpen])
  const updateDraft = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }))

  const loadData = async () => {
    if (!supabase) {
      setInitialDataReady(true)
      return
    }
    try {
      const [catalogResult, sectionResult, pageResult, settingsResult, downloadResult] = await Promise.all([
        supabase.from('titles').select('id,slug,title,kind,release_year,genre,short_description,full_description,actors,director,poster_url,banner_url,featured').order('sort_order').order('title'),
        supabase.from('site_sections').select('section_key,title,description'),
        supabase.from('site_pages').select('slug,seo_title,seo_description'),
        supabase.from('site_settings').select('palette').eq('id', true).maybeSingle(),
        supabase.from('title_download_links').select('title_id,version,quality,url'),
      ])
      const failure = catalogResult.error || sectionResult.error || pageResult.error || settingsResult.error || downloadResult.error
      if (failure) {
        setNotice('Could not load saved settings: ' + failure.message)
        return
      }
      const loadedTitles = (catalogResult.data ?? []).map((item) => ({ id: item.id, slug: item.slug, title: item.title, kind: item.kind, year: item.release_year ?? 0, genre: item.genre, short_description: item.short_description ?? '', full_description: item.full_description ?? '', actors: item.actors ?? '', director: item.director ?? '', poster_url: item.poster_url, banner_url: item.banner_url ?? null, featured: item.featured }))
      setTitles(loadedTitles)
      const linksByTitle: Record<string, Partial<Record<DownloadVersion, Partial<Record<DownloadQuality, string>>>>> = {}
      for (const row of downloadResult.data ?? []) {
        const quality = row.quality as DownloadQuality
        const version = row.version as DownloadVersion
        if (downloadQualities.includes(quality) && downloadVersions.includes(version)) {
          linksByTitle[row.title_id] ??= {}
          linksByTitle[row.title_id][version] ??= {}
          linksByTitle[row.title_id][version]![quality] = row.url
        }
      }
      setDownloadLinks(linksByTitle)
      setDownloadTitleId((current) => current || loadedTitles[0]?.id || '')
      const nextCopy = { ...defaultCopy }
      for (const item of sectionResult.data ?? []) nextCopy[item.section_key] = { title: item.title, description: item.description }
      setCopy(nextCopy)
      const nextSeo = { ...defaultSeo }
      for (const item of pageResult.data ?? []) nextSeo[item.slug] = { title: item.seo_title, description: item.seo_description }
      setSeo(nextSeo)
      if (settingsResult.data?.palette) setPalette(settingsResult.data.palette as Palette)
    } catch (error) {
      setNotice('Could not load saved settings: ' + (error instanceof Error ? error.message : 'Please try again.'))
    } finally {
      setInitialDataReady(true)
    }
  }

  useEffect(() => { void loadData() }, [])

  const saveTitle = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    setBusy(true); setNotice('')

    const normalizedTitle = draft.title.trim()
    const originalTitle = editingId ? titles.find((item) => item.id === editingId) : undefined
    let slug = originalTitle?.title.trim() === normalizedTitle && originalTitle.slug
      ? originalTitle.slug
      : slugifyTitle(normalizedTitle)

    const { data: slugRows, error: slugLookupError } = await supabase.from('titles').select('id').eq('slug', slug)
    if (slugLookupError) {
      setBusy(false)
      setNotice('Could not prepare the title URL: ' + slugLookupError.message)
      return
    }

    const slugConflict = (slugRows ?? []).some((row) => row.id !== editingId)
    if (slugConflict) {
      const yearSlug = slug + '-' + draft.year
      const { data: yearRows, error: yearLookupError } = await supabase.from('titles').select('id').eq('slug', yearSlug)
      if (yearLookupError) {
        setBusy(false)
        setNotice('Could not check the title URL: ' + yearLookupError.message)
        return
      }
      slug = yearSlug
      if ((yearRows ?? []).some((row) => row.id !== editingId)) {
        slug = yearSlug + '-' + crypto.randomUUID().slice(0, 8)
      }
    }

    const payload = { title: normalizedTitle, slug, kind: draft.kind, release_year: draft.year, genre: draft.genre, short_description: draft.short_description, full_description: draft.full_description, actors: draft.actors, director: draft.director, description: draft.short_description, poster_url: draft.poster_url, banner_url: draft.banner_url, featured: draft.featured }
    const result = editingId
      ? await supabase.from('titles').update(payload).eq('id', editingId)
      : await supabase.from('titles').insert(payload)
    setBusy(false)
    if (result.error) { setNotice('Could not save title: ' + result.error.message); return }
    setDraft(emptyDraft); setEditingId(null); setNotice('Title saved to the Glacier database.'); await loadData()
    window.dispatchEvent(new Event('glacier:catalogue-updated'))
  }

  const deleteTitle = async (id: string) => {
    if (!supabase || !window.confirm('Delete this title from the shared Glacier catalogue?')) return
    const { error } = await supabase.from('titles').delete().eq('id', id)
    if (error) { setNotice('Could not delete title: ' + error.message); return }
    setNotice('Title deleted from the Glacier database.'); await loadData()
    window.dispatchEvent(new Event('glacier:catalogue-updated'))
  }

  useEffect(() => {
    const links = downloadLinks[downloadTitleId] ?? {}
    const subbed = links.subbed ?? {}
    const dubbed = links.dubbed ?? {}
    setDownloadDraft({
      subbed: { '360p': subbed['360p'] ?? '', '480p': subbed['480p'] ?? '', '720p': subbed['720p'] ?? '', '1080p': subbed['1080p'] ?? '' },
      dubbed: { '360p': dubbed['360p'] ?? '', '480p': dubbed['480p'] ?? '', '720p': dubbed['720p'] ?? '', '1080p': dubbed['1080p'] ?? '' },
    })
  }, [downloadTitleId, downloadLinks])

  const saveDownloadLinks = async () => {
    if (!supabase || !downloadTitleId || savingDownloadLinks) return
    setSavingDownloadLinks(true)
    setNotice('')
    try {
      const rows = downloadVersions.flatMap((version) => downloadQualities.flatMap((quality) => {
        const url = downloadDraft[version][quality].trim()
        return url ? [{ title_id: downloadTitleId, version, quality, url }] : []
      }))
      const { error: saveError } = rows.length
        ? await supabase.from('title_download_links').upsert(rows, { onConflict: 'title_id,version,quality' })
        : { error: null }
      if (saveError) {
        setNotice('Could not save download links: ' + saveError.message)
        return
      }
      for (const version of downloadVersions) {
        for (const quality of downloadQualities) {
          if (downloadDraft[version][quality].trim()) continue
          const { error } = await supabase.from('title_download_links')
            .delete()
            .eq('title_id', downloadTitleId)
            .eq('version', version)
            .eq('quality', quality)
          if (error) {
            setNotice('Some links could not be cleared: ' + error.message)
            await loadData()
            return
          }
        }
      }
      const nextVersions: Partial<Record<DownloadVersion, Partial<Record<DownloadQuality, string>>>> = {
        subbed: Object.fromEntries(rows.filter((row) => row.version === 'subbed').map((row) => [row.quality, row.url])),
        dubbed: Object.fromEntries(rows.filter((row) => row.version === 'dubbed').map((row) => [row.quality, row.url])),
      }
      setDownloadLinks((current) => ({ ...current, [downloadTitleId]: nextVersions }))
      setNotice('Subbed and dubbed download links saved for this title.')
    } catch (error) {
      setNotice('Could not save download links: ' + (error instanceof Error ? error.message : 'Please try again.'))
    } finally {
      setSavingDownloadLinks(false)
    }
  }

  const saveCopy = async () => {
    if (!supabase) return
    setBusy(true)
    const rows = Object.entries(copy).map(([section_key, value], sort_order) => ({
      page_slug: section_key === 'categories' ? 'categories' : 'home',
      section_key, title: value.title, description: value.description, sort_order,
    }))
    const { error } = await supabase.from('site_sections').upsert(rows, { onConflict: 'page_slug,section_key' })
    setBusy(false)
    setNotice(error ? 'Could not save section content: ' + error.message : 'Section content saved to the Glacier database.')
    if (!error) window.dispatchEvent(new Event('glacier:site-copy-updated'))
  }

  const saveSeo = async () => {
    if (!supabase) return
    setBusy(true)
    const rows = Object.entries(seo).map(([slug, value]) => ({ slug, seo_title: value.title, seo_description: value.description }))
    const { error } = await supabase.from('site_pages').upsert(rows, { onConflict: 'slug' })
    setBusy(false)
    setNotice(error ? 'Could not save SEO settings: ' + error.message : 'SEO settings saved to the Glacier database.')
    if (!error) window.dispatchEvent(new Event('glacier:seo-updated'))
  }

  const selectPalette = async (value: Palette) => {
    if (!supabase) return
    setPalette(value); applyPalette(value)
    const { error } = await supabase.from('site_settings').update({ palette: value }).eq('id', true)
    setNotice(error ? 'Could not save palette: ' + error.message : 'Palette saved to the Glacier database.')
  }

  const tabButton = (key: AdminTab, label: string) => (
    <button type="button" onClick={() => { setTab(key); setNotice('') }} className={tab === key ? 'admin-tab is-active' : 'admin-tab'}>{label}</button>
  )

  return (
    <main data-preloader-pending={initialDataReady ? undefined : 'true'} className="min-h-screen px-5 pb-24 pt-36 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--accent)]">Glacier control room</p>
        <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div><h1 className="font-serif text-5xl text-[var(--text)]">Admin panel</h1><p className="mt-3 text-sm text-[var(--muted)]">Manage your shared Glacier catalogue and website content.</p></div>
          <span className="w-fit rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs font-medium text-[var(--text)]">Supabase connected</span>
        </div>
        <div className="mt-8 flex flex-wrap gap-2" role="tablist" aria-label="Admin sections">
          {tabButton('catalogue', 'Catalogue')}{tabButton('downloads', 'Download links')}{tabButton('content', 'Section content')}{tabButton('seo', 'Page SEO')}{tabButton('appearance', 'Appearance')}
        </div>
        {notice && <p role="status" className="mt-5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--muted)]">{notice}</p>}
        {tab === 'catalogue' && <section className="mt-7 grid items-start gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <form onSubmit={saveTitle} className="admin-panel h-fit self-start space-y-4">
            <div><h2 className="font-serif text-2xl text-[var(--text)]">{editingId ? 'Edit title' : 'Add a title'}</h2><p className="mt-2 text-sm text-[var(--muted)]">Changes are shared with every Glacier visitor.</p></div>
            <label className="admin-label">Title<input required value={draft.title} onChange={(e) => updateDraft('title', e.target.value)} className="admin-field" placeholder="e.g. Arrival" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="admin-label">Category<select value={draft.kind} onChange={(e) => updateDraft('kind', e.target.value as CatalogKind)} className="admin-field"><option value="movie">Movie</option><option value="series">Series</option></select></label>
              <label className="admin-label">Release year<input required type="number" min="1888" max="2200" value={draft.year} onChange={(e) => updateDraft('year', Number(e.target.value))} className="admin-field" /></label>
            </div>
            <label className="admin-label">Genre<input value={draft.genre} onChange={(e) => updateDraft('genre', e.target.value)} className="admin-field" placeholder="Drama · Sci-fi" /></label>
            <label className="admin-label">Poster image URL<input type="url" value={draft.poster_url ?? ''} onChange={(e) => updateDraft('poster_url', e.target.value || null)} className="admin-field" placeholder="https://..." /></label>
            <label className="admin-label">Title banner image URL <span className="font-normal text-[var(--muted)]">(chosen separately for this title)</span><input type="url" value={draft.banner_url ?? ''} onChange={(e) => updateDraft('banner_url', e.target.value || null)} className="admin-field" placeholder="https://..." /><span className="mt-1 block text-xs font-normal text-[var(--muted)]">Paste the wide image URL you want behind this title. Leave empty to use its poster as the banner.</span>{draft.banner_url && <img src={draft.banner_url} alt="Banner preview" className="mt-3 h-28 w-full rounded-lg border border-[var(--line)] object-cover" />}</label>
            <label className="admin-label">Short description <span className="font-normal text-[var(--muted)]">(shown on cards and in favourites)</span><textarea rows={3} value={draft.short_description} onChange={(e) => updateDraft('short_description', e.target.value)} className="admin-field" placeholder="A concise introduction for catalogue cards" /></label>
            <label className="admin-label">Full description <span className="font-normal text-[var(--muted)]">(shown in the title-page accordion)</span><textarea rows={6} value={draft.full_description} onChange={(e) => updateDraft('full_description', e.target.value)} className="admin-field" placeholder="Tell visitors more about the story, themes, and details of this title." /></label>
            <label className="admin-label">Actors<textarea rows={4} value={draft.actors} onChange={(e) => updateDraft('actors', e.target.value)} className="admin-field" placeholder="Add actors, one per line. You can include the characters they play." /><span className="mt-1 block text-xs font-normal text-[var(--muted)]">Each line will have its own reserved portrait space on the title page.</span></label>
            <label className="admin-label">Directors<textarea rows={3} value={draft.director} onChange={(e) => updateDraft('director', e.target.value)} className="admin-field" placeholder="Add directors, one per line." /><span className="mt-1 block text-xs font-normal text-[var(--muted)]">Add one director per line. Each name will appear as a separate card in the horizontal Directors list.</span></label>
            <label className="flex items-center gap-2 text-sm text-[var(--muted)]"><input type="checkbox" checked={draft.featured} onChange={(e) => updateDraft('featured', e.target.checked)} /> Feature on the home page</label>
            <div className="flex flex-wrap gap-2"><button disabled={busy} type="submit" className="admin-primary">{busy ? 'Saving…' : editingId ? 'Save changes' : 'Add to catalogue'}</button>{editingId && <button type="button" onClick={() => { setEditingId(null); setDraft(emptyDraft) }} className="admin-secondary">Cancel</button>}</div>
          </form>
          <div className="admin-panel"><div className="flex items-end justify-between gap-3"><div><h2 className="font-serif text-2xl text-[var(--text)]">Your titles</h2><p className="mt-2 text-sm text-[var(--muted)]">{titles.length} entries</p></div></div>
            <TitleSearch value={catalogueSearch} onChange={setCatalogueSearch} resultCount={filteredCatalogueTitles.length} totalCount={titles.length} />
            <div className="mt-5 space-y-3">{filteredCatalogueTitles.map((item) => <article key={item.id} className="flex flex-col gap-3 rounded-xl border border-[var(--line)] p-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="font-medium text-[var(--text)]">{item.title} <span className="ml-2 text-xs text-[var(--muted)]">{item.year}</span></p><p className="mt-1 text-xs text-[var(--muted)]">{item.kind === 'movie' ? 'Movie' : 'Series'} · {item.genre || 'No genre set'}</p>{item.short_description && <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[var(--muted)]">{item.short_description}</p>}</div><div className="flex shrink-0 gap-2"><button type="button" onClick={() => { setEditingId(item.id); setDraft({ slug:item.slug, title:item.title,kind:item.kind,year:item.year,genre:item.genre,short_description:item.short_description,full_description:item.full_description,actors:item.actors,director:item.director,poster_url:item.poster_url,banner_url:item.banner_url ?? null,featured:item.featured }) }} className="admin-secondary">Edit</button><button type="button" onClick={() => void deleteTitle(item.id)} className="admin-danger">Delete</button></div></article>)}
            {titles.length === 0 && <p className="rounded-xl border border-dashed border-[var(--line)] p-8 text-center text-sm text-[var(--muted)]">Your catalogue is empty. Add a title to begin.</p>}</div>
          </div>
        </section>}
        {tab === 'downloads' && <section className="admin-panel mt-7"><h2 className="font-serif text-2xl text-[var(--text)]">Title download links</h2><p className="mt-2 text-sm text-[var(--muted)]">Add separate URLs for subtitled and Persian-dubbed versions. Leave a field empty to hide that quality on the title page.</p>{titles.length === 0 ? <p className="mt-5 text-sm text-[var(--muted)]">Add a title to the catalogue first.</p> : <>
          <div ref={downloadPickerRef} className="relative mt-6">
            <label className="admin-label">Search or choose a title<div className="admin-search-wrap mt-2"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="admin-search-icon"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg><input type="search" role="combobox" aria-autocomplete="list" aria-expanded={downloadSearchOpen} aria-controls="download-title-results" value={downloadSearchOpen ? downloadSearch : (selectedDownloadTitle?.title ?? '')} onFocus={() => { setDownloadSearch(selectedDownloadTitle?.title ?? ''); setDownloadSearchOpen(true) }} onChange={(e) => { setDownloadSearch(e.target.value); setDownloadSearchOpen(true) }} onKeyDown={(e) => { if (e.key === 'Escape') { setDownloadSearchOpen(false); e.preventDefault() } else if (e.key === 'Enter' && downloadSearchOpen && filteredDownloadTitles.length > 0) { e.preventDefault(); setDownloadTitleId(filteredDownloadTitles[0].id); setDownloadSearch(''); setDownloadSearchOpen(false) } }} className={selectedDownloadTitle && !downloadSearchOpen ? "admin-field admin-search-field is-selected" : "admin-field admin-search-field"} placeholder="Type to search, or open to browse all titles" /></div></label>
            {downloadSearchOpen && <div id="download-title-results" role="listbox" aria-label="Matching titles" className="absolute left-0 right-0 top-full z-30 mt-2 max-h-80 overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2 shadow-2xl">
              <p className="px-3 py-2 text-xs text-[var(--muted)]">{downloadSearch.trim() ? filteredDownloadTitles.length === 0 ? 'No matching titles' : ` ${filteredDownloadTitles.length} matching ${filteredDownloadTitles.length === 1 ? 'title' : 'titles'}` : `Browse all ${titles.length} titles`}</p>
              {filteredDownloadTitles.map((item) => <button key={item.id} type="button" role="option" aria-selected={item.id === downloadTitleId} onClick={() => { setDownloadTitleId(item.id); setDownloadSearch(''); setDownloadSearchOpen(false) }} className={item.id === downloadTitleId ? 'flex w-full items-center justify-between gap-3 rounded-lg border border-[var(--accent)] bg-[var(--surface)] p-3 text-left' : 'flex w-full items-center justify-between gap-3 rounded-lg border border-transparent p-3 text-left transition hover:border-[var(--line)] hover:bg-[var(--surface)]'}><span className="min-w-0"><span className="block truncate text-sm font-medium text-[var(--text)]">{item.title} <span className="text-xs text-[var(--muted)]">({item.year})</span></span><span className="mt-1 block text-xs text-[var(--muted)]">{item.kind === 'movie' ? 'Movie' : 'Series'} · {item.genre || 'No genre set'}</span></span><span className="shrink-0 text-xs font-semibold text-[var(--accent)]">{item.id === downloadTitleId ? 'Selected' : 'Select'}</span></button>)}
              {filteredDownloadTitles.length === 0 && <p className="px-3 pb-3 text-sm text-[var(--muted)]">Try another title, release year, or genre.</p>}
            </div>}
            {selectedDownloadTitle && <p className="mt-3 text-xs text-[var(--muted)]">Selected title: <span className="font-medium text-[var(--text)]">{selectedDownloadTitle.title} ({selectedDownloadTitle.year})</span> · Click the field to change it.</p>}
          </div>
          {selectedDownloadTitle && <><div className="mt-6 grid gap-6 md:grid-cols-2">{downloadVersions.map((version) => <div key={version} className="rounded-xl border border-[var(--line)] p-4"><h3 className="font-serif text-xl text-[var(--text)]">{version === 'subbed' ? 'Subtitled' : 'Dubbed'}</h3><p className="mt-2 text-sm text-[var(--muted)]">{version === 'subbed' ? 'Movie with Persian subtitles' : 'Movie dubbed in Persian'}</p><div className="mt-4 space-y-3">{downloadQualities.map((quality) => <label key={quality} className="admin-label">{quality} download URL<input type="url" value={downloadDraft[version][quality]} onChange={(e) => setDownloadDraft((current) => ({ ...current, [version]: { ...current[version], [quality]: e.target.value } }))} className="admin-field" placeholder="https://..." /></label>)}</div></div>)}</div><div className="mt-6 flex flex-wrap items-center gap-3"><button disabled={savingDownloadLinks || !downloadTitleId} type="button" onClick={() => void saveDownloadLinks()} className="admin-primary">{savingDownloadLinks ? 'Saving…' : 'Save download links'}</button><span className="text-xs text-[var(--muted)]">Only non-empty links appear to visitors.</span></div></>}
        </>}</section>}
        {tab === 'content' && <section className="admin-panel mt-7"><h2 className="font-serif text-2xl text-[var(--text)]">Edit section titles and descriptions</h2><p className="mt-2 text-sm text-[var(--muted)]">Changes are saved to the shared database.</p><div className="mt-6 grid gap-5 md:grid-cols-2">{Object.entries(sectionLabels).map(([key,label]) => <div key={key} className="rounded-xl border border-[var(--line)] p-4"><p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">{label}</p><label className="admin-label">Title<input value={copy[key]?.title ?? ''} onChange={(e) => setCopy((c) => ({...c,[key]:{...(c[key] ?? {title:'',description:''}),title:e.target.value}}))} className="admin-field" /></label><label className="admin-label mt-3">Description<textarea rows={3} value={copy[key]?.description ?? ''} onChange={(e) => setCopy((c) => ({...c,[key]:{...(c[key] ?? {title:'',description:''}),description:e.target.value}}))} className="admin-field" /></label></div>)}</div><button disabled={busy} type="button" onClick={() => void saveCopy()} className="admin-primary mt-6">{busy ? 'Saving…' : 'Save section content'}</button></section>}
        {tab === 'seo' && <section className="admin-panel mt-7"><h2 className="font-serif text-2xl text-[var(--text)]">Search engine settings</h2><p className="mt-2 text-sm text-[var(--muted)]">Set the browser title and search description for every page.</p><div className="mt-6 space-y-4">{Object.entries(pageLabels).map(([key,label]) => <div key={key} className="grid gap-3 rounded-xl border border-[var(--line)] p-4 md:grid-cols-[140px_1fr]"><p className="pt-2 text-sm font-medium text-[var(--text)]">{label}</p><div className="space-y-3"><label className="admin-label">SEO title<input value={seo[key]?.title ?? ''} onChange={(e) => setSeo((c) => ({...c,[key]:{...(c[key] ?? {title:'',description:''}),title:e.target.value}}))} className="admin-field" /></label><label className="admin-label">SEO description<textarea rows={2} value={seo[key]?.description ?? ''} onChange={(e) => setSeo((c) => ({...c,[key]:{...(c[key] ?? {title:'',description:''}),description:e.target.value}}))} className="admin-field" /></label></div></div>)}</div><button disabled={busy} type="button" onClick={() => void saveSeo()} className="admin-primary mt-6">{busy ? 'Saving…' : 'Save SEO settings'}</button></section>}
        {tab === 'appearance' && <section className="admin-panel mt-7"><h2 className="font-serif text-2xl text-[var(--text)]">Website colour palette</h2><p className="mt-2 text-sm text-[var(--muted)]">Choose one of three palettes. The header switch separately controls light and dark appearance.</p><div className="mt-6 grid gap-4 md:grid-cols-3">{([{id:'glacier',name:'Glacier',base:'#0b1626',surface:'#142b3b',accent:'#a28dff',description:'Midnight navy and violet'},{id:'aurora',name:'Aurora',base:'#101d2a',surface:'#1b3b43',accent:'#78d8ce',description:'Deep teal and icy mint'},{id:'ember',name:'Ember',base:'#211923',surface:'#3b2936',accent:'#f1bf79',description:'Plum and warm gold'}] as const).map((item) => <button key={item.id} type="button" onClick={() => void selectPalette(item.id)} aria-pressed={palette === item.id} className={palette === item.id ? 'palette-card is-selected' : 'palette-card'}><div className="flex gap-2"><span className="h-9 flex-1 rounded-lg" style={{background:item.base}}/><span className="h-9 flex-1 rounded-lg" style={{background:item.surface}}/><span className="h-9 w-9 rounded-lg" style={{background:item.accent}}/></div><p className="mt-4 font-semibold text-[var(--text)]">{item.name}</p><p className="mt-1 text-xs text-[var(--muted)]">{item.description}</p>{palette === item.id && <p className="mt-3 text-xs font-semibold text-[var(--accent)]">Currently selected</p>}</button>)}</div></section>}
      </div>
    </main>
  )
}
