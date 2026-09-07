'use client'

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import {
  Check,
  ChevronRight,
  Clock,
  Hash,
  Info,
  Link2,
  ListChecks,
  Printer,
  Search,
  ShieldAlert,
  TriangleAlert,
  X,
} from 'lucide-react'
import {
  AUDIENCE_LABELS,
  guideFor,
  minutesOf,
  sectionText,
  type Audience,
  type Block,
  type NoteTone,
  type Section,
} from '@/lib/guide/content'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------- Typographie

/**
 * Rend le balisage léger du contenu : `**gras**` et `` `code` ``.
 *
 * Un rendu Markdown complet aurait tiré une dépendance entière pour deux
 * marques. Ces deux-là suffisent parce que le contenu est écrit pour elles.
 */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)

  return (
    <>
      {parts.map((part, index) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return (
            <strong key={index} className="font-semibold text-ink">
              {part.slice(2, -2)}
            </strong>
          )
        }
        if (part.startsWith('`') && part.endsWith('`')) {
          return (
            <code
              key={index}
              className="rounded bg-subtle px-1 py-0.5 font-mono text-[0.85em] text-ink ring-1 ring-inset ring-border"
            >
              {part.slice(1, -1)}
            </code>
          )
        }
        return <span key={index}>{part}</span>
      })}
    </>
  )
}

// -------------------------------------------------------------------- Blocs

const NOTE_STYLES: Record<
  NoteTone,
  { wrap: string; icon: ReactNode; title: string }
> = {
  info: {
    wrap: 'border-primary/25 bg-primary-soft',
    icon: <Info className="size-4 text-primary" />,
    title: 'text-primary',
  },
  success: {
    wrap: 'border-success/25 bg-success-soft',
    icon: <Check className="size-4 text-success" />,
    title: 'text-success',
  },
  warn: {
    wrap: 'border-warn/30 bg-warn-soft',
    icon: <TriangleAlert className="size-4 text-warn" />,
    title: 'text-warn',
  },
  danger: {
    wrap: 'border-danger/25 bg-danger-soft',
    icon: <ShieldAlert className="size-4 text-danger" />,
    title: 'text-danger',
  },
}

function Toggle({ summary, blocks }: { summary: string; blocks: Block[] }) {
  const [open, setOpen] = useState(false)

  return (
    <div
      className="guide-toggle overflow-hidden rounded-lg border border-border bg-surface"
      data-open={open}
    >
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-medium text-ink transition-colors hover:bg-subtle"
      >
        <ChevronRight
          className={cn(
            'size-4 shrink-0 text-muted transition-transform duration-200',
            open && 'rotate-90',
          )}
        />
        <Inline text={summary} />
      </button>
      {/* Toujours dans le document, seulement masqué : c'est ce qui permet à
          l'impression de tout déplier sans que React ait à s'en mêler. */}
      <div className="guide-toggle-body space-y-3 border-t border-border px-4 py-3.5">
        <Blocks blocks={blocks} />
      </div>
    </div>
  )
}

/**
 * Progression des cases à cocher, conservée dans le navigateur du lecteur.
 *
 * Elle lui appartient : rien ne remonte au serveur, et personne n'est noté.
 * Le passage par `useSyncExternalStore` n'est pas une coquetterie — lire le
 * stockage dans un effet puis appeler `setState` provoque un second rendu à
 * chaque montage, et fait clignoter les cases au chargement. Ici la valeur est
 * lue à la source, et la mise en cache par contenu brut garantit la référence
 * stable qu'attend React.
 */
const checkCache = new Map<string, { raw: string | null; value: boolean[] }>()
const checkListeners = new Set<() => void>()
const NO_CHECKS: boolean[] = []

function readChecks(id: string, size: number): boolean[] {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(`guide:${id}`)
  } catch {
    // Navigation privée ou stockage refusé : aucune case n'est cochée.
  }

  const cached = checkCache.get(id)
  if (cached && cached.raw === raw) return cached.value

  let value = Array.from({ length: size }, () => false)
  if (raw) {
    try {
      const saved = JSON.parse(raw) as boolean[]
      value = Array.from({ length: size }, (_, index) => saved[index] ?? false)
    } catch {
      // Contenu illisible — on repart d'une liste vierge plutôt que d'échouer.
    }
  }

  checkCache.set(id, { raw, value })
  return value
}

function writeChecks(id: string, value: boolean[]): void {
  const raw = JSON.stringify(value)
  try {
    localStorage.setItem(`guide:${id}`, raw)
  } catch {
    // Sans stockage, la case reste cochée pour la session en cours.
  }
  checkCache.set(id, { raw, value })
  for (const listener of checkListeners) listener()
}

