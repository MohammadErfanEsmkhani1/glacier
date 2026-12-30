import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { motion } from 'framer-motion'
import { useFavorites } from '../lib/favorites'
import { supabase } from '../lib/supabase'
import { cacheCatalogTitle, getTitleUrl, type CatalogKind, type CatalogTitle } from '../lib/catalog'
import { getPosterImageSrcSet, getPosterImageUrl } from '../lib/imagekit'
import { useSiteBranding } from '../lib/siteStorage'
import { recordRecentlyWatched } from '../lib/personalLists'
import { getPersonDisplayName, type Person } from '../lib/people'
import LocalizedTitle from './LocalizedTitle'
import { getCurrentLocale, getRoutePath, localizePath, translate, translateGenres } from '../lib/i18n'
import AdSlot from './AdSlot'
import { useAdsEnabled } from '../lib/ads'

type TitlePageProps = { titleId?: string; titleSlug?: string }
type DownloadQuality = '360p' | '480p' | '720p' | '1080p'
type DownloadVersion = 'subbed' | 'dubbed' | 'persian'
type TitlePerson = Person & { sort_order: number }
type DisplayPerson = { id: string; name: string; profilePosterUrl: string | null }
type SubtitleDownload = { id: string; language_code: 'en' | 'fa'; track_label: string; file_name: string; file_format: string; season_number: number | null; episode_number: number | null; signedUrl: string }

function TitleBrief({ title }: { title: CatalogTitle }) {
  return (
    <aside className="title-brief" aria-label={translate('Brief')}>
      <h2 id="title-brief-heading" className="title-brief-heading">{translate('Brief')}</h2>
      <dl className="title-brief-list">
        <div className="title-brief-item">
          <dt>{translate('Type')}</dt>
          <dd>{translate(title.kind === 'movie' ? 'Movie' : 'Series')}</dd>
        </div>
        {title.year > 0 && <div className="title-brief-item">
          <dt>{translate('Year')}</dt>
          <dd>{title.year}</dd>
        </div>}
        {title.genre?.trim() && <div className="title-brief-item">
          <dt>{translate('Genre')}</dt>
          <dd>{translateGenres(title.genre, title.persianGenre)}</dd>
        </div>}
      </dl>
    </aside>
  )
}

const downloadQualities: {
  value: DownloadQuality
  name: string
  description: string
  recommended?: boolean
}[] = [
  { value: '360p', name: 'Low', description: 'Lighter on data' },
  { value: '480p', name: 'SD', description: 'Everyday viewing' },
  { value: '720p', name: 'HD', description: 'Sharp HD picture', recommended: true },
  { value: '1080p', name: 'Full HD', description: 'Extra crisp detail' },
]

function getSafeReturnPath() {
  const fallback = localizePath('/categories')
  try {
    if (!document.referrer) return fallback
    const previousPage = new URL(document.referrer)
    const previousPagePath = getRoutePath(previousPage.pathname)
    if (previousPage.origin !== window.location.origin || previousPagePath.startsWith('/title/')) return fallback
    return previousPage.pathname + previousPage.search + previousPage.hash
  } catch {
    return fallback
  }
}

function handleTitlePageBack(event: MouseEvent<HTMLAnchorElement>) {
  if (window.history.length < 2 || !document.referrer) return

  try {
    const previousPage = new URL(document.referrer)
    const previousPagePath = previousPage.pathname.startsWith('/fa/')
      ? previousPage.pathname.slice(3)
      : previousPage.pathname
    const canReturnToPreviousPage = previousPage.origin === window.location.origin
      && !previousPagePath.startsWith('/title/')

    // Use real browser history so Reloading.js sees the same Back navigation
    // as the browser's own Back button. The href remains the fallback.
    if (canReturnToPreviousPage) {
      event.preventDefault()
      window.history.back()
    }
  } catch {
    // Keep the normal href fallback for an invalid referrer.
  }
}

