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
    <div className="relative overflow-hidden rounded-[1.8rem] border border-[#78d8ce]/20 bg-[#071522] shadow-[0_28px_90px_rgba(0,0,0,.24)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-80"
        style={{
          backgroundImage: 'radial-gradient(ellipse at 50% 48%, rgba(86, 211, 199, .13), transparent 42%), radial-gradient(ellipse at 10% 12%, rgba(133, 111, 255, .13), transparent 34%), radial-gradient(ellipse at 92% 84%, rgba(244, 151, 129, .10), transparent 32%)',
        }}
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(120,216,206,.035)_1px,transparent_1px),linear-gradient(90deg,rgba(120,216,206,.035)_1px,transparent_1px)] bg-[size:34px_34px]" />

      <div className="relative z-10 flex flex-wrap items-end justify-between gap-4 border-b border-white/10 px-5 py-5 sm:px-7 sm:py-6">
        <div>
          <p className="text-[9px] font-semibold uppercase tracking-[.28em] text-[#83e6d9] sm:text-[10px]">{translate('TASTE DNA')}</p>
          <h3 className="mt-2 font-serif text-2xl text-white sm:text-3xl">{translate('Your taste, mapped.')}</h3>
          <p className="mt-2 max-w-xl text-xs leading-6 text-slate-300/70 sm:text-sm">{translate('A connected map shaped by the titles you save and explore.')}</p>
        </div>
        <div className="flex items-center gap-3 rounded-full border border-[#78d8ce]/20 bg-[#78d8ce]/[.07] px-4 py-2 text-[10px] text-[#d3f7f1]">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#78d8ce] opacity-50 motion-reduce:animate-none" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#78d8ce]" />
          </span>
          <span className="font-mono text-sm font-semibold tabular-nums">{String(items.length).padStart(2, '0')}</span>
          <span className="uppercase tracking-[.14em]">{translate('titles connected')}</span>
        </div>
      </div>

      <div className="relative z-10 overflow-x-auto px-2 py-3 sm:px-4 sm:py-5">
        <div className="relative mx-auto h-[620px] min-w-[760px] max-w-[1120px]">
          <svg
            aria-hidden="true"
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 1000 620"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="taste-core-link" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#8a84ff" />
                <stop offset="52%" stopColor="#78d8ce" />
                <stop offset="100%" stopColor="#f1a58d" />
              </linearGradient>
              <radialGradient id="taste-core-glow">
                <stop offset="0%" stopColor="#78d8ce" stopOpacity=".22" />
                <stop offset="100%" stopColor="#78d8ce" stopOpacity="0" />
              </radialGradient>
            </defs>

            <ellipse cx="500" cy="310" rx="440" ry="270" fill="none" stroke="#78d8ce" strokeOpacity=".13" strokeDasharray="2 12" />
            <ellipse cx="500" cy="310" rx="285" ry="178" fill="none" stroke="#a99bff" strokeOpacity=".13" strokeDasharray="2 10" />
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
                  stroke="#8bded5"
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
                <circle cx={node.x} cy={node.y} r="5" fill="#78d8ce" opacity=".18" />
                <circle cx={node.x} cy={node.y} r="2.2" fill="#b9fff4" />
              </g>
            ))}
          </svg>

          <div className="absolute left-1/2 top-1/2 z-10 grid h-[112px] w-[112px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-[#8ce9dc]/50 bg-[#0b2936]/95 text-center shadow-[0_0_38px_rgba(120,216,206,.22)]">
            <div aria-hidden="true" className="absolute -inset-2 rounded-full border border-[#78d8ce]/25 animate-pulse motion-reduce:animate-none" />
            <div aria-hidden="true" className="absolute -inset-5 rounded-full border border-dashed border-[#9d91ff]/25" />
            <div className="relative px-2">
              <svg aria-hidden="true" viewBox="0 0 32 32" className="mx-auto mb-1 h-6 w-6 text-[#a6f1e7]" fill="none" stroke="currentColor" strokeWidth="1.25">
                <path d="M8 3c16 5 0 21 16 26M24 3C8 8 24 24 8 29M10 7h12M9 13h14M9 19h14M10 25h12" strokeLinecap="round" />
              </svg>
              <p className="text-[9px] font-bold uppercase tracking-[.16em] text-white">{translate('YOUR TASTE')}</p>
              <p className="mt-1 text-[8px] leading-3 text-[#9bb9c5]">{translate('Profile core')}</p>
            </div>
          </div>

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
                  'border-[#78d8ce]/20 bg-[#102637]/95 shadow-[0_12px_28px_rgba(0,0,0,.3)] hover:-translate-y-1 hover:border-[#93f2e7]/65 hover:shadow-[0_0_28px_rgba(120,216,206,.2)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#93f2e7]',
                  active ? 'border-[#93f2e7]/80 shadow-[0_0_28px_rgba(120,216,206,.24)]' : '',
                ].join(' ')}
                style={{
                  left: `${node.x / 10}%`,
                  top: `${node.y / 6.2}%`,
                  transform: 'translate(-50%, -50%)',
                  width: 'clamp(92px, 12.5%, 136px)',
                }}
              >
                <div className="relative aspect-[2/3] w-[35%] max-w-[48px] shrink-0 overflow-hidden rounded-lg border border-white/15 bg-[#173b4b]">
                  {node.item.poster_url ? (
                    <img src={node.item.poster_url} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                  ) : (
                    <div className="grid h-full w-full place-items-center bg-[radial-gradient(circle_at_30%_20%,rgba(120,216,206,.38),transparent_60%),linear-gradient(145deg,#1b4960,#171d3a)] text-xl text-[#c5fff5]">✧</div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[9px] font-semibold leading-snug text-white sm:text-[10px]">
                    {title ? <LocalizedTitle title={title} /> : <bdi dir="auto">{node.item.title}</bdi>}
                  </p>
                  <p className="mt-1 truncate text-[8px] text-[#91aebb] sm:text-[9px]">
                    {node.item.release_year ?? ''}{node.item.release_year ? ' · ' : ''}{translate(node.item.kind === 'movie' ? 'Movie' : 'Series')}
                  </p>
                  <p className="mt-1 truncate text-[8px] font-medium text-[#83e6d9] sm:text-[9px]">{firstGenre}</p>
                </div>
                <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full border border-[#78d8ce]/40 bg-[#0a1c2a] px-1 font-mono text-[8px] text-[#b8f5ed]">{String(node.index + 1).padStart(2, '0')}</span>
              </a>
            )
          })}
        </div>
      </div>

      <div className="relative z-10 flex flex-wrap gap-x-6 gap-y-3 border-t border-white/10 px-5 py-4 text-[9px] leading-5 text-slate-300/65 sm:px-7 sm:text-[10px]">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="h-px w-7 bg-gradient-to-r from-[#9d91ff] to-[#78d8ce]" />
          <span>{translate('Profile similarity')}</span>
        </div>
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="h-0 w-7 border-t-2 border-dashed border-[#8bded5]" />
          <span>{translate('Titles sharing a genre')}</span>
        </div>
      </div>
    </div>
  )
}
