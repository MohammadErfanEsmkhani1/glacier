import { useMemo, useState } from 'react'
import type { CatalogTitle } from '../lib/catalog'
import type { AiRecommendation } from '../lib/aiDiscovery'
import { getCurrentLocale, localizePath, translate } from '../lib/i18n'
import LocalizedTitle from './LocalizedTitle'

type Props = {
  items: AiRecommendation[]
  catalog: CatalogTitle[]
}

type NetworkNode = {
  item: AiRecommendation
  catalogTitle?: CatalogTitle
  genres: string[]
  x: number
  y: number
  index: number
}

type PeerEdge = {
  from: NetworkNode
  to: NetworkNode
  sharedGenres: string[]
}

const CORE = { x: 500, y: 310 }

function parseGenres(value: string) {
  return [...new Set(
    value
      .split(/[,;|/·]+/)
      .map((genre) => genre.trim().replace(/\s+/g, ' '))
      .filter(Boolean),
  )]
}

function createLayout(count: number) {
  if (count === 0) return []

  const outerCount = count <= 6 ? count : Math.ceil(count / 2)
  const innerCount = count - outerCount
  const outer = Array.from({ length: outerCount }, (_, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / outerCount
    return {
      x: CORE.x + Math.cos(angle) * 410,
      y: CORE.y + Math.sin(angle) * 245,
    }
  })
  const inner = Array.from({ length: innerCount }, (_, index) => {
    const angle = -Math.PI / 2 + ((index + 0.5) * Math.PI * 2) / innerCount
    return {
      x: CORE.x + Math.cos(angle) * 260,
      y: CORE.y + Math.sin(angle) * 150,
    }
  })

  return [...outer, ...inner]
}

function buildPeerEdges(nodes: NetworkNode[]): PeerEdge[] {
  const edges: PeerEdge[] = []
  const addedPairs = new Set<string>()

  for (const node of nodes) {
    let bestMatch: NetworkNode | null = null
    let bestSharedGenres: string[] = []
    let bestDistance = Number.POSITIVE_INFINITY

    for (const candidate of nodes) {
      if (candidate.item.title_id === node.item.title_id) continue
      const sharedGenres = node.genres.filter((genre) => candidate.genres.includes(genre))
      if (sharedGenres.length === 0) continue

      const distance = Math.hypot(candidate.x - node.x, candidate.y - node.y)
      if (
        sharedGenres.length > bestSharedGenres.length
        || (sharedGenres.length === bestSharedGenres.length && distance < bestDistance)
      ) {
        bestMatch = candidate
        bestSharedGenres = sharedGenres
        bestDistance = distance
      }
    }

    if (!bestMatch) continue
    const pair = [node.item.title_id, bestMatch.item.title_id].sort().join(':')
    if (addedPairs.has(pair)) continue
    addedPairs.add(pair)
    edges.push({ from: node, to: bestMatch, sharedGenres: bestSharedGenres })
  }

  return edges
}

function titlePath(item: AiRecommendation) {
  return localizePath('/title/' + (item.slug || item.title_id), getCurrentLocale())
}


function ProfileCore({ compact = false }: { compact?: boolean }) {
  return (
    <div className={[
      'z-10 grid place-items-center rounded-full border border-[var(--line)] bg-[var(--surface)] text-center shadow-[0_0_38px_rgba(0,0,0,.16)]',
      compact
        ? 'relative h-24 w-24 shrink-0'
        : 'absolute left-1/2 top-1/2 h-[112px] w-[112px] -translate-x-1/2 -translate-y-1/2',
    ].join(' ')}>
      <span aria-hidden="true" className="taste-water-ripple absolute -inset-6 rounded-full border border-[var(--accent)]" />
      <span aria-hidden="true" className="taste-water-ripple taste-water-ripple-delayed absolute -inset-6 rounded-full border border-[var(--accent)]" />
      <div aria-hidden="true" className="absolute -inset-2 rounded-full border border-[var(--line)]" />
      <div aria-hidden="true" className="absolute -inset-5 rounded-full border border-dashed border-[var(--line)]" />
      <div className="relative px-2">
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="mx-auto mb-1 h-6 w-6 text-[var(--accent)]"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinecap="round"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c-2.7 2.5-4 5.5-4 9s1.3 6.5 4 9m0-18c2.7 2.5 4 5.5 4 9s-1.3 6.5-4 9M4.5 8.5h15m-15 7h15" />
        </svg>
        <p className="text-[9px] font-bold uppercase tracking-[.16em] text-[var(--text)]">{translate('YOUR TASTE')}</p>
        <p className="mt-1 text-[8px] leading-3 text-[var(--muted)]">{translate('Profile core')}</p>
      </div>
    </div>
  )
}