function subscribeChecks(onChange: () => void): () => void {
  checkListeners.add(onChange)
  // L'événement `storage` propage la progression aux autres onglets ouverts.
  window.addEventListener('storage', onChange)
  return () => {
    checkListeners.delete(onChange)
    window.removeEventListener('storage', onChange)
  }
}

function Checklist({
  id,
  title,
  items,
}: {
  id: string
  title: string
  items: string[]
}) {
  const done = useSyncExternalStore(
    subscribeChecks,
    () => readChecks(id, items.length),
    () => NO_CHECKS,
  )

  const toggle = (index: number) => {
    const current = readChecks(id, items.length)
    writeChecks(
      id,
      current.map((value, i) => (i === index ? !value : value)),
    )
  }

  const completed = done.filter(Boolean).length
  const ratio = items.length > 0 ? completed / items.length : 0

  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-medium text-ink">
          <ListChecks className="size-4 text-primary" />
          {title}
        </p>
        <span className="text-xs font-medium text-muted tabular-nums">
          {completed} / {items.length}
        </span>
      </div>

      <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-subtle">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out"
          style={{ width: `${ratio * 100}%` }}
        />
      </div>

      <ul className="mt-3 space-y-1">
        {items.map((item, index) => (
          <li key={item}>
            <button
              type="button"
              onClick={() => toggle(index)}
              aria-pressed={done[index]}
              className="group flex w-full items-start gap-2.5 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-subtle"
            >
              <span
                className={cn(
                  'mt-px flex size-4 shrink-0 items-center justify-center rounded border transition-colors',
                  done[index]
                    ? 'border-primary bg-primary text-white'
                    : 'border-border-strong bg-surface group-hover:border-primary',
                )}
              >
                {done[index] ? <Check className="size-3" strokeWidth={3} /> : null}
              </span>
              <span
                className={cn(
                  'text-sm transition-colors',
                  done[index] ? 'text-faint line-through' : 'text-ink',
                )}
              >
                {item}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((block, index) => {
        switch (block.k) {
          case 'p':
            return (
              <p key={index} className="text-[15px] leading-relaxed text-muted">
                <Inline text={block.text} />
              </p>
            )

          case 'ul':
            return (
              <ul key={index} className="space-y-1.5">
                {block.items.map((item) => (
                  <li
                    key={item}
                    className="flex gap-2.5 text-[15px] leading-relaxed text-muted"
                  >
                    <span
                      className="mt-[0.55em] size-1.5 shrink-0 rounded-full bg-border-strong"
                      aria-hidden
                    />
                    <span>
                      <Inline text={item} />
                    </span>
                  </li>
                ))}
              </ul>
            )

          case 'ol':
            return (
              <ol key={index} className="space-y-1.5">
                {block.items.map((item, position) => (
                  <li
                    key={item}
                    className="flex gap-2.5 text-[15px] leading-relaxed text-muted"
                  >
                    <span className="mt-px w-4 shrink-0 text-right text-sm font-medium text-faint tabular-nums">
                      {position + 1}.
                    </span>
                    <span>
                      <Inline text={item} />
                    </span>
                  </li>
                ))}
              </ol>
            )

          case 'steps':
            return (
              <ol key={index} className="space-y-3">
                {block.items.map((step, position) => (
                  <li key={step.t} className="flex gap-3">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary tabular-nums">
                      {position + 1}
                    </span>
                    <div className="min-w-0 pt-0.5">
                      <p className="text-[15px] font-medium text-ink">
                        <Inline text={step.t} />
                      </p>
                      <p className="mt-0.5 text-[15px] leading-relaxed text-muted">
                        <Inline text={step.d} />
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )

          case 'note': {
            const style = NOTE_STYLES[block.tone]
            return (
              <div
                key={index}
                className={cn('rounded-lg border px-4 py-3', style.wrap)}
              >
                <p
                  className={cn(
                    'flex items-center gap-2 text-sm font-semibold',
                    style.title,
                  )}
                >
                  {style.icon}
                  {block.title}
                </p>
                <p className="mt-1 text-[15px] leading-relaxed text-ink/80">
                  <Inline text={block.text} />
                </p>
              </div>
            )
          }

          case 'table':
            return (
              <figure key={index} className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border-strong">
                      {block.head.map((cell) => (
                        <th
                          key={cell}
                          className="py-2 pr-4 text-xs font-semibold tracking-wide text-muted uppercase"
                        >
                          {cell}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row) => (
                      <tr key={row.join('|')} className="border-b border-border">
                        {row.map((cell, cellIndex) => (
                          <td
                            key={cellIndex}
                            className={cn(
                              'py-2.5 pr-4 align-top leading-relaxed',
                              cellIndex === 0
                                ? 'font-medium text-ink'
                                : 'text-muted',
                            )}
                          >
                            <Inline text={cell} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {block.caption ? (
                  <figcaption className="mt-2 text-xs text-faint">
                    <Inline text={block.caption} />
                  </figcaption>
                ) : null}
              </figure>
            )

          case 'code':
            return (
              <figure key={index}>
                {block.caption ? (
                  <figcaption className="mb-1.5 text-xs font-medium text-muted">
                    {block.caption}
                  </figcaption>
                ) : null}
                <pre className="overflow-x-auto rounded-lg bg-ink px-4 py-3 text-[13px] leading-relaxed text-white/90">
                  <code>{block.lines.join('\n')}</code>
                </pre>
              </figure>
            )

          case 'toggle':
            return (
              <Toggle key={index} summary={block.summary} blocks={block.blocks} />
            )

          case 'check':
            return (
              <Checklist
                key={index}
                id={block.id}
                title={block.title}
                items={block.items}
              />
            )
        }
      })}
    </>
  )
}

// ------------------------------------------------------------------ Section

const AUDIENCE_TONES: Record<Audience, string> = {
  tous: 'bg-subtle text-muted ring-border',
  support: 'bg-primary-soft text-primary ring-primary/20',
  admin: 'bg-warn-soft text-warn ring-warn/25',
  super: 'bg-danger-soft text-danger ring-danger/25',
}

function SectionView({ section }: { section: Section }) {
  const [copied, setCopied] = useState(false)

  const copyLink = () => {
    const url = `${window.location.origin}${window.location.pathname}#${section.id}`
    navigator.clipboard?.writeText(url).then(
      () => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1600)
      },
      () => {
        // Presse-papiers refusé : l'ancre reste accessible dans la barre d'adresse.
      },
    )
  }

  return (
    <section
      id={section.id}
      // Compense la barre collante pour que le titre ne finisse pas dessous.
      className="guide-section scroll-mt-24 border-b border-border pb-10 last:border-b-0"
    >
      <div className="group flex flex-wrap items-center gap-2">
        <span
          className={cn(
            'rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase ring-1 ring-inset',
            AUDIENCE_TONES[section.audience],
          )}
        >
          {AUDIENCE_LABELS[section.audience]}
        </span>
        <span className="flex items-center gap-1 text-xs text-faint">
          <Clock className="size-3" />
          {section.minutes} min
        </span>
        <button
          type="button"
          onClick={copyLink}
          title="Copier le lien de cette section"
          className="ml-auto flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-faint opacity-0 transition-opacity group-hover:opacity-100 hover:bg-subtle hover:text-ink focus-visible:opacity-100 print:hidden"
        >
          <Link2 className="size-3" />
          {copied ? 'Lien copié' : 'Lien'}
        </button>
      </div>

      <h2 className="mt-2 text-[22px] font-semibold tracking-tight text-ink">
        {section.title}
      </h2>
      <p className="mt-1.5 text-[15px] leading-relaxed text-muted italic">
        {section.lead}
      </p>

      <div className="mt-5 space-y-4">
        <Blocks blocks={section.blocks} />
      </div>
    </section>
  )
}

// -------------------------------------------------------------------- Guide

export function GuideView({
  canSeeRestricted,
}: {
  /** Vrai pour un super administrateur — seul à voir les sections réservées. */
  canSeeRestricted: boolean
}) {
  const [query, setQuery] = useState('')
  const [progress, setProgress] = useState(0)
  const contentRef = useRef<HTMLDivElement>(null)

  // Le filtrage se fait ici, en amont de tout le reste : le sommaire, la
  // recherche et le suivi de lecture travaillent sur ce que le lecteur voit,
  // pas sur ce qui existe.
  const guide = useMemo(() => guideFor(canSeeRestricted), [canSeeRestricted])

  const [active, setActive] = useState<string>(guide[0]!.sections[0]!.id)

  const needle = query.trim().toLowerCase()

  // Index calculé une fois : refaire le texte de chaque section à chaque frappe
  // relancerait un parcours complet de l'arbre de contenu.
  const index = useMemo(
    () =>
      new Map(
        guide
          .flatMap((part) => part.sections)
          .map((section) => [section.id, sectionText(section)]),
      ),
    [guide],
  )

  const matches = useCallback(
    (section: Section) =>
      needle.length === 0 || (index.get(section.id) ?? '').includes(needle),
    [index, needle],
  )

  const parts = useMemo(
    () =>
      guide
        .map((part) => ({
          ...part,
          sections: part.sections.filter(matches),
        }))
        .filter((part) => part.sections.length > 0),
    [guide, matches],
  )

  const found = parts.reduce((sum, part) => sum + part.sections.length, 0)

  // Section courante : la dernière dont le haut est passé sous la barre. Un
  // IntersectionObserver simple désignerait la section qui *entre* par le bas
  // en remontant, ce qui fait sauter le sommaire à contretemps.
  useEffect(() => {
    const onScroll = () => {
      const nodes = Array.from(
        document.querySelectorAll<HTMLElement>('.guide-section'),
      )
      let current = nodes[0]?.id ?? ''
      for (const node of nodes) {
        if (node.getBoundingClientRect().top <= 120) current = node.id
      }
      if (current) setActive(current)

      const element = contentRef.current
      if (element) {
        const total = element.offsetHeight - window.innerHeight
        const seen = window.scrollY - element.offsetTop
        setProgress(total > 0 ? Math.min(1, Math.max(0, seen / total)) : 0)
      }
    }

    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [parts])

  return (
    <div className="guide">
      {/* Avancement de lecture : discret, mais c'est ce qui dit qu'un guide
          long a une fin. */}
      <div
        className="fixed inset-x-0 top-0 z-30 h-0.5 origin-left bg-primary transition-transform duration-150 print:hidden"
        style={{ transform: `scaleX(${progress})` }}
        aria-hidden
      />

      <div className="flex flex-col gap-8 xl:flex-row xl:items-start">
        {/* ------------------------------------------------------ Sommaire */}
        <aside className="xl:sticky xl:top-6 xl:w-60 xl:shrink-0 print:hidden">
          <label className="relative block">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-faint" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Rechercher…"
              aria-label="Rechercher dans le guide"
              className="w-full rounded-lg border border-border-strong bg-surface py-2 pr-8 pl-8 text-sm text-ink placeholder:text-faint focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Effacer la recherche"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-faint hover:bg-subtle hover:text-ink"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </label>

          {needle ? (
            <p className="mt-2 text-xs text-muted">
              {found === 0
                ? 'Aucune section ne correspond.'
                : `${found} section${found > 1 ? 's' : ''} trouvée${found > 1 ? 's' : ''}.`}
            </p>
          ) : null}

          <nav className="mt-4 max-h-[calc(100vh-11rem)] space-y-5 overflow-y-auto pr-1">
            {parts.map((part) => (
              <div key={part.id}>
                <p className="mb-1.5 text-[10px] font-semibold tracking-[0.12em] text-faint uppercase">
                  {part.title}
                </p>
                <ul className="space-y-0.5">
                  {part.sections.map((section) => (
                    <li key={section.id}>
                      <a
                        href={`#${section.id}`}
                        className={cn(
                          'flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm transition-colors',
                          active === section.id
                            ? 'bg-primary-soft font-medium text-primary'
                            : 'text-muted hover:bg-subtle hover:text-ink',
                        )}
                      >
                        <Hash
                          className={cn(
                            'size-3 shrink-0',
                            active === section.id ? 'opacity-100' : 'opacity-0',
                          )}
                        />
                        <span className="min-w-0 flex-1">{section.title}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => window.print()}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-surface px-3.5 py-2 text-sm font-medium text-ink ring-1 ring-border-strong ring-inset transition-colors hover:bg-subtle"
          >
            <Printer className="size-4" />
            Imprimer ou enregistrer en PDF
          </button>
        </aside>

        {/* ------------------------------------------------------- Contenu */}
        <div ref={contentRef} className="min-w-0 flex-1">
          {parts.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface px-6 py-16 text-center">
              <p className="text-sm font-medium text-ink">
                Rien ne correspond à « {query} »
              </p>
              <p className="mt-1 text-sm text-muted">
                Essayez « relance », « blocage », « callback » ou « marge ».
              </p>
            </div>
          ) : (
            <div className="space-y-10">
              {parts.map((part) => (
                <div key={part.id} className="space-y-10">
                  <div className="guide-part border-l-2 border-primary pl-4">
                    <h2 className="text-sm font-semibold tracking-[0.08em] text-primary uppercase">
                      {part.title}
                    </h2>
                    <p className="mt-1 text-[15px] leading-relaxed text-muted">
                      {part.goal}
                    </p>
                  </div>
                  {part.sections.map((section) => (
                    <SectionView key={section.id} section={section} />
                  ))}
                </div>
              ))}
            </div>
          )}

          <p className="mt-10 text-xs text-faint print:hidden">
            Guide complet : {minutesOf(guide)} minutes de lecture.
          </p>
        </div>
      </div>
    </div>
  )
}
