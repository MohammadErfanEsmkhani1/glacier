import AnimatedCount, { AnimatedCountText } from './AnimatedCount'
import { translateAdminText } from '../lib/adminI18n'
import { setAdsEnabledGlobally } from '../lib/ads'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AdminFeedbackLayer, { type AdminDialogContent } from './AdminActionDialog'
import { supabase } from '../lib/supabase'
import PeoplePicker from './PeoplePicker'
import AiLibraryAdmin from './AiLibraryAdmin'
import AiSubtitleAdmin from './AiSubtitleAdmin'
import { getPersonDisplayName, type Person, type PersonRole } from '../lib/people'
import { normalizeSearchText, slugifyTitle, type CatalogKind, type CatalogTitle } from '../lib/catalog'
import { getCurrentLocale, translate, translateGenres } from '../lib/i18n'
import { fetchWikipediaTitleDetails, searchWikipediaTitleCatalog, type WikipediaTitleSearchItem } from '../lib/wikipediaTitle'
import { applyPalette, applySiteBranding, defaultBranding, defaultCopy, defaultSeo, getPalette, type BrandIcon, type LanguageCode, type LanguageFontFormat, type LanguageFontRecord, type LanguageFontSettings, type PageSeo, type Palette, type SiteBranding, type SiteCopy } from '../lib/siteStorage'
import AdminSectionNavigation, { adminTabGroups, type AdminTab } from './AdminSectionNavigation'

type DownloadQuality = '360p' | '480p' | '720p' | '1080p'
type DownloadVersion = 'subbed' | 'dubbed' | 'persian'
const downloadVersions: DownloadVersion[] = ['subbed', 'dubbed', 'persian']
const standardDownloadVersions: DownloadVersion[] = ['subbed', 'dubbed']
const downloadQualities: DownloadQuality[] = ['360p', '480p', '720p', '1080p']
type Draft = Omit<CatalogTitle, 'id'> & { id?: string; actorIds: string[]; directorIds: string[] }
const emptyDraft: Draft = { title: '', persianOriginal: false, persianTitle: '', persianGenre: '', persianDisplayMode: 'persian_only', persianShortDescription: '', persianFullDescription: '', kind: 'movie', year: new Date().getFullYear(), genre: '', short_description: '', full_description: '', actors: '', director: '', actorIds: [], directorIds: [], poster_url: null, banner_url: null, featured: false }

function matchesTitleSearch(item: CatalogTitle, query: string) {
  const normalizedQuery = normalizeSearchText(query)
  if (!normalizedQuery) return true
  return normalizeSearchText([item.title, item.persianTitle, item.year, item.genre].join(' ')).includes(normalizedQuery)
}

type DraftUpdater = <K extends keyof Draft>(key: K, value: Draft[K]) => void