export default function TasteNetwork({ items, catalog }: Props) {
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null)
  const nodes = useMemo(() => {
    const positions = createLayout(items.length)
    const catalogById = new Map(catalog.map((title) => [title.id, title]))
    return items.map((item, index): NetworkNode => ({
      item,
      catalogTitle: catalogById.get(item.title_id),
      genres: parseGenres(item.genre),
      x: positions[index].x,
      y: positions[index].y,
      index,
    }))
  }, [items, catalog])
  const peerEdges = useMemo(() => buildPeerEdges(nodes), [nodes])

  return (
    <div className="relative overflow-hidden rounded-[1.8rem] border border-[var(--line)] bg-[var(--surface)] shadow-[0_28px_90px_rgba(0,0,0,.24)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-80"
        style={{
          backgroundImage: 'radial-gradient(ellipse at 50% 48%, color-mix(in srgb, var(--accent) 16%, transparent), transparent 42%), radial-gradient(ellipse at 10% 12%, color-mix(in srgb, var(--text) 7%, transparent), transparent 34%), radial-gradient(ellipse at 92% 84%, color-mix(in srgb, var(--accent) 9%, transparent), transparent 32%)',
        }}
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[size:34px_34px]" style={{ backgroundImage: "linear-gradient(color-mix(in srgb, var(--accent) 5%, transparent) 1px, transparent 1px), linear-gradient(90deg, color-mix(in srgb, var(--accent) 5%, transparent) 1px, transparent 1px)" }} />

      <div className="relative z-10 flex flex-col items-start gap-4 border-b border-[var(--line)] px-5 py-5 sm:flex-row sm:items-end sm:justify-between sm:px-7 sm:py-6">
        <div>
          <p className="text-[9px] font-semibold uppercase tracking-[.28em] text-[var(--accent)] sm:text-[10px]">{translate('TASTE DNA')}</p>
          <h3 className="mt-2 font-serif text-2xl text-[var(--text)] sm:text-3xl">{translate('Your taste, mapped.')}</h3>
          <p className="mt-2 max-w-xl text-xs leading-6 text-[var(--muted)] sm:text-sm">{translate('A connected map shaped by the titles you save and explore.')}</p>
        </div>
        <div className="flex items-center gap-3 rounded-full border border-[var(--line)] bg-[var(--page)] px-4 py-2 text-[10px] text-[var(--text)]">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--accent)] opacity-50 motion-reduce:animate-none" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--accent)]" />
          </span>
          <span className="font-mono text-sm font-semibold tabular-nums">{String(items.length).padStart(2, '0')}</span>
          <span className="uppercase tracking-[.14em]">{translate('titles connected')}</span>
        </div>
      </div>

      <div className="relative z-10 px-4 py-6 lg:hidden">
        <div className="mx-auto flex max-w-2xl flex-col items-center">
          <ProfileCore compact />
          <div aria-hidden="true" className="h-8 w-px bg-[var(--accent)] opacity-30" />
          <div className="grid w-full grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-3">
            {nodes.map((node) => {
              const active = activeNodeId === node.item.title_id
              const firstGenre = node.genres[0] ?? translate('Story')
              const title = node.catalogTitle
              return (
                <a
                  key={node.item.title_id}
                  href={titlePath(node.item)}
                  aria-label={node.item.title + ' — ' + firstGenre}
                  dir="auto"
                  onMouseEnter={() => setActiveNodeId(node.item.title_id)}
                  onMouseLeave={() => setActiveNodeId(null)}
                  onFocus={() => setActiveNodeId(node.item.title_id)}
                  onBlur={() => setActiveNodeId(null)}
                  className={[
                    'relative flex min-w-0 items-center gap-3 rounded-xl border bg-[var(--surface)] p-2.5 text-start shadow-[0_8px_24px_rgba(0,0,0,.1)] transition duration-200 motion-reduce:transition-none',
                    'border-[var(--line)] hover:-translate-y-0.5 hover:border-[var(--accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
                    active ? 'border-[var(--accent)] shadow-[0_0_20px_color-mix(in_srgb,var(--accent)_16%,transparent)]' : '',
                  ].join(' ')}
                >
                  <div className="relative h-[70px] w-[47px] shrink-0 overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--section)]">
                    {node.item.poster_url ? (
                      <img src={node.item.poster_url} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                    ) : (
                      <div className="grid h-full w-full place-items-center bg-[var(--section)] text-xl text-[var(--accent)]" style={{ backgroundImage: "radial-gradient(circle at 30% 20%, color-mix(in srgb, var(--accent) 32%, transparent), transparent 60%)" }}>✧</div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 pr-5">
                    <p className="line-clamp-2 text-[10px] font-semibold leading-snug text-[var(--text)] sm:text-[11px]">
                      {title ? <LocalizedTitle title={title} /> : <bdi dir="auto">{node.item.title}</bdi>}
                    </p>
                    <p className="mt-1 truncate text-[8px] text-[var(--muted)] sm:text-[9px]">
                      {node.item.release_year ?? ''}{node.item.release_year ? ' · ' : ''}{translate(node.item.kind === 'movie' ? 'Movie' : 'Series')}
                    </p>
                    <p className="mt-1 truncate text-[8px] font-medium text-[var(--accent)] sm:text-[9px]">{firstGenre}</p>
                  </div>
                  <span className="absolute right-2 top-2 grid h-5 min-w-5 place-items-center rounded-full border border-[var(--line)] bg-[var(--page)] px-1 font-mono text-[8px] text-[var(--text)]">{String(node.index + 1).padStart(2, '0')}</span>
                </a>
              )
            })}
          </div>
        </div>
      </div>

      <div className="relative z-10 hidden overflow-x-auto px-2 py-3 sm:px-4 sm:py-5 lg:block">
        <div className="relative mx-auto h-[620px] min-w-[760px] max-w-[1120px]">
          <svg
            aria-hidden="true"
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 1000 620"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="taste-core-link" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="color-mix(in srgb, var(--accent) 76%, var(--text))" />
                <stop offset="52%" stopColor="var(--accent)" />
                <stop offset="100%" stopColor="color-mix(in srgb, var(--accent) 46%, var(--text))" />
              </linearGradient>
              <radialGradient id="taste-core-glow">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity=".22" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
              </radialGradient>
            </defs>

            <ellipse cx="500" cy="310" rx="440" ry="270" fill="none" stroke="var(--accent)" strokeOpacity=".13" strokeDasharray="2 12" />
            <ellipse cx="500" cy="310" rx="285" ry="178" fill="none" stroke="color-mix(in srgb, var(--accent) 44%, var(--line))" strokeOpacity=".13" strokeDasharray="2 10" />
            <circle cx="500" cy="310" r="128" fill="url(#taste-core-glow)" />

            {peerEdges.map((edge) => {
              const dx = edge.to.x - edge.from.x
              const dy = edge.to.y - edge.from.y
              const length = Math.max(1, Math.hypot(dx, dy))
              const bend = edge.from.index % 2 === 0 ? 34 : -34
              const controlX = (edge.from.x + edge.to.x) / 2 - (dy / length) * bend
              const controlY = (edge.from.y + edge.to.y) / 2 + (dx / length) * bend
              const highlighted = !activeNodeId || edge.from.item.title_id === activeNodeId || edge.to.item.title_id === activeNodeId
              return (
                <path
                  key={edge.from.item.title_id + ':' + edge.to.item.title_id}
                  d={`M ${edge.from.x} ${edge.from.y} Q ${controlX} ${controlY} ${edge.to.x} ${edge.to.y}`}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2"
                  strokeDasharray="4 7"
                  strokeLinecap="round"
                  opacity={highlighted ? 0.62 : 0.08}
                >
                  <title>{translate('Shared genres') + ': ' + edge.sharedGenres.join(', ')}</title>
                </path>
              )
            })}

            {nodes.map((node) => {
              const controlX = CORE.x + (node.x - CORE.x) * 0.56
              const controlY = CORE.y + (node.y - CORE.y) * 0.42
              const highlighted = !activeNodeId || node.item.title_id === activeNodeId || peerEdges.some((edge) => (
                (edge.from.item.title_id === activeNodeId && edge.to.item.title_id === node.item.title_id)
                || (edge.to.item.title_id === activeNodeId && edge.from.item.title_id === node.item.title_id)
              ))
              const signal = Math.max(0.1, Math.min(1, node.item.similarity))
              return (
                <path
                  key={node.item.title_id}
                  d={`M ${CORE.x} ${CORE.y} Q ${controlX} ${controlY} ${node.x} ${node.y}`}
                  fill="none"
                  stroke="url(#taste-core-link)"
                  strokeWidth={1 + signal * 1.5}
                  strokeLinecap="round"
                  opacity={highlighted ? 0.28 + signal * 0.42 : 0.06}
                />
              )
            })}

            {nodes.map((node) => (
              <g key={'node-dot-' + node.item.title_id}>
                <circle cx={node.x} cy={node.y} r="5" fill="var(--accent)" opacity=".18" />
                <circle cx={node.x} cy={node.y} r="2.2" fill="var(--text)" />
              </g>
            ))}
          </svg>

          <ProfileCore />

          {nodes.map((node) => {
            const active = activeNodeId === node.item.title_id
            const firstGenre = node.genres[0] ?? translate('Story')
            const title = node.catalogTitle
            return (
              <a
                key={node.item.title_id}
                href={titlePath(node.item)}
                aria-label={node.item.title + ' — ' + firstGenre}
                dir="auto"
                onMouseEnter={() => setActiveNodeId(node.item.title_id)}
                onMouseLeave={() => setActiveNodeId(null)}
                onFocus={() => setActiveNodeId(node.item.title_id)}
                onBlur={() => setActiveNodeId(null)}
                className={[
                  'absolute z-20 flex items-center gap-2 rounded-xl border p-2 text-start backdrop-blur-xl transition duration-200 motion-reduce:transition-none',
                  'border-[var(--line)] bg-[var(--surface)] shadow-[0_12px_28px_rgba(0,0,0,.16)] hover:-translate-y-1 hover:border-[var(--accent)] hover:shadow-[0_0_28px_rgba(0,0,0,.16)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
                  active ? 'border-[var(--accent)] shadow-[0_0_28px_rgba(0,0,0,.18)]' : '',
                ].join(' ')}
                style={{
                  left: `${node.x / 10}%`,
                  top: `${node.y / 6.2}%`,
                  transform: 'translate(-50%, -50%)',
                  width: 'clamp(92px, 12.5%, 136px)',
                }}
              >
                <div className="relative aspect-[2/3] w-[35%] max-w-[48px] shrink-0 overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--section)]">
                  {node.item.poster_url ? (
                    <img src={node.item.poster_url} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                  ) : (
                    <div className="grid h-full w-full place-items-center bg-[var(--section)] text-xl text-[var(--accent)]" style={{ backgroundImage: "radial-gradient(circle at 30% 20%, color-mix(in srgb, var(--accent) 32%, transparent), transparent 60%)" }}>✧</div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[9px] font-semibold leading-snug text-[var(--text)] sm:text-[10px]">
                    {title ? <LocalizedTitle title={title} /> : <bdi dir="auto">{node.item.title}</bdi>}
                  </p>
                  <p className="mt-1 truncate text-[8px] text-[var(--muted)] sm:text-[9px]">
                    {node.item.release_year ?? ''}{node.item.release_year ? ' · ' : ''}{translate(node.item.kind === 'movie' ? 'Movie' : 'Series')}
                  </p>
                  <p className="mt-1 truncate text-[8px] font-medium text-[var(--accent)] sm:text-[9px]">{firstGenre}</p>
                </div>
                <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full border border-[var(--line)] bg-[var(--page)] px-1 font-mono text-[8px] text-[var(--text)]">{String(node.index + 1).padStart(2, '0')}</span>
              </a>
            )
          })}
        </div>
      </div>

      <div className="relative z-10 flex flex-wrap gap-x-6 gap-y-3 border-t border-[var(--line)] px-5 py-4 text-[9px] leading-5 text-[var(--muted)] sm:px-7 sm:text-[10px]">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="h-px w-7 bg-gradient-to-r from-[var(--accent)] to-[var(--accent)]" />
          <span>{translate('Profile similarity')}</span>
        </div>
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="h-0 w-7 border-t-2 border-dashed border-[var(--accent)]" />
          <span>{translate('Titles sharing a genre')}</span>
        </div>
      </div>
    </div>
  )
}