export default function TitlePage({ titleId, titleSlug }: TitlePageProps) {
  const adsEnabled = useAdsEnabled()
  const branding = useSiteBranding()
  const { userId, favoriteIds, toggleFavorite, loading: favoritesLoading } = useFavorites()
  const [title, setTitle] = useState<CatalogTitle | null>(null)
  const [titlePeople, setTitlePeople] = useState<TitlePerson[]>([])
  const [peopleDirectoryReady, setPeopleDirectoryReady] = useState(false)
  const lastRecordedRecentKey = useRef<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [selectedQuality, setSelectedQuality] = useState<DownloadQuality>('720p')
  const [selectedVersion, setSelectedVersion] = useState<DownloadVersion>('subbed')
  const [downloadLinks, setDownloadLinks] = useState<Partial<Record<DownloadVersion, Partial<Record<DownloadQuality, string>>>>>({})
  const [subtitleDownloads, setSubtitleDownloads] = useState<SubtitleDownload[]>([])
  const [descriptionExpanded, setDescriptionExpanded] = useState(false)

  useEffect(() => {
    let active = true
    const loadTitle = async () => {
      setTitlePeople([])
      setPeopleDirectoryReady(false)
      setDescriptionExpanded(false)
      setDownloadLinks({})
      if (!supabase) {
        if (active) { setLoadError(`The ${branding.name} catalogue is not connected.`); setLoading(false) }
        return
      }
      const titleQuery = supabase.from('titles')
        .select('id,slug,title,kind,release_year,genre,short_description,full_description,actors,director,poster_url,banner_url,featured,persian_original')
      const { data, error } = titleId
        ? await titleQuery.eq('id', titleId).maybeSingle()
        : await titleQuery.eq('slug', titleSlug ?? '').maybeSingle()

      if (!active) return
      if (error || !data) {
        setLoadError(error ? 'We could not load this title. Please try again.' : 'This title could not be found.')
        setLoading(false)
        return
      }
      let titleTranslation: { display_title: string; display_mode: 'persian_only' | 'original_and_persian'; short_description: string; full_description: string } | null = null
      let persianGenreTranslation = ''
      if (getCurrentLocale() === 'fa') {
        const { data: translation, error: translationError } = await supabase.from('title_translations')
          .select('display_title,display_mode,short_description,full_description')
          .eq('title_id', data.id).eq('language_code', 'fa').maybeSingle()
        if (!translationError && translation) titleTranslation = translation
        else if (translationError) console.info('Persian title translation is not available yet:', translationError.message)
        const { data: genreTranslation, error: genreTranslationError } = await supabase.from('title_translations')
          .select('persian_genre')
          .eq('title_id', data.id).eq('language_code', 'fa').maybeSingle()
        if (!genreTranslationError) persianGenreTranslation = genreTranslation?.persian_genre ?? ''
        else console.info('Admin-managed Persian genre is not available yet:', genreTranslationError.message)
      }
      if (!active) return
      const item: CatalogTitle = {
        id: data.id,
        slug: data.slug,
        title: data.title,
        persianTitle: titleTranslation?.display_title ?? undefined,
        persianGenre: persianGenreTranslation || undefined,
        persianDisplayMode: titleTranslation?.display_mode ?? 'persian_only',
        persianShortDescription: titleTranslation?.short_description ?? undefined,
        persianFullDescription: titleTranslation?.full_description ?? undefined,
        kind: data.kind as CatalogKind,
        year: data.release_year ?? 0,
        genre: data.genre,
        short_description: data.short_description ?? '',
        full_description: data.full_description ?? '',
        actors: data.actors ?? '',
        director: data.director ?? '',
        poster_url: data.poster_url,
        banner_url: data.banner_url ?? null,
        featured: data.featured,
        persianOriginal: data.persian_original === true,
      }
      // Save this public title record locally before the visitor returns Home.
      // The Home catalogue can then render it without waiting for a full-table query.
      cacheCatalogTitle(item)
      setTitle(item)

      const canonicalUrl = getTitleUrl(item)
      if (window.location.pathname + window.location.search !== canonicalUrl) {
        window.history.replaceState(window.history.state, '', canonicalUrl)
      }
      const displayTitle = getCurrentLocale() === 'fa' && item.persianTitle
        ? item.persianDisplayMode === 'original_and_persian' ? item.title + ' - ' + item.persianTitle : item.persianTitle
        : item.title
      document.title = displayTitle + ' — ' + branding.name
      const descriptionMeta = document.querySelector<HTMLMetaElement>('meta[name="description"]')
      const description = getCurrentLocale() === 'fa' ? item.persianShortDescription : item.short_description
      if (descriptionMeta) descriptionMeta.content = description || 'Discover ' + displayTitle + ' on ' + branding.name + '.'

      const { data: linkRows, error: linkError } = await supabase.from('title_download_links').select('version,quality,url').eq('title_id', item.id)
      if (!active) return
      if (linkError) console.error('Could not load title download links:', linkError.message)

      const { data: creditRows, error: creditError } = await supabase
        .from('title_people')
        .select('person_id,sort_order')
        .eq('title_id', item.id)
        .order('sort_order', { ascending: true })
      if (!active) return
      if (creditError) {
        // Older database deployments continue to display the legacy text credits.
        console.warn('Shared people directory is not available yet:', creditError.message)
        setPeopleDirectoryReady(false)
        setTitlePeople([])
      } else if (!creditRows || creditRows.length === 0) {
        setPeopleDirectoryReady(true)
        setTitlePeople([])
      } else {
        const personIds = creditRows.map((row) => row.person_id)
        const { data: peopleRows, error: peopleError } = await supabase
          .from('people')
          .select('id,first_name,family_name,profile_poster_url,role')
          .in('id', personIds)
        if (!active) return
        if (peopleError) {
          console.warn('Title people could not be loaded:', peopleError.message)
          setPeopleDirectoryReady(false)
          setTitlePeople([])
        } else {
          const peopleById = new Map(((peopleRows ?? []) as Person[]).map((person) => [person.id, person]))
          const orderedPeople = creditRows.flatMap((credit) => {
            const person = peopleById.get(credit.person_id)
            return person ? [{ ...person, sort_order: credit.sort_order }] : []
          })
          setTitlePeople(orderedPeople)
          setPeopleDirectoryReady(true)
        }
      }

      const nextLinks: Partial<Record<DownloadVersion, Partial<Record<DownloadQuality, string>>>> = {
        subbed: {},
        dubbed: {},
        persian: {},
      }
      for (const row of linkRows ?? []) {
        const version = row.version as DownloadVersion
        if (
          (version === 'subbed' || version === 'dubbed' || version === 'persian')
          && ['360p', '480p', '720p', '1080p'].includes(row.quality)
          && typeof row.url === 'string'
          && row.url.trim()
        ) {
          nextLinks[version]![row.quality as DownloadQuality] = row.url
        }
      }
      setDownloadLinks(nextLinks)
      const preferredSelections: [DownloadVersion, DownloadQuality][] = item.persianOriginal
        ? [['persian', '720p'], ['persian', '1080p'], ['persian', '480p'], ['persian', '360p']]
        : [
            ['subbed', '720p'], ['subbed', '1080p'], ['subbed', '480p'], ['subbed', '360p'],
            ['dubbed', '720p'], ['dubbed', '1080p'], ['dubbed', '480p'], ['dubbed', '360p'],
          ]
      const firstAvailable = preferredSelections.find(([version, quality]) => Boolean(nextLinks[version]?.[quality]))
      setSelectedVersion(firstAvailable?.[0] ?? (item.persianOriginal ? 'persian' : 'subbed'))
      if (firstAvailable) setSelectedQuality(firstAvailable[1])
      setLoading(false)


    }
    void loadTitle()
    return () => { active = false }
  }, [titleId, titleSlug, branding.name])

  useEffect(() => {
    let active = true
    const loadSubtitleDownloads = async () => {
      const client = supabase
      if (!client || !title) { setSubtitleDownloads([]); return }
      try {
        const { data, error } = await client.from('ai_subtitle_tracks')
          .select('id,language_code,track_label,file_name,file_format,storage_path,season_number,episode_number')
          .eq('title_id', title.id)
          .eq('status', 'approved')
          .eq('allow_download', true)
          .order('language_code', { ascending: true })
          .order('season_number', { ascending: true })
          .order('episode_number', { ascending: true })
        if (error || !data) { if (active) setSubtitleDownloads([]); return }
        const signed = await Promise.all(data.map(async (track) => {
          const { data: urlData, error: urlError } = await client.storage
            .from('glacier-subtitles')
            .createSignedUrl(track.storage_path, 3600, { download: track.file_name })
          if (urlError || !urlData?.signedUrl) return null
          return { ...track, signedUrl: urlData.signedUrl } as SubtitleDownload
        }))
        if (active) setSubtitleDownloads(signed.filter((item): item is SubtitleDownload => item !== null))
      } catch {
        if (active) setSubtitleDownloads([])
      }
    }
    void loadSubtitleDownloads()
    return () => { active = false }
  }, [title])

  // Record only after the shared auth store exposes the signed-in user.
  // This avoids losing the local update when the title query wins the race
  // against the initial Supabase auth-session check.
  useEffect(() => {
    if (!title) return
    const key = (userId ?? 'auth-pending') + ':' + title.id
    if (lastRecordedRecentKey.current === key) return

    // Also register the title while auth is still resolving. The shared store
    // will temporarily queue it locally and attach it to the account on auth.
    const recorded = recordRecentlyWatched(title, userId)
    if (recorded) lastRecordedRecentKey.current = userId + ':' + title.id
  }, [title, userId])

  const availableSubbedQualities = title?.persianOriginal ? [] : downloadQualities.filter((quality) => Boolean(downloadLinks.subbed?.[quality.value]))
  const availableDubbedQualities = title?.persianOriginal ? [] : downloadQualities.filter((quality) => Boolean(downloadLinks.dubbed?.[quality.value]))
  const availablePersianQualities = title?.persianOriginal ? downloadQualities.filter((quality) => Boolean(downloadLinks.persian?.[quality.value])) : []
  const totalDownloadOptions = availableSubbedQualities.length + availableDubbedQualities.length + availablePersianQualities.length
  const requestedQualityAvailable = title?.persianOriginal
    ? selectedVersion === 'persian' && Boolean(downloadLinks.persian?.[selectedQuality])
    : selectedVersion !== 'persian' && Boolean(downloadLinks[selectedVersion]?.[selectedQuality])
  const activeDownloadVersion: DownloadVersion = requestedQualityAvailable
    ? selectedVersion
    : title?.persianOriginal ? 'persian' : availableSubbedQualities.length > 0 ? 'subbed' : 'dubbed'
  const activeDownloadList = activeDownloadVersion === 'persian'
    ? availablePersianQualities
    : activeDownloadVersion === 'subbed' ? availableSubbedQualities : availableDubbedQualities
  const activeDownloadQuality = activeDownloadList.find((quality) => quality.value === selectedQuality) ?? activeDownloadList[0]
  const castDisplay: DisplayPerson[] = peopleDirectoryReady
    ? titlePeople.filter((person) => person.role === 'actor').map((person) => ({ id: person.id, name: getPersonDisplayName(person), profilePosterUrl: person.profile_poster_url }))
    : (title?.actors ?? '').split(/\r?\n/).map((name, index) => ({ id: 'legacy-cast-' + index, name: name.trim(), profilePosterUrl: null })).filter((person) => person.name)
  const directorDisplay: DisplayPerson[] = peopleDirectoryReady
    ? titlePeople.filter((person) => person.role === 'director').map((person) => ({ id: person.id, name: getPersonDisplayName(person), profilePosterUrl: person.profile_poster_url }))
    : (title?.director ?? '').split(/\r?\n/).map((name, index) => ({ id: 'legacy-director-' + index, name: name.trim(), profilePosterUrl: null })).filter((person) => person.name)
  const isFavorite = Boolean(title && favoriteIds.includes(title.id))
  const returnTo = getSafeReturnPath()
  // Use the configured wide banner unchanged. The poster transformer creates
  // portrait crops, so it is only appropriate for the fallback poster.
  const bannerImage = title?.banner_url || getPosterImageUrl(title?.poster_url, 1600)

  // Mirror the banner source onto the document canvas so the artwork can also
  // show through a transparent scrollbar gutter outside the layout viewport.
  useEffect(() => {
    const root = document.documentElement
    if (!bannerImage) {
      root.style.removeProperty('--title-page-banner-source')
      return
    }
    root.style.setProperty('--title-page-banner-source', `url(${JSON.stringify(bannerImage)})`)
    return () => {
      root.style.removeProperty('--title-page-banner-source')
    }
  }, [bannerImage])

  const renderDownloadGroup = (
    version: DownloadVersion,
    heading: string,
    description: string,
    availableQualities: typeof downloadQualities,
  ) => (
    <div key={version} className="min-w-0">
      <div>
        <h3 className="download-group-heading font-serif text-xl text-[var(--text)]">{translate(heading)}</h3>
        <p className="download-group-description mt-2 text-sm leading-6 text-[var(--muted)]">{translate(description)}</p>
      </div>
      <div className="download-quality-grid mt-3 grid grid-cols-2 gap-2 sm:gap-3" role="group" aria-label={heading + ' download qualities'}>
        {availableQualities.map((quality, qualityIndex) => {
          const isSelected = selectedVersion === version && selectedQuality === quality.value
          const versionLabel = translate(version === 'persian' ? 'Persian original' : version === 'subbed' ? 'Subbed' : 'Dubbed')
          return (
            <button
              key={quality.value}
              type="button"
              aria-pressed={isSelected}
              aria-label={quality.value + ' (' + quality.name + ') - ' + versionLabel}
              onClick={() => { setSelectedVersion(version); setSelectedQuality(quality.value) }}
              className={'download-quality-card' + (isSelected ? ' is-selected' : '')}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className="download-quality-resolution">{quality.value}</span>
                {isSelected ? (
                  <span className="download-quality-check" aria-label="Selected">✓</span>
                ) : (
                  <span className="download-quality-radio" aria-hidden="true" />
                )}
              </span>
              <span className="download-quality-name">{quality.value} ({translate(quality.name)}){version === 'persian' ? '' : ' - ' + versionLabel}</span>
              <span className="download-quality-description">{translate(quality.description)}</span>
              <span className="download-quality-meter" aria-label={translate('Quality level') + ' ' + (qualityIndex + 1) + ' ' + translate('of') + ' ' + availableQualities.length}>
                {Array.from({ length: availableQualities.length }, (_, index) => (
                  <span key={index} className={index <= qualityIndex ? 'is-filled' : ''} />
                ))}
              </span>
              {quality.recommended && <span className="download-recommended">{translate('RECOMMENDED')}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )


  return (
    <main dir={getCurrentLocale() === 'fa' ? 'rtl' : 'ltr'} data-preloader-pending={loading || favoritesLoading ? 'true' : undefined} className="title-page-main relative isolate min-h-screen px-5 pb-24 pt-36 sm:px-8">
      {!loading && title && (
        <div className="title-page-banner" aria-hidden="true">
          {bannerImage && (
            <img
              src={bannerImage}
              alt=""
              className="title-page-banner-image"
            />
          )}
          <div className="title-page-banner-fade" />
        </div>
      )}
      <div className="relative z-10 mx-auto max-w-6xl">
        <a
          href={returnTo}
          onClick={handleTitlePageBack}
          aria-label={translate("Back")}
          className="back-navigation-button mb-7 inline-flex items-center gap-2 rounded-full border border-[var(--line)] px-4 py-2 text-sm text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--text)]"
        >
          <span aria-hidden="true">←</span>
          {translate("Back")}
        </a>
        {loading ? (
          <div className="py-28 text-center text-sm text-[var(--muted)]">{translate("Loading title…")}</div>
        ) : loadError || !title ? (
          <div className="mx-auto max-w-xl py-24 text-center"><h1 className="font-serif text-4xl text-[var(--text)]">{translate("Title unavailable")}</h1><p className="mt-4 text-sm leading-7 text-[var(--muted)]">{loadError}</p><a href={returnTo} onClick={handleTitlePageBack} className="back-navigation-button mt-7 inline-flex rounded-full bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-[#101628]">{translate("Back")}</a></div>
        ) : (
          <>
            <motion.article initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55 }} className="title-page-layout mt-10 grid items-start gap-10 md:grid-cols-[minmax(184px,0.55fr)_1.45fr] md:gap-16">
              <div className="title-page-poster-column mx-auto w-full max-w-[184px]">
                {title.poster_url ? <img src={getPosterImageUrl(title.poster_url, 360)} srcSet={getPosterImageSrcSet(title.poster_url)} sizes="184px" alt={translate('Poster for') + ' ' + title.title} className="aspect-[2/3] w-full rounded-xl border border-[var(--line)] object-cover shadow-2xl" /> : <div className="catalogue-artwork home-artwork artwork-0 aspect-[2/3] w-full rounded-xl"><span className="rounded-full border border-white/25 bg-black/20 px-3 py-1 text-[10px] uppercase tracking-[0.16em] text-white" >{translate(title.kind === 'movie' ? 'Movie' : 'Series')}</span></div>}
              </div>
              <div className="title-page-details flex min-w-0 flex-col justify-center py-1 md:min-h-[276px]">
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--accent)]">{branding.name} catalogue</p>
                <h1 className="mt-5 font-serif text-4xl leading-tight text-[var(--text)] sm:text-5xl"><LocalizedTitle title={title} /></h1>
                
                {userId ? (
                  <button type="button" disabled={favoritesLoading} aria-pressed={isFavorite} onClick={() => void toggleFavorite(title.id)} className="favorite-action mt-5 self-start rounded-full border border-[var(--line)] px-6 py-3 text-sm font-medium text-[var(--text)] transition hover:border-[var(--accent)] hover:bg-[var(--surface)] disabled:opacity-50">{translate(isFavorite ? '♥ Saved to favorites' : '♡ Add to favorites')}</button>
                ) : (
                  <a href={localizePath("/register")} className="favorite-action mt-5 inline-flex self-start rounded-full border border-[var(--line)] px-6 py-3 text-sm font-medium text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--text)]">{translate("Sign in to save")}</a>
                )}
                <div className="mt-8 h-px w-20 bg-[var(--accent)]/60" />
              </div>
              <div className="title-info-stack md:col-span-2">
                  <div className="title-info-primary">
                  <section className="title-info-accordion" aria-labelledby="title-description-heading">
                    <button
                      type="button"
                      className="title-info-toggle"
                      aria-expanded={descriptionExpanded}
                      aria-controls="title-full-description"
                      onClick={() => setDescriptionExpanded((expanded) => !expanded)}
                    >
                      <span className="title-info-toggle-copy">
                        <span id="title-description-heading">{translate("About the movie")}</span>
                        <span className="title-info-summary-hint">{translate("Full description")}</span>
                      </span>
                      <motion.span
                        className="title-info-toggle-icon"
                        aria-hidden="true"
                      >
                        <motion.span
                          className="title-info-toggle-symbol title-info-toggle-plus"
                          animate={{
                            opacity: descriptionExpanded ? 0 : 1,
                            scale: descriptionExpanded ? 0.65 : 1,
                            rotate: descriptionExpanded ? 45 : 0,
                          }}
                          transition={{ duration: 0.22, ease: 'easeInOut' }}
                        >+</motion.span>
                        <motion.span
                          className="title-info-toggle-symbol title-info-toggle-minus"
                          animate={{
                            opacity: descriptionExpanded ? 1 : 0,
                            scale: descriptionExpanded ? 1 : 0.65,
                            rotate: descriptionExpanded ? 0 : -45,
                          }}
                          transition={{ duration: 0.22, ease: 'easeInOut' }}
                        >−</motion.span>
                      </motion.span>
                    </button>
                    <motion.div
                      id="title-full-description"
                      className="title-info-content-clip"
                      initial={false}
                      animate={{
                        height: descriptionExpanded ? 'auto' : 0,
                        opacity: descriptionExpanded ? 1 : 0,
                      }}
                      transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
                      aria-hidden={!descriptionExpanded}
                    >
                      <div className="title-info-content">
                        <p className="whitespace-pre-line text-base leading-8 text-start text-[var(--muted)]">{(getCurrentLocale() === 'fa' ? title.persianFullDescription : title.full_description) || translate('A full description for this title will be added soon.')}</p>
                      </div>
                    </motion.div>
                  </section>
                  <section className="title-people-section" aria-labelledby="cast-heading">
                    <h2 id="cast-heading" className="title-people-heading">{translate("Cast")}</h2>
                    {castDisplay.length > 0 ? (
                      <div className="title-people-scroll" aria-label="Cast, horizontally scrollable">
                        {castDisplay.map((person) => (
                          <div key={person.id} className="title-person-card">
                            <div className="title-person-photo" aria-label={person.profilePosterUrl ? person.name + ' profile poster' : 'Cast member photo placeholder'}>
                              {person.profilePosterUrl
                                ? <img src={person.profilePosterUrl} alt={person.name} loading="lazy" className="h-full w-full object-cover" />
                                : <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="8" r="3.3"/><path d="M5.5 20c.5-3.5 2.8-5.3 6.5-5.3s6 1.8 6.5 5.3"/></svg>}
                            </div>
                            <span className="text-sm font-medium text-[var(--text)]">{person.name}</span>
                          </div>
                        ))}
                      </div>
                    ) : <p className="text-sm text-[var(--muted)]">{translate("Cast information will be added soon.")}</p>}
                  </section>
                  <section className="title-people-section" aria-labelledby="directors-heading">
                    <h2 id="directors-heading" className="title-people-heading">{translate("Directors")}</h2>
                    {directorDisplay.length > 0 ? (
                      <div className="title-people-scroll" aria-label="Directors, horizontally scrollable">
                        {directorDisplay.map((person) => (
                          <div key={person.id} className="title-person-card title-director-card">
                            <div className="title-person-photo" aria-label={person.profilePosterUrl ? person.name + ' profile poster' : 'Director photo placeholder'}>
                              {person.profilePosterUrl
                                ? <img src={person.profilePosterUrl} alt={person.name} loading="lazy" className="h-full w-full object-cover" />
                                : <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="8" r="3.3"/><path d="M5.5 20c.5-3.5 2.8-5.3 6.5-5.3s6 1.8 6.5 5.3"/></svg>}
                            </div>
                            <span className="text-sm font-medium text-[var(--text)]">{person.name}</span>
                          </div>
                        ))}
                      </div>
                    ) : <p className="text-sm text-[var(--muted)]">{translate("Director information will be added soon.")}</p>}
                  </section>
                  </div>
                  {adsEnabled ? (
                    <div className="title-brief-column">
                      <TitleBrief title={title} />
                      <AdSlot placement="title-page-brief" variant="title-card" />
                    </div>
                  ) : <TitleBrief title={title} />}
              </div>
            </motion.article>

            {totalDownloadOptions > 0 && <motion.section
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.12 }}
              aria-labelledby="download-heading"
              className="download-panel mt-10"
            >
              <div className="download-panel-glow" aria-hidden="true" />
              <div className="relative z-10">
                <div className="download-panel-header flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p className="download-eyebrow">{translate("Your viewing experience")}</p>
                    <h2 id="download-heading" className="mt-3 font-serif text-3xl text-[var(--text)] sm:text-4xl">{translate("Download")}</h2>
                    <p className="download-panel-description mt-3 max-w-xl text-sm leading-7 text-[var(--muted)]">{translate(title.persianOriginal ? "Download the original Persian-language version in your preferred quality." : "Choose a subtitled or Persian-dubbed version and select the picture quality you prefer.")}</p>
                  </div>
                  <div className="download-format-chip">
                    <span className="download-format-dot" aria-hidden="true" />
                    <span>{translate("VIDEO QUALITY")}</span>
                    <span className="download-format-divider" />
                    <span>{totalDownloadOptions} {translate("OPTIONS")}</span>
                  </div>
                </div>

                <div className={availableSubbedQualities.length > 0 && availableDubbedQualities.length > 0 ? 'download-groups mt-6 grid gap-6 md:grid-cols-2' : 'download-groups mt-6 grid gap-6'}>
                  {title.persianOriginal
                    ? renderDownloadGroup('persian', 'Persian original', 'Original Persian-language release.', availablePersianQualities)
                    : <>
                        {availableSubbedQualities.length > 0 && renderDownloadGroup(
                          'subbed',
                          'Subtitled',
                          'Movie with Persian subtitles',
                          availableSubbedQualities,
                        )}
                        {availableDubbedQualities.length > 0 && renderDownloadGroup(
                          'dubbed',
                          'Dubbed',
                          'Movie dubbed in Persian',
                          availableDubbedQualities,
                        )}
                      </>}
                </div>

                <div className="download-action-row">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--muted)]">{translate("Selected quality")}</p>
                    <p className="mt-1 text-sm font-semibold text-[var(--text)]">
                      {activeDownloadQuality ? activeDownloadQuality.value + ' (' + activeDownloadQuality.name + ')' + (activeDownloadVersion === 'persian' ? '' : ' - ' + (activeDownloadVersion === 'subbed' ? 'Subbed' : 'Dubbed')) : ''}
                    </p>
                  </div>
                  <a
                    href={activeDownloadQuality ? downloadLinks[activeDownloadVersion]?.[activeDownloadQuality.value] : undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="download-action-button"
                    download
                  >
                    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
                      <path d="M10 2.75v9.5m0 0 3.5-3.5M10 12.25l-3.5-3.5M3.25 13.5v2.25c0 .55.45 1 1 1h11.5c.55 0 1-.45 1-1V13.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    {translate('Download')}
                  </a>
                </div>
              </div>
            </motion.section>}
            {totalDownloadOptions === 0 && <motion.section
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.12 }}
              aria-labelledby="coming-soon-heading"
              dir={getCurrentLocale() === 'fa' ? 'rtl' : 'ltr'}
              lang={getCurrentLocale()}
              className="relative mt-10 overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)]/80 px-6 py-10 text-center shadow-[0_20px_55px_rgba(0,0,0,.12)] sm:px-10 sm:py-12"
            >
              <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[var(--accent)] to-transparent" aria-hidden="true" />
              <div className="relative mx-auto flex max-w-xl flex-col items-center">
                <div className="grid h-16 w-16 place-items-center rounded-2xl border border-[var(--line)] bg-[var(--page)] text-[var(--accent)] shadow-inner">
                  <svg viewBox="0 0 48 48" className="h-8 w-8" fill="none" aria-hidden="true">
                    <circle cx="24" cy="25" r="15" stroke="currentColor" strokeWidth="1.8" />
                    <path d="M24 16v9l6 4M18 5h12M24 5v5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M37 9l1.5 3.5L42 14l-3.5 1.5L37 19l-1.5-3.5L32 14l3.5-1.5L37 9Z" fill="currentColor" opacity=".8" />
                  </svg>
                </div>
                <h2
                  id="coming-soon-heading"
                  className={getCurrentLocale() === 'fa'
                    ? 'mt-5 text-3xl font-bold leading-relaxed tracking-normal text-[var(--text)] sm:text-4xl'
                    : 'mt-5 font-serif text-4xl text-[var(--text)] sm:text-5xl'}
                >
                  {translate('Coming Soon')}
                </h2>
                <p className="mt-3 max-w-lg text-sm leading-8 text-[var(--muted)]">
                  {translate('Download links for this title will be available here soon.')}
                </p>
              </div>
            </motion.section>}
            {subtitleDownloads.length > 0 && <section className="subtitle-download-panel mt-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)]/70 p-4 sm:p-5" aria-labelledby="subtitle-downloads-heading">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">{translate('Subtitle files')}</p>
                <h2 id="subtitle-downloads-heading" className="mt-2 font-serif text-2xl text-[var(--text)]">{translate('Available subtitles')}</h2>
                <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{translate('Download subtitle tracks for this title.')}</p>
              </div>
              <div className="mt-5 grid gap-2 sm:grid-cols-2">
                {subtitleDownloads.map((track) => <a key={track.id} href={track.signedUrl} download={track.file_name} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] p-3 text-sm text-[var(--text)] transition hover:border-[var(--accent)]">
                  <span className="min-w-0"><span className="block font-medium">{track.track_label || (track.language_code === 'fa' ? 'Persian subtitles' : 'English subtitles')}</span><span className="mt-1 block text-[10px] text-[var(--muted)]">{track.language_code.toUpperCase()} · {track.file_format.toUpperCase()}{track.season_number ? ' · S' + track.season_number + ' E' + track.episode_number : ''}</span></span>
                  <span className="shrink-0 text-xs text-[var(--accent)]">{translate('Download')} ↓</span>
                </a>)}
              </div>
            </section>}

          </>
        )}
      </div>
    </main>
  )
}