function TitleFormFields({ value, onChange, people, peopleDirectoryReady, titleTranslationsReady, titleTranslationsError, persianGenreColumnReady, onQuickAddPerson }: { value: Draft; onChange: DraftUpdater; people: Person[]; peopleDirectoryReady: boolean; titleTranslationsReady: boolean; titleTranslationsError: string; persianGenreColumnReady: boolean; onQuickAddPerson?: (name: string, role: PersonRole) => Promise<Person> }) {
  const [posterPreviewUrl, setPosterPreviewUrl] = useState<string | null>(null)
  const [posterPreviewFailedUrl, setPosterPreviewFailedUrl] = useState<string | null>(null)
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState<string | null>(null)
  const [bannerPreviewFailedUrl, setBannerPreviewFailedUrl] = useState<string | null>(null)
  const posterUrl = value.poster_url?.trim() ?? ''
  const bannerUrl = value.banner_url?.trim() ?? ''

  return <>
    <label className="admin-label">{translateAdminText("English title")}<input required dir="ltr" value={value.title} onChange={(e) => onChange('title', e.target.value)} className="admin-field" placeholder={translateAdminText("e.g. Arrival")} /></label>
    <div className="grid grid-cols-2 gap-3">
      <label className="admin-label">{translateAdminText("Category")}<select value={value.kind} onChange={(e) => onChange('kind', e.target.value as CatalogKind)} className="admin-field"><option value="movie">{translateAdminText("Movie")}</option><option value="series">{translateAdminText("Series")}</option></select></label>
      <label className="admin-label">{translateAdminText("Release year")}<input required type="number" min="1888" max="2200" value={value.year} onChange={(e) => onChange('year', Number(e.target.value))} className="admin-field" /></label>
    </div>
    <label className="admin-label">{translateAdminText("Genre")}<input value={value.genre} onChange={(e) => onChange('genre', e.target.value)} className="admin-field" placeholder={translateAdminText("Drama · Sci-fi")} /></label>
    <div className="space-y-2">
      <label className="admin-label">{translateAdminText("Poster image URL")}<input type="url" value={value.poster_url ?? ''} onChange={(e) => { onChange('poster_url', e.target.value || null); setPosterPreviewUrl(null); setPosterPreviewFailedUrl(null) }} className="admin-field" placeholder={translateAdminText("https://...")} /></label>
      <button type="button" disabled={!posterUrl} onClick={() => { setPosterPreviewUrl(posterPreviewUrl === posterUrl ? null : posterUrl); setPosterPreviewFailedUrl(null) }} className="admin-secondary w-fit disabled:cursor-not-allowed disabled:opacity-50">{translateAdminText(posterPreviewUrl === posterUrl ? "Hide poster preview" : "Preview poster")}</button>
      {posterPreviewUrl === posterUrl && posterUrl && (
        <div className="grid min-h-24 place-items-center rounded-xl border border-[var(--line)] bg-[var(--page)]/60 p-3">
          {posterPreviewFailedUrl === posterUrl
            ? <p role="status" className="text-xs text-[var(--muted)]">{translateAdminText("Poster preview could not be loaded. Check that the URL points directly to an image.")}</p>
            : <img src={posterUrl} alt={translateAdminText("Poster preview")} onError={() => setPosterPreviewFailedUrl(posterUrl)} className="max-h-80 max-w-52 rounded-lg object-contain" />}
        </div>
      )}
    </div>
    <div className="space-y-2">
      <label className="admin-label">{translateAdminText("Title banner image URL")} <span className="font-normal text-[var(--muted)]">{translateAdminText("(chosen separately for this title)")}</span><input type="url" value={value.banner_url ?? ''} onChange={(e) => { onChange('banner_url', e.target.value || null); setBannerPreviewUrl(null); setBannerPreviewFailedUrl(null) }} className="admin-field" placeholder={translateAdminText("https://...")} /><span className="mt-1 block text-xs font-normal text-[var(--muted)]">{translateAdminText("Paste the wide image URL you want behind this title. Leave empty to use its poster as the banner.")}</span></label>
      <button type="button" disabled={!bannerUrl} onClick={() => { setBannerPreviewUrl(bannerPreviewUrl === bannerUrl ? null : bannerUrl); setBannerPreviewFailedUrl(null) }} className="admin-secondary w-fit disabled:cursor-not-allowed disabled:opacity-50">{translateAdminText(bannerPreviewUrl === bannerUrl ? "Hide banner preview" : "Preview banner")}</button>
      {bannerPreviewUrl === bannerUrl && bannerUrl && (
        <div className="grid min-h-24 place-items-center rounded-xl border border-[var(--line)] bg-[var(--page)]/60 p-3">
          {bannerPreviewFailedUrl === bannerUrl
            ? <p role="status" className="text-xs text-[var(--muted)]">{translateAdminText("Banner preview could not be loaded. Check that the URL points directly to an image.")}</p>
            : <img src={bannerUrl} alt={translateAdminText("Banner preview")} onError={() => setBannerPreviewFailedUrl(bannerUrl)} className="max-h-72 w-full rounded-lg object-contain" />}
        </div>
      )}
    </div>
    <label className="admin-label">{translateAdminText("Short description")} <span className="font-normal text-[var(--muted)]">{translateAdminText("(shown on cards and in favourites)")}</span><textarea rows={3} value={value.short_description} onChange={(e) => onChange('short_description', e.target.value)} className="admin-field" placeholder={translateAdminText("A concise introduction for catalogue cards")} /></label>
    <label className="admin-label">{translateAdminText("Full description")} <span className="font-normal text-[var(--muted)]">{translateAdminText("(shown in the title-page accordion)")}</span><textarea rows={6} value={value.full_description} onChange={(e) => onChange('full_description', e.target.value)} className="admin-field" placeholder={translateAdminText("Tell visitors more about the story, themes, and details of this title.")} /></label>
    <section className="space-y-4 rounded-xl border border-[var(--line)] bg-[var(--page)]/60 p-4" aria-labelledby="persian-title-fields">
      <div><h3 id="persian-title-fields" className="text-sm font-semibold text-[var(--text)]">{translateAdminText("Persian title and content")}</h3><p className="mt-1 text-xs leading-5 text-[var(--muted)]">{translateAdminText("Keep the English title above as the original. Persian visitors see the Persian title when available.")}</p></div>
      {!titleTranslationsReady && <p className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-3 text-xs leading-5 text-[var(--muted)]">{translateAdminText('The Persian translation table has not been detected. Apply the localization migration before saving Persian fields.')}{titleTranslationsError ? ' ' + translateAdminText('Database:') + ' ' + translateAdminText(titleTranslationsError) : ''}</p>}
      <label className="admin-label">{translateAdminText("Persian title")}<input dir="rtl" value={value.persianTitle ?? ''} onChange={(e) => onChange('persianTitle', e.target.value)} className="admin-field" placeholder={translateAdminText("عنوان فارسی")} /></label>
      <label className="admin-label"><strong>{translateAdminText("Persian genre")}</strong> <em>{translateAdminText("optional - already has some translations")}</em><input dir="rtl" value={value.persianGenre ?? ''} onChange={(e) => onChange('persianGenre', e.target.value)} className="admin-field" placeholder="درام · هیجان‌انگیز" /></label>
      {!persianGenreColumnReady && <p className="text-xs leading-5 text-[var(--muted)]">{translateAdminText('Apply the Persian genre migration before saving this field. Built-in Persian genre translations continue to work without it.')}</p>}
      <label className="admin-label">{translateAdminText("Persian display style")}<select value={value.persianDisplayMode ?? 'persian_only'} onChange={(e) => onChange('persianDisplayMode', e.target.value as 'persian_only' | 'original_and_persian')} className="admin-field"><option value="persian_only">{translateAdminText("Persian title only")}</option><option value="original_and_persian">{translateAdminText("English title - Persian title")}</option></select></label>
      {value.persianTitle?.trim() && <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">{translateAdminText("Persian website preview")}</p><p dir="rtl" className="mt-2 text-base font-semibold text-[var(--text)]">{value.persianDisplayMode === 'original_and_persian' ? <><bdi dir="ltr">{value.title || translateAdminText('English title')}</bdi><span> - </span><bdi dir="rtl">{value.persianTitle}</bdi></> : value.persianTitle}</p></div>}
      <label className="admin-label">{translateAdminText("Persian short description")} <textarea dir="rtl" rows={3} value={value.persianShortDescription ?? ''} onChange={(e) => onChange('persianShortDescription', e.target.value)} className="admin-field" placeholder={translateAdminText("توضیح کوتاه فارسی برای کارت‌ها")} /></label>
      <label className="admin-label">{translateAdminText("Persian full description")} <textarea dir="rtl" rows={5} value={value.persianFullDescription ?? ''} onChange={(e) => onChange('persianFullDescription', e.target.value)} className="admin-field" placeholder={translateAdminText("توضیحات کامل فارسی برای صفحه عنوان")} /></label>
    </section>
    {peopleDirectoryReady ? (
      <div className="grid gap-5 md:grid-cols-2">
        <PeoplePicker label={translateAdminText("Cast")} role="actor" onQuickAdd={onQuickAddPerson} people={people.filter((person) => person.role === 'actor')} selectedIds={value.actorIds} onChange={(ids) => onChange('actorIds', ids)} />
        <PeoplePicker label={translateAdminText("Directors")} role="director" columns={1} onQuickAdd={onQuickAddPerson} people={people.filter((person) => person.role === 'director')} selectedIds={value.directorIds} onChange={(ids) => onChange('directorIds', ids)} />
      </div>
    ) : (
      <div className="space-y-3 rounded-xl border border-[var(--line)] p-4">
        <p className="text-xs leading-5 text-[var(--muted)]">{translateAdminText("The shared cast list becomes available after its Supabase migration is applied. Existing credits can still be edited below.")}</p>
        <label className="admin-label">{translateAdminText("Cast")}<textarea rows={4} value={value.actors} onChange={(e) => onChange('actors', e.target.value)} className="admin-field" placeholder={translateAdminText("Add cast members, one per line.")} /></label>
        <label className="admin-label">{translateAdminText("Directors")}<textarea rows={3} value={value.director} onChange={(e) => onChange('director', e.target.value)} className="admin-field" placeholder={translateAdminText("Add directors, one per line.")} /></label>
      </div>
    )}
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
      <label className="inline-flex w-fit max-w-full items-center gap-2 text-sm text-[var(--muted)]"><input type="checkbox" checked={value.featured} onChange={(e) => onChange('featured', e.target.checked)} /> {translateAdminText("Feature on the home page")}</label>
      <button type="button" aria-pressed={value.persianOriginal ?? false} onClick={() => onChange('persianOriginal', !(value.persianOriginal ?? false))} className={value.persianOriginal ? "inline-flex w-fit max-w-full items-center gap-2 rounded-full border border-[var(--accent)] bg-[var(--accent)]/10 px-3 py-2 text-sm font-medium text-[var(--text)] transition" : "inline-flex w-fit max-w-full items-center gap-2 rounded-full border border-[var(--line)] px-3 py-2 text-sm text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--text)]"}>
        <span aria-hidden="true" className="font-semibold">{value.persianOriginal ? '✓' : '+'}</span>
        {translateAdminText("Persian original (no subtitles or dubbing)")}
      </button>
    </div>
  </>
}

const cardIconOptions = [
  { value: '✳', label: 'Sparkle' },
  { value: '✦', label: 'Star' },
  { value: '♡', label: 'Heart' },
  { value: '◇', label: 'Diamond' },
  { value: '❄', label: 'Snowflake' },
  { value: '☼', label: 'Sunburst' },
] as const

const pageLabels: Record<string, string> = { home: 'Home', categories: 'Categories', 'ai-discovery': 'AI Discovery', login: 'Sign in', register: 'Registration' }
const fontMimeTypes: Record<LanguageFontFormat, string> = {
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
  otf: 'font/otf',
}
function getFontFormat(file: File): LanguageFontFormat | null {
  const extension = file.name.split('.').pop()?.toLowerCase()
  return extension === 'woff2' || extension === 'woff' || extension === 'ttf' || extension === 'otf'
    ? extension
    : null
}


export default function AdminPage() {
  const [tab, setTab] = useState<AdminTab>('catalogue')
  const [titles, setTitles] = useState<CatalogTitle[]>([])
  const [titleTranslationsReady, setTitleTranslationsReady] = useState(false)
  const [persianGenreColumnReady, setPersianGenreColumnReady] = useState(false)
  const [titleTranslationsError, setTitleTranslationsError] = useState('')
  const [people, setPeople] = useState<Person[]>([])
  const [titlePeopleByTitle, setTitlePeopleByTitle] = useState<Record<string, { actorIds: string[]; directorIds: string[] }>>({})
  const [peopleDirectoryReady, setPeopleDirectoryReady] = useState(false)
  const [peopleSetupError, setPeopleSetupError] = useState('')
  const [personSearch, setPersonSearch] = useState('')
  const [personRoleFilter, setPersonRoleFilter] = useState<'all' | PersonRole>('all')
  const [selectedPersonId, setSelectedPersonId] = useState('')
  const [personModalOpen, setPersonModalOpen] = useState(false)
  const [personDraft, setPersonDraft] = useState({ first_name: '', family_name: '', profile_poster_url: '', role: 'actor' as PersonRole })
  const [savingPerson, setSavingPerson] = useState(false)
  const [quickAddOperations, setQuickAddOperations] = useState(0)
  const [downloadLinks, setDownloadLinks] = useState<Record<string, Partial<Record<DownloadVersion, Partial<Record<DownloadQuality, string>>>>>>({})
  const [downloadTitleId, setDownloadTitleId] = useState('')
  const [editTitleId, setEditTitleId] = useState('')
  const [editSearch, setEditSearch] = useState('')
  const [editSearchOpen, setEditSearchOpen] = useState(false)
  const editPickerRef = useRef<HTMLDivElement>(null)
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [addDraft, setAddDraft] = useState<Draft>(emptyDraft)
  const [addFromWikipediaMode, setAddFromWikipediaMode] = useState(false)
  const [wikipediaQuery, setWikipediaQuery] = useState('')
  const [wikipediaResults, setWikipediaResults] = useState<WikipediaTitleSearchItem[]>([])
  const [wikipediaSearching, setWikipediaSearching] = useState(false)
  const [wikipediaLoading, setWikipediaLoading] = useState(false)
  const [wikipediaError, setWikipediaError] = useState('')
  const [wikipediaInfo, setWikipediaInfo] = useState('')
  const [wikipediaSelectedUrl, setWikipediaSelectedUrl] = useState('')
  const isWikipediaBusy = wikipediaSearching || wikipediaLoading
  const [downloadSearch, setDownloadSearch] = useState('')
  const [downloadSearchOpen, setDownloadSearchOpen] = useState(false)
  const downloadPickerRef = useRef<HTMLDivElement>(null)
  const [downloadDraft, setDownloadDraft] = useState<Record<DownloadVersion, Record<DownloadQuality, string>>>({
    subbed: { '360p': '', '480p': '', '720p': '', '1080p': '' },
    dubbed: { '360p': '', '480p': '', '720p': '', '1080p': '' },
    persian: { '360p': '', '480p': '', '720p': '', '1080p': '' },
  })
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [copy, setCopy] = useState<Record<string, SiteCopy>>(defaultCopy)
  const [persianCopy, setPersianCopy] = useState<Record<string, SiteCopy>>({})
  const [persianSeo, setPersianSeo] = useState<Record<string, PageSeo>>({})
  const [siteTranslationsReady, setSiteTranslationsReady] = useState(false)
  const [siteTranslationsError, setSiteTranslationsError] = useState('')
  const [branding, setBranding] = useState<SiteBranding>(defaultBranding)
  const [adsEnabled, setAdsEnabled] = useState(true)
  const [adsSettingsReady, setAdsSettingsReady] = useState(false)
  const [languageFonts, setLanguageFonts] = useState<LanguageFontSettings>({ en: null, fa: null })
  const [fontSettingsReady, setFontSettingsReady] = useState(false)
  const [fontSettingsError, setFontSettingsError] = useState('')
  const [fontUploading, setFontUploading] = useState<LanguageCode | null>(null)
  const [seo, setSeo] = useState<Record<string, PageSeo>>(defaultSeo)
  const isPersianAdmin = getCurrentLocale() === 'fa'

  useEffect(() => {
    const handleSidebarSelection = (event: Event) => {
      const nextTab = (event as CustomEvent<{ tab?: unknown }>).detail?.tab
      if (typeof nextTab !== 'string' || !adminTabGroups.some((group) => group.items.some(([key]) => key === nextTab))) return
      setTab(nextTab as AdminTab)
      setNotice('')
    }
    window.addEventListener('glacier:admin-tab-select', handleSidebarSelection)
    return () => window.removeEventListener('glacier:admin-tab-select', handleSidebarSelection)
  }, [])

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('glacier:admin-tab-changed', { detail: { tab } }))
  }, [tab])

  const activeCopy: Record<string, SiteCopy> = isPersianAdmin
    ? Object.fromEntries([...new Set([...Object.keys(defaultCopy), ...Object.keys(copy), ...Object.keys(persianCopy)])].map((key) => {
        const value = persianCopy[key] ?? { title: '', description: '' }
        const sharedDecorativeExtras = Object.fromEntries(
          ['number', 'symbol', 'accent'].flatMap((field) => {
            const extraValue = value.extras?.[field] ?? copy[key]?.extras?.[field]
            return extraValue === undefined ? [] : [[field, extraValue]]
          })
        )
        return [key, { ...value, extras: { ...(value.extras ?? {}), ...sharedDecorativeExtras } }]
      }))
    : copy
  const activeSeo = isPersianAdmin ? persianSeo : seo
  const [palette, setPalette] = useState<Palette>(getPalette())
  const [notice, setNotice] = useState('')
  const [adminDialog, setAdminDialog] = useState<AdminDialogContent | null>(null)
  const [statisticsOpen, setStatisticsOpen] = useState(false)
  const [statisticsLoading, setStatisticsLoading] = useState(false)
  const [statisticsError, setStatisticsError] = useState('')
  const [adminStatistics, setAdminStatistics] = useState<{ catalogueTitleCount: number; signedInAccountCount: number } | null>(null)
  const [pendingDeleteTitleId, setPendingDeleteTitleId] = useState<string | null>(null)
  const [pendingDeletePersonId, setPendingDeletePersonId] = useState<string | null>(null)
  const closeAdminDialog = useCallback(() => setAdminDialog(null), [])
  const [busy, setBusy] = useState(false)
  const [savingDownloadLinks, setSavingDownloadLinks] = useState(false)
  const isSaving = busy || savingDownloadLinks || savingPerson || fontUploading !== null
  const [initialDataReady, setInitialDataReady] = useState(false)
  const sortedTitles = useMemo(() => [...titles].sort((a, b) => b.year - a.year || (Date.parse(b.createdAt ?? '') || 0) - (Date.parse(a.createdAt ?? '') || 0) || a.title.localeCompare(b.title)), [titles])
  const filteredEditTitles = useMemo(() => sortedTitles.filter((item) => matchesTitleSearch(item, editSearch)), [sortedTitles, editSearch])
  const filteredDownloadTitles = useMemo(() => sortedTitles.filter((item) => matchesTitleSearch(item, downloadSearch)), [sortedTitles, downloadSearch])
  const selectedEditTitle = sortedTitles.find((item) => item.id === editTitleId)
  const selectedDownloadTitle = sortedTitles.find((item) => item.id === downloadTitleId)
  const castCount = people.filter((person) => person.role === 'actor').length
  const directorCount = people.filter((person) => person.role === 'director').length
  const filteredPeople = useMemo(() => {
    const query = personSearch.trim().toLocaleLowerCase()
    return [...people]
      .sort((a, b) => (Date.parse(b.created_at ?? '') || 0) - (Date.parse(a.created_at ?? '') || 0) || getPersonDisplayName(a).localeCompare(getPersonDisplayName(b)))
      .filter((person) => {
        const matchesRole = personRoleFilter === 'all' || person.role === personRoleFilter
        const matchesSearch = !query || getPersonDisplayName(person).toLocaleLowerCase().includes(query) || person.role.includes(query)
        return matchesRole && matchesSearch
      })
  }, [people, personSearch, personRoleFilter])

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

  useEffect(() => {
    if (!editSearchOpen) return
    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (editPickerRef.current && !editPickerRef.current.contains(event.target as Node)) {
        setEditSearchOpen(false)
      }
    }
    document.addEventListener('pointerdown', handleOutsidePointerDown)
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown)
  }, [editSearchOpen])

  useEffect(() => {
    if (!addModalOpen) return
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAddModalOpen(false)
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [addModalOpen])

  useEffect(() => {
    if (!personModalOpen) return
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPersonModalOpen(false)
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [personModalOpen])

  useEffect(() => {
    if (!statisticsOpen) return
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setStatisticsOpen(false)
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [statisticsOpen])

  const updateDraft: DraftUpdater = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }))
  const updateAddDraft: DraftUpdater = <K extends keyof Draft>(key: K, value: Draft[K]) => setAddDraft((current) => ({ ...current, [key]: value }))
  const openAddTitleModal = (fromWikipedia: boolean) => {
    setAddDraft(emptyDraft)
    setNotice('')
    setAddFromWikipediaMode(fromWikipedia)
    setWikipediaQuery('')
    setWikipediaResults([])
    setWikipediaError('')
    setWikipediaInfo('')
    setWikipediaSelectedUrl('')
    setWikipediaSearching(false)
    setWikipediaLoading(false)
    setAddModalOpen(true)
  }
  const searchWikipediaCatalog = async () => {
    if (!wikipediaQuery.trim()) return
    setWikipediaSearching(true)
    setWikipediaError('')
    setWikipediaResults([])
    setWikipediaInfo('')
    setWikipediaSelectedUrl('')
    try {
      const results = await searchWikipediaTitleCatalog(wikipediaQuery)
      setWikipediaResults(results)
      if (results.length === 0) setWikipediaInfo('No Wikipedia articles matched that search.')
    } catch (error) {
      setWikipediaError(error instanceof Error ? error.message : 'Wikipedia could not be searched.')
    } finally {
      setWikipediaSearching(false)
    }
  }
  const quickAddPerson = async (fullName: string, role: PersonRole): Promise<Person> => {
    if (!supabase || !peopleDirectoryReady) throw new Error('The Cast directory is not available.')
    setQuickAddOperations((current) => current + 1)
    try {
      const cleanedName = fullName.trim().replace(/\s+/g, ' ')
      if (!cleanedName) throw new Error('Enter a person’s name.')
      const normalizedName = normalizeSearchText(cleanedName)
      const existing = people.find((person) => person.role === role && normalizeSearchText(getPersonDisplayName(person)) === normalizedName)
      if (existing) return existing

      const nameParts = cleanedName.split(' ')
      const firstName = nameParts.shift() ?? cleanedName
      const { data, error } = await supabase.from('people').insert({
        first_name: firstName,
        family_name: nameParts.join(' '),
        profile_poster_url: null,
        role,
        updated_at: new Date().toISOString(),
      }).select('id,first_name,family_name,profile_poster_url,role,created_at').single()
      if (error || !data) throw new Error(error?.message || 'The person could not be added.')
      const savedPerson = data as Person
      setPeople((current) => current.some((person) => person.id === savedPerson.id)
        ? current
        : [...current, savedPerson].sort((a, b) => getPersonDisplayName(a).localeCompare(getPersonDisplayName(b))))
      return savedPerson
    } finally {
      setQuickAddOperations((current) => Math.max(0, current - 1))
    }
  }

  const selectWikipediaCatalogTitle = async (item: WikipediaTitleSearchItem) => {
    setWikipediaLoading(true)
    setWikipediaError('')
    setWikipediaInfo('Loading article details from Wikipedia and Wikidata…')
    try {
      const details = await fetchWikipediaTitleDetails(item)
      const createdPeople: Person[] = []
      const failedPeople: string[] = []
      const resolveTopCredits = async (names: string[], role: PersonRole, limit: number) => {
        const selected: Person[] = []
        for (const name of names.slice(0, limit)) {
          const normalizedName = normalizeSearchText(name)
          if (!normalizedName || selected.some((person) => normalizeSearchText(getPersonDisplayName(person)) === normalizedName)) continue
          const existing = [...people, ...createdPeople].find((person) =>
            person.role === role && normalizeSearchText(getPersonDisplayName(person)) === normalizedName)
          if (existing) {
            selected.push(existing)
          } else if (peopleDirectoryReady) {
            try {
              const created = await quickAddPerson(name, role)
              createdPeople.push(created)
              selected.push(created)
            } catch {
              failedPeople.push(name)
            }
          }
        }
        return selected
      }
      const selectedActors = await resolveTopCredits(details.actorNames, 'actor', 3)
      const selectedDirectors = await resolveTopCredits(details.directorNames, 'director', 2)
      const actorIds = selectedActors.map((person) => person.id)
      const directorIds = selectedDirectors.map((person) => person.id)
      const selectedActorNames = peopleDirectoryReady ? selectedActors.map(getPersonDisplayName) : details.actorNames.slice(0, 3)
      const selectedDirectorNames = peopleDirectoryReady ? selectedDirectors.map(getPersonDisplayName) : details.directorNames.slice(0, 2)
      setAddDraft((current) => ({
        ...current,
        title: details.title || current.title,
        persianTitle: details.persianTitle || current.persianTitle,
        persianGenre: details.persianGenre || current.persianGenre,
        kind: details.kind,
        year: details.year || current.year,
        genre: details.genre || current.genre,
        short_description: details.short_description || current.short_description,
        full_description: details.full_description || current.full_description,
        persianShortDescription: details.persianShortDescription || current.persianShortDescription,
        persianFullDescription: details.persianFullDescription || current.persianFullDescription,
        poster_url: details.poster_url || current.poster_url,
        actorIds,
        directorIds,
        actors: selectedActorNames.join('\n'),
        director: selectedDirectorNames.join('\n'),
      }))
      setWikipediaResults([])
      setWikipediaQuery(item.title)
      setWikipediaSelectedUrl(item.url)
      setWikipediaInfo('Filled the title form from ' + item.language.toUpperCase() + ' Wikipedia. ' +
        (peopleDirectoryReady
          ? 'Selected ' + actorIds.length + ' actor(s) and ' + directorIds.length + ' director(s); added ' + createdPeople.length + ' missing people to the Cast directory.'
          : 'The Cast directory is unavailable, so available names were placed in the text fields.') +
        (failedPeople.length ? ' Could not add: ' + failedPeople.join(', ') + '.' : ''))
    } catch (error) {
      setWikipediaError(error instanceof Error ? error.message : 'The Wikipedia article could not be loaded.')
      setWikipediaInfo('')
    } finally {
      setWikipediaLoading(false)
    }
  }
  const selectEditTitle = (id: string) => {
    const item = sortedTitles.find((title) => title.id === id)
    if (!item) return
    setEditTitleId(item.id)
    const titleCredits = titlePeopleByTitle[item.id] ?? { actorIds: [], directorIds: [] }
    setDraft({ slug: item.slug, title: item.title, persianTitle: item.persianTitle ?? '', persianGenre: item.persianGenre ?? '', persianDisplayMode: item.persianDisplayMode ?? 'persian_only', persianShortDescription: item.persianShortDescription ?? '', persianFullDescription: item.persianFullDescription ?? '', kind: item.kind, year: item.year, genre: item.genre, short_description: item.short_description, full_description: item.full_description, actors: item.actors, director: item.director, actorIds: titleCredits.actorIds, directorIds: titleCredits.directorIds, poster_url: item.poster_url, banner_url: item.banner_url ?? null, featured: item.featured, persianOriginal: item.persianOriginal ?? false })
    setEditSearch('')
    setEditSearchOpen(false)
  }

  const loadData = async () => {
    if (!supabase) {
      setInitialDataReady(true)
      return
    }
    try {
      const [catalogResult, sectionResult, pageResult, settingsResult, adsSettingsResult, downloadResult, peopleResult, titlePeopleResult, titleTranslationsResult, persianGenreResult, sectionTranslationsResult, pageTranslationsResult, fontsResult] = await Promise.all([
        supabase.from('titles').select('id,slug,title,kind,release_year,genre,short_description,full_description,actors,director,poster_url,banner_url,featured,persian_original,created_at').order('release_year', { ascending: false }).order('created_at', { ascending: false }),
        supabase.from('site_sections').select('section_key,title,description,eyebrow,button_text,supporting_text,extra_copy'),
        supabase.from('site_pages').select('slug,seo_title,seo_description'),
        supabase.from('site_settings').select('palette,site_name,site_name_fa,brand_icon,brand_tagline').eq('id', true).maybeSingle(),
        supabase.from('site_settings').select('ads_enabled').eq('id', true).maybeSingle(),
        supabase.from('title_download_links').select('title_id,version,quality,url'),
        supabase.from('people').select('id,first_name,family_name,profile_poster_url,role,created_at').order('created_at', { ascending: false }),
        supabase.from('title_people').select('title_id,person_id,sort_order').order('sort_order'),
        supabase.from('title_translations').select('title_id,language_code,display_title,display_mode,short_description,full_description').eq('language_code', 'fa'),
        supabase.from('title_translations').select('title_id,persian_genre').eq('language_code', 'fa'),
        supabase.from('site_section_translations').select('section_key,language_code,title,description,eyebrow,button_text,supporting_text,extra_copy').eq('language_code', 'fa'),
        supabase.from('site_page_translations').select('page_slug,language_code,seo_title,seo_description').eq('language_code', 'fa'),
        supabase.from('site_language_fonts').select('language_code,font_url,font_name,storage_path,file_format'),
      ])
      const failure = catalogResult.error || sectionResult.error || pageResult.error || settingsResult.error || downloadResult.error
      if (failure) {
        setNotice('Could not load saved settings: ' + failure.message)
        return
      }
      setTitleTranslationsReady(!titleTranslationsResult.error)
      setTitleTranslationsError(titleTranslationsResult.error?.message ?? '')
      setPersianGenreColumnReady(!persianGenreResult.error)
      const persianGenreByTitle = new Map((persianGenreResult.data ?? []).map((row) => [row.title_id, row.persian_genre ?? '']))
      setSiteTranslationsReady(!sectionTranslationsResult.error && !pageTranslationsResult.error)
      setSiteTranslationsError(sectionTranslationsResult.error?.message || pageTranslationsResult.error?.message || '')
      const translationByTitle = new Map((titleTranslationsResult.data ?? []).map((row) => [row.title_id, row] as const))
      const loadedTitles = (catalogResult.data ?? []).map((item) => {
        const translation = translationByTitle.get(item.id)
        return { id: item.id, slug: item.slug, title: item.title, persianTitle: translation?.display_title ?? '', persianGenre: persianGenreByTitle.get(item.id) ?? '', persianDisplayMode: (translation?.display_mode as 'persian_only' | 'original_and_persian' | undefined) ?? 'persian_only', persianShortDescription: translation?.short_description ?? '', persianFullDescription: translation?.full_description ?? '', kind: item.kind, year: item.release_year ?? 0, genre: item.genre, short_description: item.short_description ?? '', full_description: item.full_description ?? '', actors: item.actors ?? '', director: item.director ?? '', poster_url: item.poster_url, banner_url: item.banner_url ?? null, featured: item.featured, persianOriginal: item.persian_original === true, createdAt: item.created_at ?? undefined }
      })
      setTitles(loadedTitles)
      if (peopleResult.error || titlePeopleResult.error) {
        setPeopleDirectoryReady(false)
        setPeopleSetupError(peopleResult.error?.message || titlePeopleResult.error?.message || 'Cast setup is not available yet.')
        setPeople([])
        setTitlePeopleByTitle({})
      } else {
        const loadedPeople = (peopleResult.data ?? []) as Person[]
        setPeople(loadedPeople)
        setPeopleDirectoryReady(true)
        setPeopleSetupError('')
        const personById = new Map(loadedPeople.map((person) => [person.id, person]))
        const creditsByTitle: Record<string, { actorIds: string[]; directorIds: string[] }> = {}
        for (const credit of titlePeopleResult.data ?? []) {
          const person = personById.get(credit.person_id)
          if (!person) continue
          creditsByTitle[credit.title_id] ??= { actorIds: [], directorIds: [] }
          creditsByTitle[credit.title_id][person.role === 'actor' ? 'actorIds' : 'directorIds'].push(person.id)
        }
        setTitlePeopleByTitle(creditsByTitle)
      }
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
      setDownloadTitleId((current) => loadedTitles.some((item) => item.id === current) ? current : '')
      const hiddenExtras: Record<string, string[]> = {
        categories: ['allFilterLabel', 'moviesFilterLabel', 'seriesFilterLabel', 'allHeading', 'moviesHeading', 'seriesHeading', 'searchPlaceholder', 'resultSingular', 'resultPlural', 'emptyMessage'],
      }
      const nextCopy = { ...defaultCopy }
      for (const item of sectionResult.data ?? []) {
        if (item.section_key === 'loading') continue
        const fallback = defaultCopy[item.section_key] ?? { title: '', description: '' }
        const savedExtras = Object.fromEntries(
          Object.entries((item.extra_copy ?? {}) as Record<string, string>)
            .filter(([, value]) => typeof value !== 'string' || value.trim().length > 0)
        )
        const extras = Object.fromEntries(
          Object.entries({ ...(fallback.extras ?? {}), ...savedExtras })
            .filter(([field]) => !hiddenExtras[item.section_key]?.includes(field))
        )
        nextCopy[item.section_key] = {
          ...fallback,
          title: item.title?.trim() ? item.title : fallback.title,
          description: item.description?.trim() ? item.description : fallback.description,
          eyebrow: item.eyebrow?.trim() ? item.eyebrow : fallback.eyebrow || '',
          buttonText: item.button_text?.trim() ? item.button_text : fallback.buttonText || '',
          supportingText: item.supporting_text?.trim() ? item.supporting_text : fallback.supportingText || '',
          extras,
        }
      }
      setCopy(nextCopy)
      // Seed the Persian editor from the English copy currently loaded from
      // Supabase (including administrator edits), using the same translations
      // visitors see. Saved Persian database values then take precedence field by field.
      const nextPersianCopy: Record<string, SiteCopy> = Object.fromEntries(
        Object.entries(nextCopy).map(([sectionKey, fallback]) => [
          sectionKey,
          {
            ...fallback,
            title: translate(fallback.title),
            description: translate(fallback.description),
            eyebrow: fallback.eyebrow === undefined ? '' : translate(fallback.eyebrow),
            buttonText: fallback.buttonText === undefined ? '' : translate(fallback.buttonText),
            supportingText: fallback.supportingText === undefined ? '' : translate(fallback.supportingText),
            extras: Object.fromEntries(
              Object.entries(fallback.extras ?? {}).map(([field, value]) => [field, translate(value)])
            ),
          },
        ])
      )
      for (const item of sectionTranslationsResult.data ?? []) {
        const fallback = nextPersianCopy[item.section_key] ?? { title: '', description: '' }
        const savedExtras = Object.fromEntries(
          Object.entries((item.extra_copy ?? {}) as Record<string, string>)
            .filter(([, value]) => typeof value !== 'string' || value.trim().length > 0)
        )
        nextPersianCopy[item.section_key] = {
          ...fallback,
          title: item.title?.trim() ? item.title : fallback.title,
          description: item.description?.trim() ? item.description : fallback.description,
          eyebrow: item.eyebrow?.trim() ? item.eyebrow : fallback.eyebrow || '',
          buttonText: item.button_text?.trim() ? item.button_text : fallback.buttonText || '',
          supportingText: item.supporting_text?.trim() ? item.supporting_text : fallback.supportingText || '',
          extras: { ...(fallback.extras ?? {}), ...savedExtras },
        }
      }
      setPersianCopy(nextPersianCopy)
      const nextSeo = { ...defaultSeo }
      for (const item of pageResult.data ?? []) nextSeo[item.slug] = { title: item.seo_title, description: item.seo_description }
      setSeo(nextSeo)
      const nextPersianSeo: Record<string, PageSeo> = {}
      for (const item of pageTranslationsResult.data ?? []) nextPersianSeo[item.page_slug] = { title: item.seo_title ?? '', description: item.seo_description ?? '' }
      setPersianSeo(nextPersianSeo)
      setFontSettingsReady(!fontsResult.error)
      setFontSettingsError(fontsResult.error?.message ?? '')
      const nextLanguageFonts: LanguageFontSettings = { en: null, fa: null }
      for (const row of (fontsResult.data ?? []) as LanguageFontRecord[]) {
        if (row.language_code === 'en' || row.language_code === 'fa') nextLanguageFonts[row.language_code] = row
      }
      setLanguageFonts(nextLanguageFonts)
      if (settingsResult.data?.palette) setPalette(settingsResult.data.palette as Palette)
      if (settingsResult.data) setBranding({ name: settingsResult.data.site_name || defaultBranding.name, nameFa: settingsResult.data.site_name_fa ?? '', icon: (settingsResult.data.brand_icon || defaultBranding.icon) as BrandIcon, tagline: settingsResult.data.brand_tagline ?? defaultBranding.tagline })
      if (!adsSettingsResult.error && adsSettingsResult.data) {
        const enabled = adsSettingsResult.data.ads_enabled !== false
        setAdsSettingsReady(true)
        setAdsEnabled(enabled)
        setAdsEnabledGlobally(enabled)
      } else {
        setAdsSettingsReady(false)
        setAdsEnabled(true)
        // Keep the existing presentation until the visibility migration is applied.
        setAdsEnabledGlobally(true)
      }
    } catch (error) {
      setNotice('Could not load saved settings: ' + (error instanceof Error ? error.message : 'Please try again.'))
    } finally {
      setInitialDataReady(true)
    }
  }

  useEffect(() => { void loadData() }, [])

  const startNewPerson = () => {
    setSelectedPersonId('')
    setPersonDraft({ first_name: '', family_name: '', profile_poster_url: '', role: 'actor' })
    setPersonModalOpen(true)
  }

  const selectPersonForEdit = (person: Person) => {
    setSelectedPersonId(person.id)
    setPersonDraft({
      first_name: person.first_name,
      family_name: person.family_name,
      profile_poster_url: person.profile_poster_url ?? '',
      role: person.role,
    })
    setPersonModalOpen(true)
  }

  const savePerson = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    const firstName = personDraft.first_name.trim()
    const familyName = personDraft.family_name.trim()
    if (!firstName) return
    setSavingPerson(true)
    let outcome: AdminDialogContent | null = null
    try {
      const payload = {
        first_name: firstName,
        family_name: familyName,
        profile_poster_url: personDraft.profile_poster_url.trim() || null,
        role: personDraft.role,
        updated_at: new Date().toISOString(),
      }
      const result = selectedPersonId
        ? await supabase.from('people').update(payload).eq('id', selectedPersonId).select('id,first_name,family_name,profile_poster_url,role,created_at').single()
        : await supabase.from('people').insert(payload).select('id,first_name,family_name,profile_poster_url,role,created_at').single()

      if (result.error || !result.data) {
        outcome = { variant: 'error', title: 'Person could not be saved', message: result.error?.message || 'Please try again.' }
      } else {
        const savedPerson = result.data as Person
        setPeople((current) => [...current.filter((person) => person.id !== savedPerson.id), savedPerson].sort((a, b) => (Date.parse(b.created_at ?? '') || 0) - (Date.parse(a.created_at ?? '') || 0) || getPersonDisplayName(a).localeCompare(getPersonDisplayName(b))))
        setSelectedPersonId(savedPerson.id)
        setPersonDraft({
          first_name: savedPerson.first_name,
          family_name: savedPerson.family_name,
          profile_poster_url: savedPerson.profile_poster_url ?? '',
          role: savedPerson.role,
        })
        await loadData()
        setPersonModalOpen(false)
        outcome = { variant: 'success', title: selectedPersonId ? 'Person updated!' : 'Person added!', message: getPersonDisplayName(savedPerson) + ' is ready to assign to titles.' }
      }
    } catch (error) {
      outcome = { variant: 'error', title: 'Person could not be saved', message: error instanceof Error ? error.message : 'Please try again.' }
    } finally {
      setSavingPerson(false)
    }
    if (outcome) setAdminDialog(outcome)
  }

  const saveTitle = async (event: React.FormEvent<HTMLFormElement>, mode: 'add' | 'edit') => {
    event.preventDefault()
    const formDraft = mode === 'edit' ? draft : addDraft
    const targetId = mode === 'edit' ? editTitleId : null
    if (!supabase || (mode === 'edit' && !targetId) || (mode === 'add' && (quickAddOperations > 0 || isWikipediaBusy))) return
    setBusy(true)
    setNotice('')

    let outcome: AdminDialogContent | null = null
    try {
      const normalizedTitle = formDraft.title.trim()
      const originalTitle = targetId ? titles.find((item) => item.id === targetId) : undefined
      let slug = originalTitle?.title.trim() === normalizedTitle && originalTitle.slug
        ? originalTitle.slug
        : slugifyTitle(normalizedTitle)

      const { data: slugRows, error: slugLookupError } = await supabase.from('titles').select('id').eq('slug', slug)
      if (slugLookupError) {
        outcome = { variant: 'error', title: 'Could not save', message: slugLookupError.message }
      } else {
        const slugConflict = (slugRows ?? []).some((row) => row.id !== targetId)
        let yearLookupErrorMessage: string | null = null

        if (slugConflict) {
          const yearSlug = slug + '-' + formDraft.year
          const { data: yearRows, error: yearLookupError } = await supabase.from('titles').select('id').eq('slug', yearSlug)
          if (yearLookupError) {
            yearLookupErrorMessage = yearLookupError.message
          } else {
            slug = yearSlug
            if ((yearRows ?? []).some((row) => row.id !== targetId)) {
              slug = yearSlug + '-' + crypto.randomUUID().slice(0, 8)
            }
          }
        }

        if (yearLookupErrorMessage) {
          outcome = { variant: 'error', title: 'Could not save', message: yearLookupErrorMessage }
        } else {
          const actorNames = peopleDirectoryReady
            ? formDraft.actorIds.map((id) => people.find((person) => person.id === id)).filter((person): person is Person => Boolean(person)).map(getPersonDisplayName)
            : formDraft.actors.split(/\r?\n/).map((name) => name.trim()).filter(Boolean)
          const directorNames = peopleDirectoryReady
            ? formDraft.directorIds.map((id) => people.find((person) => person.id === id)).filter((person): person is Person => Boolean(person)).map(getPersonDisplayName)
            : formDraft.director.split(/\r?\n/).map((name) => name.trim()).filter(Boolean)
          const payload = { title: normalizedTitle, slug, kind: formDraft.kind, release_year: formDraft.year, genre: formDraft.genre, short_description: formDraft.short_description, full_description: formDraft.full_description, actors: actorNames.join('\n'), director: directorNames.join('\n'), description: formDraft.short_description, poster_url: formDraft.poster_url, banner_url: formDraft.banner_url, featured: formDraft.featured, persian_original: Boolean(formDraft.persianOriginal) }

          let savedTitleId = targetId
          let titleSaveError: string | null = null
          if (targetId) {
            const { error } = await supabase.from('titles').update(payload).eq('id', targetId)
            titleSaveError = error?.message ?? null
          } else {
            const { data: insertedTitle, error } = await supabase.from('titles').insert(payload).select('id').single()
            titleSaveError = error?.message ?? null
            savedTitleId = insertedTitle?.id ?? null
          }

          if (titleSaveError || !savedTitleId) {
            outcome = { variant: 'error', title: 'Save failed', message: titleSaveError || 'The title was saved without returning its identifier.' }
          } else {
            let creditSaveError = ''
            let titleTranslationSaveError = ''
            const persianTitle = (formDraft.persianTitle ?? '').trim()
            const persianGenre = (formDraft.persianGenre ?? '').trim()
            const persianShortDescription = (formDraft.persianShortDescription ?? '').trim()
            const persianFullDescription = (formDraft.persianFullDescription ?? '').trim()
            const hasPersianContent = Boolean(persianTitle || persianGenre || persianShortDescription || persianFullDescription)
            if (hasPersianContent || titleTranslationsReady) {
              const translationResult = hasPersianContent
                ? await supabase.from('title_translations').upsert({
                    title_id: savedTitleId,
                    language_code: 'fa',
                    display_title: persianTitle,
                    display_mode: formDraft.persianDisplayMode ?? 'persian_only',
                    ...(persianGenreColumnReady ? { persian_genre: persianGenre } : {}),
                    short_description: persianShortDescription,
                    full_description: persianFullDescription,
                  }, { onConflict: 'title_id,language_code' })
                : await supabase.from('title_translations').delete().eq('title_id', savedTitleId).eq('language_code', 'fa')
              titleTranslationSaveError = translationResult.error?.message ?? (persianGenre && !persianGenreColumnReady ? 'The Persian genre field is not saved yet. Apply supabase/migrations/202612290001_title_persian_genres.sql, then save again.' : '')
            }
            if (peopleDirectoryReady) {
              const { error: clearCreditsError } = await supabase.from('title_people').delete().eq('title_id', savedTitleId)
              if (clearCreditsError) {
                creditSaveError = clearCreditsError.message
              } else {
                const creditRows = [
                  ...formDraft.actorIds.map((person_id, sort_order) => ({ title_id: savedTitleId, person_id, sort_order })),
                  ...formDraft.directorIds.map((person_id, sort_order) => ({ title_id: savedTitleId, person_id, sort_order })),
                ]
                if (creditRows.length > 0) {
                  const { error: insertCreditsError } = await supabase.from('title_people').insert(creditRows)
                  if (insertCreditsError) creditSaveError = insertCreditsError.message
                }
              }
            }
            if (mode === 'add') {
              setAddDraft(emptyDraft)
              setAddModalOpen(false)
            }
            await loadData()
            window.dispatchEvent(new Event('glacier:catalogue-updated'))
            outcome = creditSaveError
              ? { variant: 'error', title: 'Title saved, credits need attention', message: 'The title details were saved, but its cast/director selections could not be updated: ' + creditSaveError }
              : titleTranslationSaveError
                ? { variant: 'error', title: 'Title saved, Persian translation needs attention', message: 'The English title was saved, but the Persian fields could not be saved. Apply the localization migration and try again: ' + titleTranslationSaveError }
                : { variant: 'success', title: mode === 'edit' ? 'Updated!' : 'Added!', message: mode === 'edit' ? 'Title, credits, and translations saved.' : 'Title, credits, and translations added to your catalogue.' }
          }
        }
      }
    } catch (error) {
      outcome = { variant: 'error', title: 'Save failed', message: error instanceof Error ? error.message : 'Please try again.' }
    } finally {
      setBusy(false)
    }

    if (outcome) setAdminDialog(outcome)
  }

  const deleteTitle = async (id: string) => {
    if (!supabase) return
    setBusy(true)
    let outcome: AdminDialogContent | null = null
    try {
      const { error } = await supabase.from('titles').delete().eq('id', id)
      if (error) {
        outcome = { variant: 'error', title: 'Delete failed', message: error.message }
      } else {
        if (editTitleId === id) { setEditTitleId(''); setDraft(emptyDraft) }
        await loadData()
        window.dispatchEvent(new Event('glacier:catalogue-updated'))
        outcome = { variant: 'success', title: 'Deleted!', message: 'Title removed from your catalogue.' }
      }
    } catch (error) {
      outcome = { variant: 'error', title: 'Delete failed', message: error instanceof Error ? error.message : 'Please try again.' }
    } finally {
      setBusy(false)
    }
    if (outcome) setAdminDialog(outcome)
  }

  const deletePerson = async (id: string) => {
    if (!supabase) return
    const person = people.find((item) => item.id === id)
    if (!person) return

    const personName = getPersonDisplayName(person)
    const normalizedName = normalizeSearchText(personName)
    setSavingPerson(true)
    let outcome: AdminDialogContent | null = null

    try {
      // Remove the duplicated legacy text credit too, so no name is left behind
      // after the normalized people/title_people records are deleted.
      if (person.role === 'actor') {
        const { data: legacyTitles, error: lookupError } = await supabase.from('titles').select('id,actors')
        if (lookupError) throw lookupError
        for (const title of legacyTitles ?? []) {
          const retainedNames = (title.actors ?? '').split(/\r?\n/)
            .filter((name: string) => normalizeSearchText(name) !== normalizedName)
          const nextActors = retainedNames.join('\n')
          if (nextActors !== (title.actors ?? '')) {
            const { error } = await supabase.from('titles').update({ actors: nextActors }).eq('id', title.id)
            if (error) throw error
          }
        }
      } else {
        const { data: legacyTitles, error: lookupError } = await supabase.from('titles').select('id,director')
        if (lookupError) throw lookupError
        for (const title of legacyTitles ?? []) {
          const retainedNames = (title.director ?? '').split(/\r?\n/)
            .filter((name: string) => normalizeSearchText(name) !== normalizedName)
          const nextDirectors = retainedNames.join('\n')
          if (nextDirectors !== (title.director ?? '')) {
            const { error } = await supabase.from('titles').update({ director: nextDirectors }).eq('id', title.id)
            if (error) throw error
          }
        }
      }

      // The people_directory migration defines ON DELETE CASCADE on title_people.person_id.
      const { data: deletedPerson, error: deleteError } = await supabase
        .from('people')
        .delete()
        .eq('id', id)
        .select('id')
        .maybeSingle()
      if (deleteError) throw deleteError
      if (!deletedPerson) throw new Error('The person was not deleted. Check your admin permissions and try again.')

      setPeople((current) => current.filter((item) => item.id !== id))
      setTitlePeopleByTitle((current) => Object.fromEntries(
        Object.entries(current).map(([titleId, credits]) => [
          titleId,
          {
            actorIds: credits.actorIds.filter((personId) => personId !== id),
            directorIds: credits.directorIds.filter((personId) => personId !== id),
          },
        ]),
      ))
      if (selectedPersonId === id) {
        setPersonModalOpen(false)
        setSelectedPersonId('')
      }
      await loadData()
      window.dispatchEvent(new Event('glacier:catalogue-updated'))
      outcome = {
        variant: 'success',
        title: 'Person deleted',
        message: 'Deleted successfully.',
      }
    } catch (error) {
      outcome = {
        variant: 'error',
        title: 'Person could not be deleted',
        message: error instanceof Error ? error.message : 'Please try again.',
      }
    } finally {
      setSavingPerson(false)
    }

    if (outcome) setAdminDialog(outcome)
  }

  const requestDeleteTitle = (id: string) => {
    setPendingDeletePersonId(null)
    setPendingDeleteTitleId(id)
    setAdminDialog({
      variant: 'confirm-delete',
      title: 'Delete this title permanently?',
      message: 'This title will be permanently removed.',
    })
  }

  const requestDeletePerson = (person: Person) => {
    setPendingDeleteTitleId(null)
    setPendingDeletePersonId(person.id)
    setAdminDialog({
      variant: 'confirm-delete',
      title: 'Permanently delete ' + getPersonDisplayName(person) + '?',
      message: 'This permanently removes the person and their title credits.',
    })
  }

  const confirmPendingDelete = () => {
    const titleId = pendingDeleteTitleId
    const personId = pendingDeletePersonId
    setPendingDeleteTitleId(null)
    setPendingDeletePersonId(null)
    setAdminDialog(null)
    if (titleId) void deleteTitle(titleId)
    else if (personId) void deletePerson(personId)
  }

  useEffect(() => {
    const links = downloadLinks[downloadTitleId] ?? {}
    const subbed = links.subbed ?? {}
    const dubbed = links.dubbed ?? {}
    const persian = links.persian ?? {}
    setDownloadDraft({
      subbed: { '360p': subbed['360p'] ?? '', '480p': subbed['480p'] ?? '', '720p': subbed['720p'] ?? '', '1080p': subbed['1080p'] ?? '' },
      dubbed: { '360p': dubbed['360p'] ?? '', '480p': dubbed['480p'] ?? '', '720p': dubbed['720p'] ?? '', '1080p': dubbed['1080p'] ?? '' },
      persian: { '360p': persian['360p'] ?? '', '480p': persian['480p'] ?? '', '720p': persian['720p'] ?? '', '1080p': persian['1080p'] ?? '' },
    })
  }, [downloadTitleId, downloadLinks, selectedDownloadTitle?.persianOriginal])

  const saveDownloadLinks = async () => {
    if (!supabase || !downloadTitleId || savingDownloadLinks) return
    setSavingDownloadLinks(true)
    setNotice('')

    let outcome: AdminDialogContent | null = null
    try {
      const allowedVersions = selectedDownloadTitle?.persianOriginal ? ['persian'] as DownloadVersion[] : standardDownloadVersions
      const rows = allowedVersions.flatMap((version) => downloadQualities.flatMap((quality) => {
        const url = downloadDraft[version][quality].trim()
        return url ? [{ title_id: downloadTitleId, version, quality, url }] : []
      }))
      const { error: saveError } = rows.length
        ? await supabase.from('title_download_links').upsert(rows, { onConflict: 'title_id,version,quality' })
        : { error: null }

      if (saveError) {
        outcome = { variant: 'error', title: 'Save failed', message: saveError.message }
      } else {
        let clearFailure: string | null = null
        for (const version of downloadVersions) {
          for (const quality of downloadQualities) {
            if (allowedVersions.includes(version) && downloadDraft[version][quality].trim()) continue
            const { error } = await supabase.from('title_download_links')
              .delete()
              .eq('title_id', downloadTitleId)
              .eq('version', version)
              .eq('quality', quality)
            if (error) {
              clearFailure = error.message
              break
            }
          }
          if (clearFailure) break
        }

        if (clearFailure) {
          await loadData()
          outcome = { variant: 'error', title: 'Save failed', message: clearFailure }
        } else {
          const nextVersions: Partial<Record<DownloadVersion, Partial<Record<DownloadQuality, string>>>> = {
            subbed: {},
            dubbed: {},
            persian: {},
          }
          for (const row of rows) nextVersions[row.version]![row.quality] = row.url
          setDownloadLinks((current) => ({ ...current, [downloadTitleId]: nextVersions }))
          outcome = { variant: 'success', title: 'Saved!', message: 'Download links updated.' }
        }
      }
    } catch (error) {
      outcome = { variant: 'error', title: 'Save failed', message: error instanceof Error ? error.message : 'Please try again.' }
    } finally {
      setSavingDownloadLinks(false)
    }

    if (outcome) setAdminDialog(outcome)
  }

  const saveCopy = async () => {
    if (!supabase) return
    setBusy(true)
    let outcome: AdminDialogContent | null = null
    try {
      if (isPersianAdmin) {
        if (!siteTranslationsReady) {
          outcome = { variant: 'error', title: 'Persian translations need setup', message: 'Apply the Glacier localization migration before saving Persian section content. ' + siteTranslationsError }
        } else {
          const sectionKeys = [...new Set([...Object.keys(defaultCopy), ...Object.keys(persianCopy)])]
          const rows = sectionKeys.map((section_key) => {
            const value = persianCopy[section_key] ?? { title: '', description: '' }
            return {
              section_key,
              language_code: 'fa',
              title: value.title ?? '',
              description: value.description ?? '',
              eyebrow: value.eyebrow ?? '',
              button_text: value.buttonText ?? '',
              supporting_text: value.supportingText ?? '',
              extra_copy: value.extras ?? {},
            }
          })
          const { error } = await supabase.from('site_section_translations').upsert(rows, { onConflict: 'section_key,language_code' })
          if (error) outcome = { variant: 'error', title: 'Save failed', message: error.message }
          else {
            window.dispatchEvent(new Event('glacier:site-copy-updated'))
            outcome = { variant: 'success', title: 'Saved!', message: 'Persian page content is updated.' }
          }
        }
      } else {
        const rows = Object.entries(copy).map(([section_key, value], sort_order) => ({
          page_slug: section_key === 'categories' ? 'categories' : 'home',
          section_key, title: value.title, description: value.description,
          eyebrow: value.eyebrow ?? '', button_text: value.buttonText ?? '',
          supporting_text: value.supportingText ?? '', extra_copy: value.extras ?? {}, sort_order,
        }))
        const { error } = await supabase.from('site_sections').upsert(rows, { onConflict: 'page_slug,section_key' })
        if (error) outcome = { variant: 'error', title: 'Save failed', message: error.message }
        else {
          window.dispatchEvent(new Event('glacier:site-copy-updated'))
          outcome = { variant: 'success', title: 'Saved!', message: 'Your page content is updated.' }
        }
      }
    } catch (error) {
      outcome = { variant: 'error', title: 'Save failed', message: error instanceof Error ? error.message : 'Please try again.' }
    } finally {
      setBusy(false)
    }
    if (outcome) setAdminDialog(outcome)
  }

  const saveSeo = async () => {
    if (!supabase) return
    if (isPersianAdmin && !siteTranslationsReady) {
      setAdminDialog({ variant: 'error', title: 'Persian translations need setup', message: 'Apply the Glacier localization migration before saving Persian SEO. ' + siteTranslationsError })
      return
    }
    setBusy(true)
    let outcome: AdminDialogContent | null = null
    try {
      if (isPersianAdmin) {
        const rows = Object.entries(persianSeo)
          .filter(([slug]) => slug !== 'privacy-policy' && slug !== 'terms-of-service' && slug !== 'admin')
          .map(([page_slug, value]) => ({
            page_slug, language_code: 'fa', seo_title: value.title ?? '', seo_description: value.description ?? '',
          }))
        const { error } = await supabase.from('site_page_translations').upsert(rows, { onConflict: 'page_slug,language_code' })
        if (error) outcome = { variant: 'error', title: 'Save failed', message: error.message }
        else {
          window.dispatchEvent(new Event('glacier:seo-updated'))
          outcome = { variant: 'success', title: 'Saved!', message: 'Persian SEO settings updated.' }
        }
      } else {
        const rows = Object.entries(seo)
          .filter(([slug]) => slug !== 'privacy-policy' && slug !== 'terms-of-service' && slug !== 'admin')
          .map(([slug, value]) => ({ slug, seo_title: value.title, seo_description: value.description }))
        const { error } = await supabase.from('site_pages').upsert(rows, { onConflict: 'slug' })
        if (error) outcome = { variant: 'error', title: 'Save failed', message: error.message }
        else {
          window.dispatchEvent(new Event('glacier:seo-updated'))
          outcome = { variant: 'success', title: 'Saved!', message: 'English SEO settings updated.' }
        }
      }
    } catch (error) {
      outcome = { variant: 'error', title: 'Save failed', message: error instanceof Error ? error.message : 'Please try again.' }
    } finally {
      setBusy(false)
    }
    if (outcome) setAdminDialog(outcome)
  }

  const updateCopyField = (key: string, field: 'title' | 'description' | 'eyebrow' | 'buttonText' | 'supportingText', value: string) => {
    const update = (current: Record<string, SiteCopy>) => ({
      ...current,
      [key]: { ...(current[key] ?? { title: '', description: '' }), [field]: value },
    })
    if (isPersianAdmin) setPersianCopy(update)
    else setCopy(update)
  }
  const updateCopyExtra = (key: string, field: string, value: string) => {
    const update = (current: Record<string, SiteCopy>) => ({
      ...current,
      [key]: { ...(current[key] ?? { title: '', description: '' }), extras: { ...(current[key]?.extras ?? {}), [field]: value } },
    })
    if (isPersianAdmin) setPersianCopy(update)
    else setCopy(update)
  }
  const updateSeoField = (key: string, field: 'title' | 'description', value: string) => {
    const update = (current: Record<string, PageSeo>) => ({
      ...current,
      [key]: { ...(current[key] ?? { title: '', description: '' }), [field]: value },
    })
    if (isPersianAdmin) setPersianSeo(update)
    else setSeo(update)
  }

  const uploadLanguageFont = async (language: LanguageCode, file: File) => {
    if (!supabase) return
    if (!fontSettingsReady) {
      setAdminDialog({ variant: 'error', title: 'Font storage needs setup', message: 'Apply the language-font migration in Supabase before uploading custom fonts. ' + fontSettingsError })
      return
    }
    const format = getFontFormat(file)
    if (!format) {
      setAdminDialog({ variant: 'error', title: 'Unsupported font file', message: 'Choose a .woff2, .woff, .ttf, or .otf font file.' })
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      setAdminDialog({ variant: 'error', title: 'Font file is too large', message: 'Font files must be 10 MB or smaller.' })
      return
    }

    setFontUploading(language)
    const previousFont = languageFonts[language]
    const safeFileName = file.name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '-') || `font.${format}`
    const storagePath = `${language}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeFileName}`
    try {
      const { error: uploadError } = await supabase.storage.from('glacier-fonts').upload(storagePath, file, {
        cacheControl: '31536000',
        upsert: false,
        contentType: fontMimeTypes[format],
      })
      if (uploadError) throw uploadError

      const { data: publicUrlData } = supabase.storage.from('glacier-fonts').getPublicUrl(storagePath)
      const nextFont: LanguageFontRecord = {
        language_code: language,
        font_url: publicUrlData.publicUrl,
        font_name: file.name,
        storage_path: storagePath,
        file_format: format,
      }
      const { error: saveError } = await supabase
        .from('site_language_fonts')
        .upsert(nextFont, { onConflict: 'language_code' })
      if (saveError) {
        await supabase.storage.from('glacier-fonts').remove([storagePath])
        throw saveError
      }

      setLanguageFonts((current) => ({ ...current, [language]: nextFont }))
      window.dispatchEvent(new Event('glacier:language-fonts-updated'))
      if (previousFont?.storage_path) {
        const { error: cleanupError } = await supabase.storage.from('glacier-fonts').remove([previousFont.storage_path])
        if (cleanupError) console.warn('Previous custom font could not be removed:', cleanupError.message)
      }
      setAdminDialog({
        variant: 'success',
        title: 'Font uploaded',
        message: language === 'en' ? 'The custom English font is now active.' : 'The custom Persian font is now active.',
      })
    } catch (error) {
      setAdminDialog({
        variant: 'error',
        title: 'Font upload failed',
        message: error instanceof Error ? error.message : 'Please try again.',
      })
    } finally {
      setFontUploading(null)
    }
  }

  const removeLanguageFont = async (language: LanguageCode) => {
    const currentFont = languageFonts[language]
    if (!supabase || !fontSettingsReady || !currentFont) return
    setFontUploading(language)
    try {
      const { error } = await supabase.from('site_language_fonts').delete().eq('language_code', language)
      if (error) throw error
      setLanguageFonts((current) => ({ ...current, [language]: null }))
      window.dispatchEvent(new Event('glacier:language-fonts-updated'))
      if (currentFont.storage_path) {
        const { error: cleanupError } = await supabase.storage.from('glacier-fonts').remove([currentFont.storage_path])
        if (cleanupError) console.warn('Custom font file could not be removed:', cleanupError.message)
      }
      setAdminDialog({
        variant: 'success',
        title: 'Custom font removed',
        message: language === 'en' ? 'The English site has returned to its built-in fonts.' : 'The Persian site has returned to its built-in fonts.',
      })
    } catch (error) {
      setAdminDialog({
        variant: 'error',
        title: 'Could not remove font',
        message: error instanceof Error ? error.message : 'Please try again.',
      })
    } finally {
      setFontUploading(null)
    }
  }

  const saveBranding = async () => {
    if (!supabase) return
    setBusy(true)
    const normalized = { ...branding, name: branding.name.trim() || defaultBranding.name, nameFa: branding.nameFa.trim() }
    let outcome: AdminDialogContent | null = null
    try {
      const { error } = await supabase.from('site_settings').update({ site_name: normalized.name, site_name_fa: normalized.nameFa || null, brand_icon: normalized.icon, brand_tagline: normalized.tagline }).eq('id', true)
      if (error) {
        outcome = { variant: 'error', title: 'Save failed', message: error.message }
      } else {
        setBranding(normalized)
        applySiteBranding(normalized)
        outcome = { variant: 'success', title: 'Updated!', message: 'Website identity updated.' }
      }
    } catch (error) {
      outcome = { variant: 'error', title: 'Save failed', message: error instanceof Error ? error.message : 'Please try again.' }
    } finally {
      setBusy(false)
    }
    if (outcome) setAdminDialog(outcome)
  }

  const selectPalette = async (value: Palette) => {
    if (!supabase) return
    setBusy(true)
    setPalette(value)
    applyPalette(value)
    let outcome: AdminDialogContent | null = null
    try {
      const { error } = await supabase.from('site_settings').update({ palette: value }).eq('id', true)
      if (error) outcome = { variant: 'error', title: 'Save failed', message: error.message }
      else outcome = { variant: 'success', title: 'Applied!', message: 'Your new palette is active.' }
    } catch (error) {
      outcome = { variant: 'error', title: 'Save failed', message: error instanceof Error ? error.message : 'Please try again.' }
    } finally {
      setBusy(false)
    }
    if (outcome) setAdminDialog(outcome)
  }

  const saveAdvertisementVisibility = async (enabled: boolean) => {
    if (!supabase || !adsSettingsReady || busy) return
    const previous = adsEnabled
    setBusy(true)
    setAdsEnabled(enabled)
    setAdsEnabledGlobally(enabled)
    let outcome: AdminDialogContent | null = null
    try {
      const { error } = await supabase.from('site_settings').update({ ads_enabled: enabled }).eq('id', true)
      if (error) {
        setAdsEnabled(previous)
        setAdsEnabledGlobally(previous)
        outcome = { variant: 'error', title: 'Save failed', message: error.message }
      } else {
        outcome = { variant: 'success', title: 'Updated!', message: 'Advertisement visibility updated.' }
      }
    } catch (error) {
      setAdsEnabled(previous)
      setAdsEnabledGlobally(previous)
      outcome = { variant: 'error', title: 'Save failed', message: error instanceof Error ? error.message : 'Please try again.' }
    } finally {
      setBusy(false)
    }
    if (outcome) setAdminDialog(outcome)
  }

  const openAdminStatistics = async () => {
    setStatisticsOpen(true)
    setStatisticsLoading(true)
    setStatisticsError('')
    setAdminStatistics(null)

    try {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase.rpc('get_glacier_admin_statistics')
      if (error) throw error

      const row = Array.isArray(data) ? data[0] : data
      if (!row) throw new Error('The statistics function returned no data.')
      const result = row as { catalogue_title_count?: unknown; signed_in_account_count?: unknown }
      const catalogueTitleCount = Number(result.catalogue_title_count)
      const signedInAccountCount = Number(result.signed_in_account_count)
      if (!Number.isFinite(catalogueTitleCount) || !Number.isFinite(signedInAccountCount)) {
        throw new Error('The statistics response was incomplete.')
      }

      setAdminStatistics({ catalogueTitleCount, signedInAccountCount })
    } catch {
      setStatisticsError('Statistics are unavailable. Apply the latest Supabase migration, then try again.')
    } finally {
      setStatisticsLoading(false)
    }
  }

  const currentTabLabel = adminTabGroups.flatMap((group) => group.items).find(([key]) => key === tab)?.[1] ?? 'Catalogue'

  return (
    <main dir={isPersianAdmin ? 'rtl' : 'ltr'} lang={isPersianAdmin ? 'fa' : 'en'} data-preloader-pending={initialDataReady ? undefined : 'true'} className="admin-control-room min-h-screen px-5 pb-24 pt-36 sm:px-8">
      <div className="admin-control-layout mx-auto">
        <div className="admin-control-workspace">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--accent)]">{translateAdminText("Glacier control room")}</p>
          <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div><h1 className="font-serif text-5xl text-[var(--text)]">{translateAdminText("Admin panel")}</h1><p className="mt-3 text-sm text-[var(--muted)]">{translateAdminText("Manage your shared Glacier catalogue and website content.")}</p></div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={statisticsOpen}
                onClick={() => void openAdminStatistics()}
                className="admin-secondary"
              >
                {translateAdminText("Statistics")}
              </button>
              <span className="w-fit rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs font-medium text-[var(--text)]">{translateAdminText("Supabase connected")}</span>
            </div>
          </div>

          <AdminSectionNavigation
            activeTab={tab}
            onSelect={(nextTab) => { setTab(nextTab); setNotice('') }}
            className="admin-desktop-navigation"
          />

          {notice && <p role="status" className="mt-5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--muted)]">{translateAdminText(notice)}</p>}
          <div id="admin-section-content" role="tabpanel" aria-label={translateAdminText(currentTabLabel)} className="admin-section-content">
        {tab === 'catalogue' && <>
          <section className="mt-7 space-y-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div><h2 className="font-serif text-2xl text-[var(--text)]">{translateAdminText("Edit a title")}</h2><p className="mt-2 text-sm text-[var(--muted)]">{translateAdminText("Choose a title to load its details and make changes.")}</p></div>
              <div className="flex flex-wrap gap-2"><button type="button" onClick={() => openAddTitleModal(true)} className="admin-secondary">{translateAdminText("Add from Wikipedia")}</button><button type="button" onClick={() => openAddTitleModal(false)} className="admin-primary">{translateAdminText("Add title")}</button></div>
            </div>

            {titles.length === 0
              ? <div className="admin-panel"><p className="text-sm text-[var(--muted)]">{translateAdminText("Your catalogue is empty. Use Add title to create your first entry.")}</p></div>
              : <>
                <div ref={editPickerRef} className="admin-panel relative w-full">
                  <label className="admin-label">{translateAdminText('Search or choose a title')}
                    <div className="admin-search-wrap mt-2">
                      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="admin-search-icon"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
                      <input type="text" role="combobox" aria-autocomplete="list" aria-expanded={editSearchOpen} aria-controls="edit-title-results" value={editSearchOpen ? editSearch : (selectedEditTitle?.title ?? '')} onFocus={() => { setEditSearch(selectedEditTitle?.title ?? ''); setEditSearchOpen(true) }} onChange={(e) => { setEditSearch(e.target.value); setEditSearchOpen(true) }} onKeyDown={(e) => { if (e.key === 'Escape') { setEditSearchOpen(false); e.preventDefault() } else if (e.key === 'Enter' && editSearchOpen && filteredEditTitles.length > 0) { e.preventDefault(); selectEditTitle(filteredEditTitles[0].id) } }} className={selectedEditTitle && !editSearchOpen ? "admin-field admin-search-field is-selected pr-14" : "admin-field admin-search-field pr-14"} placeholder={translateAdminText("Type to search, or open to browse all titles")} />
                      {editSearchOpen && editSearch.length > 0 && <button type="button" aria-label={translateAdminText("Clear title search")} title={translateAdminText("Clear search")} onClick={() => setEditSearch('')} className="absolute right-2 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--text)] shadow-sm transition hover:border-[var(--accent)] hover:bg-[var(--accent)]/10 active:scale-95"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="h-5 w-5"><path d="m18 6-12 12M6 6l12 12" /></svg></button>}
                    </div>
                  </label>
                  {editSearchOpen && <div id="edit-title-results" role="listbox" aria-label={translateAdminText("Matching titles")} className="absolute left-0 right-0 top-full z-30 mt-2 max-h-80 overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2 shadow-2xl">
                    <p className="px-3 py-2 text-xs text-[var(--muted)]">{editSearch.trim()
                      ? filteredEditTitles.length === 0
                        ? translateAdminText('No matching titles')
                        : <AnimatedCountText text={translateAdminText('Matching titles count')} value={filteredEditTitles.length} />
                      : <AnimatedCountText text={translateAdminText('Browse all titles count')} value={titles.length} />}</p>
                    {filteredEditTitles.map((item) => <button key={item.id} type="button" role="option" aria-selected={item.id === editTitleId} onClick={() => selectEditTitle(item.id)} className={item.id === editTitleId ? 'flex w-full items-center justify-between gap-3 rounded-lg border border-[var(--accent)] bg-[var(--surface)] p-3 text-left' : 'flex w-full items-center justify-between gap-3 rounded-lg border border-transparent p-3 text-left transition hover:border-[var(--line)] hover:bg-[var(--surface)]'}>
                      <span className="flex min-w-0 items-center gap-3">
                        {item.poster_url
                          ? <img src={item.poster_url} alt="" loading="lazy" className="h-12 w-8 shrink-0 rounded-md border border-[var(--line)] object-cover shadow-sm" />
                          : <span aria-hidden="true" className="flex h-12 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--line)] bg-[var(--page)] text-[var(--muted)]"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4"><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 3v18M16 3v18M4 8h4m8 0h4M4 16h4m8 0h4" /></svg></span>}
                        <span className="min-w-0"><span className="block truncate text-sm font-medium text-[var(--text)]">{item.title} <span className="text-xs text-[var(--muted)]">({item.year})</span></span><span className="mt-1 block text-xs text-[var(--muted)]">{item.kind === 'movie' ? translateAdminText('Movie') : translateAdminText('Series')} · {item.genre ? translateGenres(item.genre, item.persianGenre) : translateAdminText('No genre set')}</span></span>
                      </span>
                      <span className="shrink-0 text-xs font-semibold text-[var(--accent)]">{item.id === editTitleId ? translateAdminText('Selected') : translateAdminText('Select')}</span>
                    </button>)}
                    {filteredEditTitles.length === 0 && <p className="px-3 pb-3 text-sm text-[var(--muted)]">{translateAdminText("Try another title, release year, or genre.")}</p>}
                  </div>}
                  {selectedEditTitle && <p className="mt-3 text-xs text-[var(--muted)]">{translateAdminText("Selected title:")} <span className="font-medium text-[var(--text)]">{selectedEditTitle.title} ({selectedEditTitle.year})</span> {translateAdminText("· Click the field to change it.")}</p>}
                </div>

                {selectedEditTitle
                  ? <form onSubmit={(event) => void saveTitle(event, 'edit')} className="admin-panel h-fit space-y-4">
                      <div><h3 className="font-serif text-2xl text-[var(--text)]">{translateAdminText('Edit')} {selectedEditTitle.title}</h3><p className="mt-2 text-sm text-[var(--muted)]">{translateAdminText("Changes are shared with every Glacier visitor.")}</p></div>
                      <TitleFormFields value={draft} onChange={updateDraft} people={people} peopleDirectoryReady={peopleDirectoryReady} titleTranslationsReady={titleTranslationsReady} titleTranslationsError={titleTranslationsError} persianGenreColumnReady={persianGenreColumnReady} />
                      <div className="flex flex-wrap gap-2"><button disabled={busy} type="submit" className="admin-primary">{busy ? translateAdminText('Saving…') : translateAdminText('Save changes')}</button><button type="button" onClick={() => requestDeleteTitle(selectedEditTitle.id)} className="admin-danger">{translateAdminText("Delete title")}</button></div>
                    </form>
                  : <div className="admin-panel"><p className="text-sm text-[var(--muted)]">{translateAdminText("Select a title above to show its editing form.")}</p></div>}
              </>}
          </section>

          {addModalOpen && <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-black/70 p-3 sm:p-6" role="presentation" onMouseDown={(event) => { if (!isWikipediaBusy && event.target === event.currentTarget) setAddModalOpen(false) }}>
            <div role="dialog" aria-modal="true" aria-busy={isWikipediaBusy} aria-labelledby="add-title-modal-heading" className="wikipedia-title-modal admin-panel relative my-0 min-h-0 w-full max-w-3xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div><h2 id="add-title-modal-heading" className="font-serif text-2xl text-[var(--text)]">{addFromWikipediaMode ? translateAdminText('Add a title from Wikipedia') : translateAdminText('Add title')}</h2><p className="mt-2 text-sm text-[var(--muted)]">{addFromWikipediaMode ? translateAdminText('Find a Wikipedia article to prefill the catalogue form, then review and save it.') : translateAdminText('Add a new entry to the shared Glacier catalogue.')}</p></div>
                <button
                  type="button"
                  disabled={isWikipediaBusy}
                  onClick={() => setAddModalOpen(false)}
                  className="wikipedia-title-modal-close inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--line)] text-[var(--muted)] transition hover:border-[var(--accent)] hover:bg-[var(--accent)]/10 hover:text-[var(--text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                  aria-label={translateAdminText("Close add title form")}
                  title={translateAdminText("Close")}
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
              {notice && <p role="status" className="mt-5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--muted)]">{translateAdminText(notice)}</p>}
              {addFromWikipediaMode && <section className="wikipedia-search-panel mt-6 rounded-xl border border-[var(--line)] bg-[var(--page)]/60 p-4 space-y-3">
                <div><h3 className="text-sm font-semibold text-[var(--text)]">{translateAdminText("Find a Wikipedia article")}</h3><p className="mt-1 text-xs leading-5 text-[var(--muted)]">{translateAdminText("Search English and Persian Wikipedia. Select the correct article to fill the title details, descriptions, poster, and available credits.")}</p></div>
                <div className="flex flex-col gap-2 sm:flex-row"><input value={wikipediaQuery} onChange={(event) => setWikipediaQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void searchWikipediaCatalog() } }} className="wikipedia-search-input admin-field min-w-0 flex-1" placeholder={translateAdminText("Search a movie or series title…")} /><button type="button" disabled={isWikipediaBusy || !wikipediaQuery.trim()} onClick={() => void searchWikipediaCatalog()} className="wikipedia-search-button admin-secondary shrink-0">{wikipediaSearching ? translateAdminText('Searching…') : translateAdminText('Search Wikipedia')}</button></div>
                {wikipediaError && <p role="alert" className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-3 text-xs text-[var(--muted)]">{translateAdminText(wikipediaError)}</p>}
                {wikipediaInfo && <p role="status" className="text-xs leading-5 text-[var(--muted)]">{translateAdminText(wikipediaInfo)}</p>}
                {wikipediaSelectedUrl && <p className="text-xs leading-5 text-[var(--muted)]">{translateAdminText("Source:")} <a href={wikipediaSelectedUrl} target="_blank" rel="noreferrer" className="text-[var(--accent)] underline">{translateAdminText("Open selected Wikipedia article")}</a>{translateAdminText(". Wikipedia text is licensed under CC BY-SA 4.0; retain attribution when publishing it.")}</p>}
                {wikipediaLoading && <p className="text-xs text-[var(--muted)]">{translateAdminText("Loading the selected article and its linked metadata…")}</p>}
                {wikipediaResults.length > 0 && <div className="wikipedia-search-results max-h-64 space-y-2 overflow-y-auto rounded-lg border border-[var(--line)] p-2">{wikipediaResults.map((item) => <button key={item.language + ':' + item.pageId} type="button" disabled={isWikipediaBusy} onClick={() => void selectWikipediaCatalogTitle(item)} className="wikipedia-search-result flex w-full items-start justify-between gap-3 rounded-lg border border-transparent p-3 text-left transition hover:border-[var(--line)] hover:bg-[var(--surface)]"><span className="min-w-0"><span className="block text-sm font-medium text-[var(--text)]">{item.title}</span>{item.description && <span className="mt-1 block text-xs leading-5 text-[var(--muted)]">{item.description}</span>}</span><span className="wikipedia-search-language shrink-0 rounded-full border border-[var(--line)] px-2 py-1 text-[10px] font-semibold uppercase text-[var(--accent)]">{item.language}</span></button>)}</div>}
              </section>}
              <form onSubmit={(event) => void saveTitle(event, 'add')} className="mt-6 space-y-4">
                <TitleFormFields value={addDraft} onChange={updateAddDraft} people={people} peopleDirectoryReady={peopleDirectoryReady} titleTranslationsReady={titleTranslationsReady} titleTranslationsError={titleTranslationsError} persianGenreColumnReady={persianGenreColumnReady} onQuickAddPerson={quickAddPerson} />
                <div className="flex flex-wrap gap-2"><button disabled={busy || quickAddOperations > 0 || isWikipediaBusy} type="submit" className="admin-primary">{busy ? translateAdminText('Saving…') : quickAddOperations > 0 ? translateAdminText('Adding cast…') : wikipediaLoading ? translateAdminText('Loading…') : translateAdminText('Add to catalogue')}</button><button type="button" onClick={() => setAddModalOpen(false)} className="admin-secondary">{translateAdminText("Cancel")}</button></div>
              </form>
              {isWikipediaBusy && <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[var(--surface)]/90 p-6 text-center backdrop-blur-sm" role="status" aria-live="polite">
                <span aria-hidden="true" className="h-12 w-12 animate-spin rounded-full border-4 border-[var(--line)] border-t-[var(--accent)]" />
                <div><p className="text-base font-semibold text-[var(--text)]">{translateAdminText(wikipediaSearching ? "Searching Wikipedia…" : "Loading Wikipedia data…")}</p><p className="mt-2 max-w-sm text-sm leading-6 text-[var(--muted)]">{translateAdminText(wikipediaSearching ? "Searching English and Persian Wikipedia for matching titles. Please wait." : "Fetching title details, descriptions, poster, cast, and directors. Please wait.")}</p></div>
              </div>}
            </div>
          </div>}
        </>}
        {tab === 'downloads' && <section className="mt-7"><header className="mb-6"><h2 className="font-serif text-2xl text-[var(--text)]">{translateAdminText("Title download links")}</h2><p className="mt-2 max-w-xl text-sm leading-7 text-[var(--muted)]">{selectedDownloadTitle?.persianOriginal ? translateAdminText("Add download links for the original Persian-language release.") : translateAdminText("Available download formats depend on the title type.")}</p></header>{titles.length === 0 ? <div className="admin-panel"><p className="text-sm text-[var(--muted)]">{translateAdminText("Add a title to the catalogue first.")}</p></div> : <div className="admin-panel">
          <div ref={downloadPickerRef} className="relative w-full">
            <label className="admin-label">{translateAdminText("Search or choose a title")}<div className="admin-search-wrap mt-2"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="admin-search-icon"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg><input type="text" role="combobox" aria-autocomplete="list" aria-expanded={downloadSearchOpen} aria-controls="download-title-results" value={downloadSearchOpen ? downloadSearch : (selectedDownloadTitle?.title ?? '')} onFocus={() => { setDownloadSearch(selectedDownloadTitle?.title ?? ''); setDownloadSearchOpen(true) }} onChange={(e) => { setDownloadSearch(e.target.value); setDownloadSearchOpen(true) }} onKeyDown={(e) => { if (e.key === 'Escape') { setDownloadSearchOpen(false); e.preventDefault() } else if (e.key === 'Enter' && downloadSearchOpen && filteredDownloadTitles.length > 0) { e.preventDefault(); setDownloadTitleId(filteredDownloadTitles[0].id); setDownloadSearch(''); setDownloadSearchOpen(false) } }} className={selectedDownloadTitle && !downloadSearchOpen ? "admin-field admin-search-field is-selected pr-14" : "admin-field admin-search-field pr-14"} placeholder={translateAdminText("Type to search, or open to browse all titles")} />{downloadSearchOpen && downloadSearch.length > 0 && <button type="button" aria-label={translateAdminText("Clear title search")} title={translateAdminText("Clear search")} onClick={() => setDownloadSearch('')} className="absolute right-2 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--text)] shadow-sm transition hover:border-[var(--accent)] hover:bg-[var(--accent)]/10 active:scale-95"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="h-5 w-5"><path d="m18 6-12 12M6 6l12 12" /></svg></button>}</div></label>
            {downloadSearchOpen && <div id="download-title-results" role="listbox" aria-label={translateAdminText("Matching titles")} className="absolute left-0 right-0 top-full z-30 mt-2 max-h-80 overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2 shadow-2xl">
              <p className="px-3 py-2 text-xs text-[var(--muted)]">{downloadSearch.trim()
                ? filteredDownloadTitles.length === 0
                  ? translateAdminText('No matching titles')
                  : <AnimatedCountText text={translateAdminText('Matching titles count')} value={filteredDownloadTitles.length} />
                : <AnimatedCountText text={translateAdminText('Browse all titles count')} value={titles.length} />}</p>
              {filteredDownloadTitles.map((item) => <button key={item.id} type="button" role="option" aria-selected={item.id === downloadTitleId} onClick={() => { setDownloadTitleId(item.id); setDownloadSearch(''); setDownloadSearchOpen(false) }} className={item.id === downloadTitleId ? 'flex w-full items-center justify-between gap-3 rounded-lg border border-[var(--accent)] bg-[var(--surface)] p-3 text-left' : 'flex w-full items-center justify-between gap-3 rounded-lg border border-transparent p-3 text-left transition hover:border-[var(--line)] hover:bg-[var(--surface)]'}>
                <span className="flex min-w-0 items-center gap-3">
                  {item.poster_url
                    ? <img src={item.poster_url} alt="" loading="lazy" className="h-12 w-8 shrink-0 rounded-md border border-[var(--line)] object-cover shadow-sm" />
                    : <span aria-hidden="true" className="flex h-12 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--line)] bg-[var(--page)] text-[var(--muted)]"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4"><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 3v18M16 3v18M4 8h4m8 0h4M4 16h4m8 0h4" /></svg></span>}
                  <span className="min-w-0"><span className="block truncate text-sm font-medium text-[var(--text)]">{item.title} <span className="text-xs text-[var(--muted)]">({item.year})</span></span><span className="mt-1 block text-xs text-[var(--muted)]">{item.kind === 'movie' ? translateAdminText('Movie') : translateAdminText('Series')} · {translateAdminText(item.genre || 'No genre set')}</span></span>
                </span>
                <span className="shrink-0 text-xs font-semibold text-[var(--accent)]">{item.id === downloadTitleId ? translateAdminText('Selected') : translateAdminText('Select')}</span>
              </button>)}
              {filteredDownloadTitles.length === 0 && <p className="px-3 pb-3 text-sm text-[var(--muted)]">{translateAdminText("Try another title, release year, or genre.")}</p>}
            </div>}
            {selectedDownloadTitle && <p className="mt-3 text-xs text-[var(--muted)]">{translateAdminText("Selected title:")} <span className="font-medium text-[var(--text)]">{selectedDownloadTitle.title} ({selectedDownloadTitle.year})</span> {translateAdminText("· Click the field to change it.")}</p>}
          </div>
          {selectedDownloadTitle && <><div className={selectedDownloadTitle.persianOriginal ? "mt-6 grid gap-6" : "mt-6 grid gap-6 md:grid-cols-2"}>{(selectedDownloadTitle.persianOriginal ? ['persian'] as DownloadVersion[] : standardDownloadVersions).map((version) => <div key={version} className="rounded-xl border border-[var(--line)] p-4"><h3 className="font-serif text-xl text-[var(--text)]">{version === 'persian' ? translateAdminText('Persian original') : version === 'subbed' ? translateAdminText('Subtitled') : translateAdminText('Dubbed')}</h3><p className="mt-2 text-sm text-[var(--muted)]">{version === 'persian' ? translateAdminText('Original Persian-language release.') : version === 'subbed' ? translateAdminText('Movie with Persian subtitles') : translateAdminText('Movie dubbed in Persian')}</p><div className="mt-4 space-y-3">{downloadQualities.map((quality) => <label key={quality} className="admin-label">{quality} {translateAdminText('download URL')}<input type="url" value={downloadDraft[version][quality]} onChange={(e) => setDownloadDraft((current) => ({ ...current, [version]: { ...current[version], [quality]: e.target.value } }))} className="admin-field" placeholder={translateAdminText("https://...")} /></label>)}</div></div>)}</div><div className="mt-6 flex flex-wrap items-center gap-3"><button disabled={savingDownloadLinks || !downloadTitleId} type="button" onClick={() => void saveDownloadLinks()} className="admin-primary">{savingDownloadLinks ? translateAdminText('Saving…') : translateAdminText('Save download links')}</button><span className="text-xs text-[var(--muted)]">{translateAdminText("Only non-empty links appear to visitors.")}</span></div></>}
        </div>}</section>}
        {tab === 'subtitles' && <AiSubtitleAdmin titles={sortedTitles} />}
        {tab === 'people' && <section className="mt-7 space-y-6">
          <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h2 className="font-serif text-2xl text-[var(--text)]">{translateAdminText("Cast")}</h2>
              <p className="mt-2 max-w-2xl text-sm leading-7 text-[var(--muted)]">{translateAdminText("Add and manage actors and directors used in your titles.")}</p>
            </div>
          </header>
          {!peopleDirectoryReady ? (
            <div className="admin-panel">
              <h3 className="font-serif text-xl text-[var(--text)]">{translateAdminText("Database setup required")}</h3>
              <p className="mt-2 text-sm leading-7 text-[var(--muted)]">{translateAdminText("Cast management needs its Supabase migration before it can be used. The existing title credits are still available in their original text fields until setup is complete.")}</p>
              {peopleSetupError && <p className="mt-3 break-words rounded-lg border border-[var(--line)] bg-[var(--page)] p-3 text-xs text-[var(--muted)]">{translateAdminText('Database response: ')}{translateAdminText(peopleSetupError)}</p>}
              <a className="mt-4 inline-flex text-sm font-semibold text-[var(--accent)] underline underline-offset-4" href="https://github.com/MohammadErfanEsmkhani1/glacier/blob/feature/glacier-pages-admin-foundation/supabase/migrations/202612150001_people_directory.sql" target="_blank" rel="noreferrer">{translateAdminText("Open the cast setup migration")}</a>
              <p className="mt-3 text-xs text-[var(--muted)]">{translateAdminText("Apply this SQL once in Supabase Dashboard → SQL Editor. The migration imports the current actor and director names.")}</p>
            </div>
          ) : (
            <section className="admin-panel min-w-0">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <h3 className="font-serif text-xl text-[var(--text)]">{translateAdminText("Cast")}</h3>
                  <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={translateAdminText("Filter people by role")}>
                    {([
                      { value: 'all', label: 'All', count: people.length },
                      { value: 'actor', label: 'Cast', count: castCount },
                      { value: 'director', label: 'Directors', count: directorCount },
                    ] as const).map((filter) => (
                      <button
                        key={filter.value}
                        type="button"
                        onClick={() => setPersonRoleFilter(filter.value)}
                        aria-pressed={personRoleFilter === filter.value}
                        className={personRoleFilter === filter.value
                          ? 'inline-flex items-center gap-2 rounded-full border border-[var(--accent)] bg-[var(--accent)]/10 px-3 py-1.5 text-sm font-medium text-[var(--text)]'
                          : 'inline-flex items-center gap-2 rounded-full border border-[var(--line)] px-3 py-1.5 text-sm text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--text)]'}
                      >
                        <span>{translateAdminText(filter.label)}</span>
                        <AnimatedCount value={filter.count} className="text-xs tabular-nums text-[var(--muted)]" />
                      </button>
                    ))}
                  </div>
                </div>
                <button type="button" onClick={startNewPerson} className="admin-primary shrink-0">{translateAdminText("Add person")}</button>
              </div>
              <label className="admin-label mt-5 block">{translateAdminText("Search people")}<input value={personSearch} onChange={(event) => setPersonSearch(event.target.value)} className="admin-field" placeholder={translateAdminText("Search first name, family name, or role")} /></label>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {filteredPeople.map((person) => (
                  <div key={person.id} className="flex min-w-0 items-center gap-2 rounded-xl border border-[var(--line)] p-2 transition hover:bg-[var(--page)]">
                    <button
                      type="button"
                      onClick={() => selectPersonForEdit(person)}
                      aria-pressed={personModalOpen && selectedPersonId === person.id}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                    >
                      {person.profile_poster_url
                        ? <img src={person.profile_poster_url} alt="" loading="lazy" className="h-14 w-10 shrink-0 rounded-md border border-[var(--line)] object-cover" />
                        : <span aria-hidden="true" className="grid h-14 w-10 shrink-0 place-items-center rounded-md border border-[var(--line)] bg-[var(--page)] text-[var(--muted)]">♙</span>}
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-[var(--text)]">{getPersonDisplayName(person)}</span><span className="mt-1 block text-xs capitalize text-[var(--muted)]">{translateAdminText(person.role === 'actor' ? 'Actor' : 'Director')}</span></span>
                      <span className="shrink-0 text-xs font-semibold text-[var(--accent)]">{personModalOpen && selectedPersonId === person.id ? translateAdminText('Editing') : translateAdminText('Edit')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingPerson}
                      onClick={() => requestDeletePerson(person)}
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-transparent text-rose-500 transition hover:border-rose-500/30 hover:bg-rose-500/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500 disabled:cursor-not-allowed disabled:opacity-50"
                      aria-label={translateAdminText('Permanently delete') + ' ' + getPersonDisplayName(person)}
                      title={translateAdminText("Permanently delete from database")}
                    >
                      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                        <path d="M3 6h18" />
                        <path d="M8 6V4h8v2" />
                        <path d="m19 6-1 14H6L5 6" />
                        <path d="M10 11v5M14 11v5" />
                      </svg>
                    </button>
                  </div>
                ))}
                {filteredPeople.length === 0 && <p className="rounded-lg border border-dashed border-[var(--line)] p-4 text-sm text-[var(--muted)] sm:col-span-2">{translateAdminText(people.length ? 'No people match this search.' : 'No people yet. Add your first actor or director.')}</p>}
              </div>
            </section>
          )}
          {peopleDirectoryReady && personModalOpen && <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/70 p-3 sm:items-center sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPersonModalOpen(false) }}>
            <div role="dialog" aria-modal="true" aria-labelledby="person-modal-heading" className="admin-panel my-3 w-full max-w-xl max-h-[calc(100vh-1.5rem)] overflow-y-auto shadow-2xl">
              <div className="flex items-start justify-between gap-4">
                <div><h2 id="person-modal-heading" className="font-serif text-2xl text-[var(--text)]">{selectedPersonId ? translateAdminText('Edit person') : translateAdminText('Add a person')}</h2><p className="mt-2 text-sm text-[var(--muted)]">{translateAdminText("Names and profile posters are shared across every title using this person.")}</p></div>
                <button
                  type="button"
                  onClick={() => setPersonModalOpen(false)}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--line)] text-[var(--muted)] transition hover:border-[var(--accent)] hover:bg-[var(--accent)]/10 hover:text-[var(--text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                  aria-label={translateAdminText("Close person form")}
                  title={translateAdminText("Close")}
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <form onSubmit={(event) => void savePerson(event)} className="mt-6 space-y-4">
                <label className="admin-label">{translateAdminText("Name")}<input required autoFocus value={personDraft.first_name} onChange={(event) => setPersonDraft((current) => ({ ...current, first_name: event.target.value }))} className="admin-field" placeholder={translateAdminText("e.g. Florence")} /></label>
                <label className="admin-label">{translateAdminText("Family name")} <span className="font-normal text-[var(--muted)]">{translateAdminText("(optional)")}</span><input value={personDraft.family_name} onChange={(event) => setPersonDraft((current) => ({ ...current, family_name: event.target.value }))} className="admin-field" placeholder={translateAdminText("e.g. Pugh")} /></label>
                <label className="admin-label">{translateAdminText("Profile poster URL")}<input type="url" value={personDraft.profile_poster_url} onChange={(event) => setPersonDraft((current) => ({ ...current, profile_poster_url: event.target.value }))} className="admin-field" placeholder={translateAdminText("https://...")} /></label>
                <label className="admin-label">{translateAdminText("Person type")}<select value={personDraft.role} onChange={(event) => setPersonDraft((current) => ({ ...current, role: event.target.value as PersonRole }))} className="admin-field"><option value="actor">{translateAdminText("Actor")}</option><option value="director">{translateAdminText("Director")}</option></select></label>
                {personDraft.profile_poster_url && <div className="flex items-center gap-3 rounded-xl border border-[var(--line)] p-3"><img src={personDraft.profile_poster_url} alt="" className="h-20 w-14 rounded-lg border border-[var(--line)] object-cover" /><span className="text-xs text-[var(--muted)]">{translateAdminText("Profile poster preview")}</span></div>}
                <div className="flex flex-wrap gap-2"><button type="submit" disabled={savingPerson || !personDraft.first_name.trim()} className="admin-primary">{savingPerson ? translateAdminText('Saving…') : selectedPersonId ? translateAdminText('Save changes') : translateAdminText('Add person')}</button><button type="button" onClick={() => setPersonModalOpen(false)} className="admin-secondary">{translateAdminText("Cancel")}</button></div>
              </form>
            </div>
          </div>}
        </section>}
        {tab === 'content' && <section dir={isPersianAdmin ? "rtl" : "ltr"} className="mt-7 space-y-7">
          {isPersianAdmin && !siteTranslationsReady && <p className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm leading-6 text-[var(--muted)]">{translateAdminText('Persian section translations are not available yet. Apply the localization migration before saving Persian content.')}{siteTranslationsError ? ' ' + translateAdminText('Database response: ') + translateAdminText(siteTranslationsError) : ''}</p>}
          <div className="admin-panel">
            <h2 className="font-serif text-2xl text-[var(--text)]">{translateAdminText("Home hero")}</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">{translateAdminText("Edit the hero headline, description, button and closing line.")}</p>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label className="admin-label">{translateAdminText("Headline")}<input value={activeCopy.homeHero?.title ?? ''} onChange={(e) => updateCopyField('homeHero', 'title', e.target.value)} className="admin-field" /></label>
              <label className="admin-label">{translateAdminText("Button text")}<input value={activeCopy.homeHero?.buttonText ?? ''} onChange={(e) => updateCopyField('homeHero', 'buttonText', e.target.value)} className="admin-field" /></label>
              <label className="admin-label md:col-span-2">{translateAdminText("Description")}<textarea rows={3} value={activeCopy.homeHero?.description ?? ''} onChange={(e) => updateCopyField('homeHero', 'description', e.target.value)} className="admin-field" /></label>
              <label className="admin-label md:col-span-2">{translateAdminText("Closing line")}<input value={activeCopy.homeHero?.supportingText ?? ''} onChange={(e) => updateCopyField('homeHero', 'supportingText', e.target.value)} className="admin-field" /></label>
            </div>
          </div>
          <div className="admin-panel">
            <h2 className="font-serif text-2xl text-[var(--text)]">{translateAdminText("Recommended titles")}</h2>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label className="admin-label">{translateAdminText("Eyebrow")}<input value={activeCopy.recommendations?.eyebrow ?? ''} onChange={(e) => updateCopyField('recommendations', 'eyebrow', e.target.value)} className="admin-field" /></label>
              <label className="admin-label">{translateAdminText("Button text")}<input value={activeCopy.recommendations?.buttonText ?? ''} onChange={(e) => updateCopyField('recommendations', 'buttonText', e.target.value)} className="admin-field" /></label>
              <label className="admin-label md:col-span-2">{translateAdminText("Title")}<input value={activeCopy.recommendations?.title ?? ''} onChange={(e) => updateCopyField('recommendations', 'title', e.target.value)} className="admin-field" /></label>
              <label className="admin-label md:col-span-2">{translateAdminText("Description")}<textarea rows={3} value={activeCopy.recommendations?.description ?? ''} onChange={(e) => updateCopyField('recommendations', 'description', e.target.value)} className="admin-field" /></label>
            </div>
          </div>
          <div className="admin-panel">
            <h2 className="font-serif text-2xl text-[var(--text)]">{translateAdminText("My movies")}</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">{translateAdminText("Edit the visitor introduction and the signed-in shelves.")}</p>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label className="admin-label">{translateAdminText("Eyebrow")}<input value={activeCopy.myMovies?.eyebrow ?? ''} onChange={(e) => updateCopyField('myMovies', 'eyebrow', e.target.value)} className="admin-field" /></label>
              <label className="admin-label">{translateAdminText("Section title")}<input value={activeCopy.myMovies?.title ?? ''} onChange={(e) => updateCopyField('myMovies', 'title', e.target.value)} className="admin-field" /></label>
              <label className="admin-label md:col-span-2">{translateAdminText("Visitor introduction")}<textarea rows={2} value={activeCopy.myMovies?.description ?? ''} onChange={(e) => updateCopyField('myMovies', 'description', e.target.value)} className="admin-field" /></label>
              <label className="admin-label md:col-span-2">{translateAdminText("Signed-in description")}<textarea rows={2} value={activeCopy.myMovies?.supportingText ?? ''} onChange={(e) => updateCopyField('myMovies', 'supportingText', e.target.value)} className="admin-field" /></label>
              <div className="md:col-span-2 mt-2"><h3 className="text-sm font-semibold text-[var(--text)]">{translateAdminText("Visitor card copy")}</h3></div>
              {([
                ['accountBadge', 'Account badge suffix'],
                ['panelTitle', 'Watchlist card heading'],
                ['panelDescription', 'Watchlist card description'],
                ['favoriteTitle', 'Favorites card heading'],
                ['favoriteDescription', 'Favorites card description'],
                ['recentTitle', 'Recently viewed card heading'],
                ['recentDescription', 'Recently viewed card description'],
                ['visitorButtonText', 'Visitor sign-in button'],
                ['footnote', 'Visitor footnote'],
              ] as const).map(([field, label]) => <label key={field} className="admin-label">{translateAdminText(label)}<textarea rows={field.toLowerCase().includes('description') || field === 'footnote' ? 2 : 1} value={activeCopy.myMovies?.extras?.[field] ?? ''} onChange={(e) => updateCopyExtra('myMovies', field, e.target.value)} className="admin-field" /></label>)}
              <div className="md:col-span-2 mt-2"><h3 className="text-sm font-semibold text-[var(--text)]">{translateAdminText("Signed-in shelves")}</h3></div>
              {([
                ['recentEyebrow', 'Recently watched eyebrow'],
                ['favoritesEyebrow', 'Favorites eyebrow'],
                ['recentHeading', 'Recently watched heading'],
                ['favoritesHeading', 'Favorites heading'],
                ['favoritesLinkText', 'Favorites link text'],
                ['emptyRecentMessage', 'Empty recently watched message'],
                ['emptyFavoritesMessage', 'Empty favorites message'],
              ] as const).map(([field, label]) => <label key={field} className="admin-label">{translateAdminText(label)}<textarea rows={field.includes('Message') ? 2 : 1} value={activeCopy.myMovies?.extras?.[field] ?? ''} onChange={(e) => updateCopyExtra('myMovies', field, e.target.value)} className="admin-field" /></label>)}
            </div>
          </div>
          <div className="admin-panel">
            <h2 className="font-serif text-2xl text-[var(--text)]">{translateAdminText("DNA Taste invitation")}</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">{translateAdminText("Edit the label, sentence and button shown in the DNA Taste invitation on the home page.")}</p>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label className="admin-label">{translateAdminText("Invitation label")}<input value={activeCopy.dnaTasteInvitation?.title ?? ''} onChange={(e) => updateCopyField('dnaTasteInvitation', 'title', e.target.value)} className="admin-field" /></label>
              <label className="admin-label md:col-span-2">{translateAdminText("Invitation sentence")}<textarea rows={3} value={activeCopy.dnaTasteInvitation?.description ?? ''} onChange={(e) => updateCopyField('dnaTasteInvitation', 'description', e.target.value)} className="admin-field" /></label>
              <label className="admin-label">{translateAdminText("Invitation button")}<input value={activeCopy.dnaTasteInvitation?.buttonText ?? ''} onChange={(e) => updateCopyField('dnaTasteInvitation', 'buttonText', e.target.value)} className="admin-field" /></label>
            </div>
          </div>
          <div className="admin-panel">
            <h2 className="font-serif text-2xl text-[var(--text)]">{translateAdminText("About section")}</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">{translateAdminText("Edit its introduction and the three cards individually. Open each card dropdown for its full content.")}</p>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label className="admin-label">{translateAdminText("Eyebrow")}<input value={activeCopy.about?.eyebrow ?? ''} onChange={(e) => updateCopyField('about', 'eyebrow', e.target.value)} className="admin-field" /></label>
              <label className="admin-label">{translateAdminText("Intro quote")}<input value={activeCopy.about?.supportingText ?? ''} onChange={(e) => updateCopyField('about', 'supportingText', e.target.value)} className="admin-field" /></label>
              <label className="admin-label md:col-span-2">{translateAdminText("Main heading")}<input value={activeCopy.about?.title ?? ''} onChange={(e) => updateCopyField('about', 'title', e.target.value)} className="admin-field" /></label>
              <label className="admin-label md:col-span-2">{translateAdminText("Main description")}<textarea rows={3} value={activeCopy.about?.description ?? ''} onChange={(e) => updateCopyField('about', 'description', e.target.value)} className="admin-field" /></label>
              <label className="admin-label">{translateAdminText("Cards heading")}<input value={activeCopy.about?.extras?.cardsEyebrow ?? ''} onChange={(e) => updateCopyExtra('about', 'cardsEyebrow', e.target.value)} className="admin-field" /></label>
              <label className="admin-label">{translateAdminText("Cards caption")}<input value={activeCopy.about?.extras?.cardsCaption ?? ''} onChange={(e) => updateCopyExtra('about', 'cardsCaption', e.target.value)} className="admin-field" /></label>
              <label className="admin-label md:col-span-2">{translateAdminText("Closing line")}<input value={activeCopy.about?.extras?.closingLine ?? ''} onChange={(e) => updateCopyExtra('about', 'closingLine', e.target.value)} className="admin-field" /></label>
            </div>
            <div className="mt-6 space-y-3">
              {([
                ['aboutCard1', 'Card 1'],
                ['aboutCard2', 'Card 2'],
                ['aboutCard3', 'Card 3'],
              ] as const).map(([key, label]) => <details key={key} className="rounded-xl border border-[var(--line)] p-4">
                <summary className="cursor-pointer font-medium text-[var(--text)]">{translateAdminText(label)} — {activeCopy[key]?.title ?? ''}<span className="ml-2 text-xs text-[var(--muted)]">{translateAdminText("Edit card")}</span></summary>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <label className="admin-label">{translateAdminText("Card title")}<input value={activeCopy[key]?.title ?? ''} onChange={(e) => updateCopyField(key, 'title', e.target.value)} className="admin-field" /></label>
                  <label className="admin-label">{translateAdminText("Short description")}<input value={activeCopy[key]?.description ?? ''} onChange={(e) => updateCopyField(key, 'description', e.target.value)} className="admin-field" /></label>
                  <label className="admin-label md:col-span-2">{translateAdminText("Full card description")}<textarea rows={4} value={activeCopy[key]?.extras?.detail ?? ''} onChange={(e) => updateCopyExtra(key, 'detail', e.target.value)} className="admin-field" /></label>
                  <label className="admin-label">{translateAdminText("Card number")}<input value={activeCopy[key]?.extras?.number ?? ''} onChange={(e) => updateCopyExtra(key, 'number', e.target.value)} className="admin-field" /></label>
                  <label className="admin-label">{translateAdminText("Card icon / symbol")}
                    <select value={activeCopy[key]?.extras?.symbol ?? '✳'} onChange={(e) => updateCopyExtra(key, 'symbol', e.target.value)} className="admin-field">
                      {cardIconOptions.map((option) => <option key={option.value} value={option.value}>{option.value} · {translateAdminText(option.label)}</option>)}
                    </select>
                  </label>
                  <label className="admin-label">{translateAdminText("Accent colour")}<input type="color" value={activeCopy[key]?.extras?.accent ?? '#78d8ce'} onChange={(e) => updateCopyExtra(key, 'accent', e.target.value)} className="admin-field h-12 p-1" /></label>
                </div>
              </details>)}
            </div>
          </div>
          <div className="admin-panel">
            <h2 className="font-serif text-2xl text-[var(--text)]">{translateAdminText("Categories page")}</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">{translateAdminText("Customize the page headline and introduction. Filtering, search and result labels stay fixed.")}</p>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label className="admin-label">{translateAdminText("Eyebrow")}<input value={activeCopy.categories?.eyebrow ?? ''} onChange={(e) => updateCopyField('categories', 'eyebrow', e.target.value)} className="admin-field" /></label>
              <label className="admin-label">{translateAdminText("Page title")}<input value={activeCopy.categories?.title ?? ''} onChange={(e) => updateCopyField('categories', 'title', e.target.value)} className="admin-field" /></label>
              <label className="admin-label md:col-span-2">{translateAdminText("Page description")}<textarea rows={3} value={activeCopy.categories?.description ?? ''} onChange={(e) => updateCopyField('categories', 'description', e.target.value)} className="admin-field" /></label>
            </div>
          </div>
          <div className="admin-panel">
            <h2 className="font-serif text-2xl text-[var(--text)]">{translateAdminText("Account section")}</h2>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label className="admin-label">{translateAdminText("Title")}<input value={activeCopy.account?.title ?? ''} onChange={(e) => updateCopyField('account', 'title', e.target.value)} className="admin-field" /></label>
              <label className="admin-label">{translateAdminText("Description")}<textarea rows={2} value={activeCopy.account?.description ?? ''} onChange={(e) => updateCopyField('account', 'description', e.target.value)} className="admin-field" /></label>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3"><button disabled={busy} type="button" onClick={() => void saveCopy()} className="admin-primary">{busy ? translateAdminText('Saving…') : isPersianAdmin ? "ذخیره همه محتوای صفحه" : translateAdminText('Save all page content')}</button><span className="text-xs text-[var(--muted)]">{isPersianAdmin ? "محتوای فارسی برای بازدیدکنندگان فارسی‌زبان ذخیره می‌شود." : "Saved copy is shared with every visitor."}</span></div>
        </section>}
        {tab === 'seo' && <section className="admin-panel mt-7">
          <h2 className="font-serif text-2xl text-[var(--text)]">{translateAdminText("Search engine settings")}</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">{isPersianAdmin ? translateAdminText('Manage Persian browser titles and search descriptions.') : translateAdminText('Set the browser title and search description for every page.')}</p>
          {isPersianAdmin && !siteTranslationsReady && <p className="mt-4 rounded-lg border border-amber-500/25 bg-amber-500/5 p-3 text-xs leading-5 text-[var(--muted)]">{translateAdminText('Persian SEO storage is not available yet. Apply the localization migration before saving.')}{siteTranslationsError ? ' ' + translateAdminText('Database response: ') + translateAdminText(siteTranslationsError) : ''}</p>}
          <div className="mt-6 space-y-4">{Object.entries(pageLabels).map(([key,label]) => <div key={key} className="grid gap-3 rounded-xl border border-[var(--line)] p-4 md:grid-cols-[140px_1fr]">
            <p className="pt-2 text-sm font-medium text-[var(--text)]">{translateAdminText(label)}</p>
            <div dir={isPersianAdmin ? "rtl" : "ltr"} className="space-y-3">
              <label className="admin-label">{isPersianAdmin ? "عنوان سئو" : "SEO title"}<input dir={isPersianAdmin ? "rtl" : "ltr"} value={activeSeo[key]?.title ?? ''} onChange={(e) => updateSeoField(key, 'title', e.target.value)} className="admin-field" /></label>
              <label className="admin-label">{isPersianAdmin ? "توضیحات سئو" : "SEO description"}<textarea rows={3} dir={isPersianAdmin ? "rtl" : "ltr"} value={activeSeo[key]?.description ?? ''} onChange={(e) => updateSeoField(key, 'description', e.target.value)} className="admin-field" /></label>
            </div>
          </div>)}</div>
          <button disabled={busy || (isPersianAdmin && !siteTranslationsReady)} type="button" onClick={() => void saveSeo()} className="admin-primary mt-6">{busy ? translateAdminText('Saving…') : isPersianAdmin ? 'ذخیره تنظیمات سئو فارسی' : translateAdminText('Save SEO settings')}</button>
        </section>}
        {tab === 'ai-library' && <AiLibraryAdmin />}
        {tab === 'appearance' && <section className="mt-7 space-y-7">
          <section className="admin-panel">
            <h2 className="font-serif text-2xl text-[var(--text)]">{translateAdminText("Website identity")}</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">{translateAdminText("The website name is reused across site branding and text that refers to Glacier.")}</p>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label className="admin-label">{translateAdminText("Website name (English)")}<input dir="ltr" value={branding.name} onChange={(e) => setBranding((current) => ({ ...current, name: e.target.value }))} className="admin-field" placeholder={translateAdminText("Glacier")} /></label>
              <label className="admin-label">{translateAdminText("Website name (Persian)")}<input dir="rtl" lang="fa" value={branding.nameFa} onChange={(e) => setBranding((current) => ({ ...current, nameFa: e.target.value }))} className="admin-field" placeholder={translateAdminText("نام فارسی وب‌سایت (اختیاری)")} /><span className="mt-1 block text-xs font-normal text-[var(--muted)]">{translateAdminText("If left empty, the English website name is used on Persian pages.")}</span></label>
              <label className="admin-label">{translateAdminText("Hero tagline")}<input value={branding.tagline} onChange={(e) => setBranding((current) => ({ ...current, tagline: e.target.value }))} className="admin-field" placeholder={translateAdminText("Movies · Series · Discovery")} /></label>
            </div>
            <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">{translateAdminText("Icon beside the website name")}</p>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {([
                ['diamond', '◇', 'Diamond'],
                ['snowflake', '❄', 'Snowflake'],
                ['sparkle', '✳', 'Sparkle'],
                ['star', '✦', 'Star'],
              ] as const).map(([value, glyph, label]) => <button key={value} type="button" onClick={() => setBranding((current) => ({ ...current, icon: value }))} aria-pressed={branding.icon === value} className={branding.icon === value ? 'palette-card is-selected' : 'palette-card'}>
                <span className="block text-3xl text-[var(--accent)]">{glyph}</span><span className="mt-2 block text-sm font-medium text-[var(--text)]">{translateAdminText(label)}</span>
              </button>)}
            </div>
            <button disabled={busy || !branding.name.trim()} type="button" onClick={() => void saveBranding()} className="admin-primary mt-6">{busy ? translateAdminText('Saving…') : translateAdminText('Save website identity')}</button>
          </section>
          <section className="admin-panel">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-serif text-2xl text-[var(--text)]">{translateAdminText("Advertisements")}</h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">{translateAdminText("Show or hide all advertisement placements across the website.")}</p>
              </div>
              <label className="inline-flex items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--page)]/60 px-4 py-3 text-sm font-medium text-[var(--text)]">
                <span>{translateAdminText(adsEnabled ? "Enabled" : "Disabled")}</span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={adsEnabled}
                  disabled={busy || !adsSettingsReady}
                  onChange={(event) => void saveAdvertisementVisibility(event.target.checked)}
                  className="h-5 w-5 accent-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                />
              </label>
            </div>
            <p className="mt-3 text-xs leading-5 text-[var(--muted)]">{translateAdminText("When off, ad slots are removed completely and do not reserve space or affect page layout.")}</p>
            {!adsSettingsReady && <p className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 text-xs leading-5 text-[var(--muted)]">{translateAdminText("Apply the advertisement visibility migration in Supabase before changing this setting.")}</p>}
          </section>
          <section className="admin-panel">
            <h2 className="font-serif text-2xl text-[var(--text)]">{translateAdminText("Language fonts")}</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">{translateAdminText("Upload a separate font for each language. The English font never changes Persian typography, and the Persian font never changes English typography. Uploaded fonts use swap loading and are requested only when their language is active.")}</p>
            {!fontSettingsReady && <p className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 text-xs leading-5 text-[var(--muted)]">{translateAdminText('Font storage is not set up yet. Apply the language-font migration in Supabase before uploading files.')}{fontSettingsError ? ' ' + translateAdminText('Database response: ') + translateAdminText(fontSettingsError) : ''}</p>}
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              {(['en', 'fa'] as const).map((language) => {
                const currentFont = languageFonts[language]
                const isUploading = fontUploading === language
                const label = language === 'en' ? 'English font' : 'Persian font'
                return (
                  <div key={language} dir={language === 'fa' ? 'rtl' : 'ltr'} className="rounded-xl border border-[var(--line)] bg-[var(--page)]/60 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-base font-semibold text-[var(--text)]">{translateAdminText(label)}</h3>
                      <span className="rounded-full border border-[var(--line)] px-2.5 py-1 text-[10px] font-semibold text-[var(--muted)]">{language === 'en' ? 'EN · LTR' : 'FA · RTL'}</span>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-[var(--muted)]">{currentFont ? translateAdminText('Active file: ') + currentFont.font_name : translateAdminText('Using the built-in font set.')}</p>
                    <label className="admin-label mt-4">{translateAdminText('Choose font file')}
                      <input
                        type="file"
                        accept=".woff2,.woff,.ttf,.otf"
                        disabled={!fontSettingsReady || fontUploading !== null}
                        onChange={(event) => {
                          const file = event.currentTarget.files?.[0]
                          event.currentTarget.value = ''
                          if (file) void uploadLanguageFont(language, file)
                        }}
                        className="admin-field"
                      />
                    </label>
                    <p className="mt-2 text-[11px] leading-5 text-[var(--muted)]">{translateAdminText("Supported: WOFF2, WOFF, TTF and OTF · Maximum 10 MB.")}</p>
                    {currentFont && <button type="button" disabled={fontUploading !== null} onClick={() => void removeLanguageFont(language)} className="admin-secondary mt-4">{isUploading ? translateAdminText('Updating…') : translateAdminText('Remove custom font')}</button>}
                    {isUploading && <p role="status" className="mt-3 text-xs text-[var(--accent)]">{translateAdminText("Uploading font…")}</p>}
                  </div>
                )
              })}
            </div>
          </section>
          <section className="admin-panel">
            <h2 className="font-serif text-2xl text-[var(--text)]">{translateAdminText("Website colour palette")}</h2><p className="mt-2 text-sm text-[var(--muted)]">{translateAdminText("Choose one of three palettes. The header switch separately controls light and dark appearance.")}</p><div className="mt-6 grid gap-4 md:grid-cols-3">{([{id:'glacier',name:'Glacier',base:'#0b1626',surface:'#142b3b',accent:'#a28dff',description:'Midnight navy and violet'},{id:'aurora',name:'Aurora',base:'#101d2a',surface:'#1b3b43',accent:'#78d8ce',description:'Deep teal and icy mint'},{id:'ember',name:'Ember',base:'#211923',surface:'#3b2936',accent:'#f1bf79',description:'Plum and warm gold'}] as const).map((item) => <button key={item.id} type="button" onClick={() => void selectPalette(item.id)} aria-pressed={palette === item.id} className={palette === item.id ? 'palette-card is-selected' : 'palette-card'}><div className="flex gap-2"><span className="palette-swatch h-9 flex-1 rounded-lg" style={{background:item.base}}/><span className="palette-swatch h-9 flex-1 rounded-lg" style={{background:item.surface}}/><span className="palette-swatch h-9 w-9 rounded-lg" style={{background:item.accent}}/></div><p className="mt-4 font-semibold text-[var(--text)]">{translateAdminText(item.name)}</p><p className="mt-1 text-xs text-[var(--muted)]">{translateAdminText(item.description)}</p>{palette === item.id && <p className="mt-3 text-xs font-semibold text-[var(--accent)]">{translateAdminText("Currently selected")}</p>}</button>)}</div>
          </section>
        </section>}
          </div>
        </div>
      </div>
      {statisticsOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setStatisticsOpen(false)
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-statistics-heading"
            className="admin-panel w-full max-w-lg shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="admin-statistics-heading" className="font-serif text-2xl text-[var(--text)]">
                  {translateAdminText("Glacier statistics")}
                </h2>
                <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
                  {translateAdminText("View the current catalogue and member totals.")}
                </p>
              </div>
              <button
                type="button"
                autoFocus
                aria-label={translateAdminText("Close statistics")}
                onClick={() => setStatisticsOpen(false)}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--line)] text-[var(--text)] transition hover:border-[var(--accent)] hover:bg-[var(--page)]"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-4 w-4">
                  <path d="m18 6-12 12M6 6l12 12" />
                </svg>
              </button>
            </div>

            {statisticsLoading && (
              <p role="status" className="mt-6 rounded-xl border border-[var(--line)] bg-[var(--page)]/60 px-4 py-5 text-sm text-[var(--muted)]">
                {translateAdminText("Loading statistics…")}
              </p>
            )}
            {statisticsError && (
              <p role="alert" className="mt-6 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-4 text-sm leading-6 text-[var(--muted)]">
                {translateAdminText(statisticsError)}
              </p>
            )}
            {adminStatistics && (
              <>
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-[var(--line)] bg-[var(--page)]/60 p-5">
                    <p className="text-xs font-medium text-[var(--muted)]">{translateAdminText("Catalogue titles")}</p>
                    <AnimatedCount
                      value={adminStatistics.catalogueTitleCount}
                      locale={isPersianAdmin ? 'fa-IR' : 'en-US'}
                      className="mt-3 block font-mono text-4xl font-semibold tabular-nums text-[var(--accent)]"
                    />
                  </div>
                  <div className="rounded-2xl border border-[var(--line)] bg-[var(--page)]/60 p-5">
                    <p className="text-xs font-medium text-[var(--muted)]">{translateAdminText("Accounts that have signed in")}</p>
                    <AnimatedCount
                      value={adminStatistics.signedInAccountCount}
                      locale={isPersianAdmin ? 'fa-IR' : 'en-US'}
                      className="mt-3 block font-mono text-4xl font-semibold tabular-nums text-[var(--accent)]"
                    />
                  </div>
                </div>
                <p className="mt-4 text-xs leading-6 text-[var(--muted)]">
                  {translateAdminText("The signed-in total counts accounts that have signed in at least once; it is not a live online-user count.")}
                </p>
              </>
            )}

            <div className="mt-6 flex justify-end">
              <button type="button" onClick={() => setStatisticsOpen(false)} className="admin-primary">
                {translateAdminText("Close")}
              </button>
            </div>
          </section>
        </div>
      )}
      <AdminFeedbackLayer busy={isSaving} dialog={adminDialog} onConfirm={confirmPendingDelete} onClose={closeAdminDialog} />
    </main>
  )
}
