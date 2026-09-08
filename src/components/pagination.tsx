import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'

/**
 * Construit la liste des numéros à afficher, en élidant le milieu quand il y a
 * beaucoup de pages : 1 … 4 5 6 … 20. Sans cela, cent pages produiraient cent
 * boutons.
 */
function pageNumbers(current: number, count: number): (number | '…')[] {
  if (count <= 7) {
    return Array.from({ length: count }, (_, index) => index + 1)
  }

  const pages = new Set<number>([1, count, current])
  if (current - 1 > 1) pages.add(current - 1)
  if (current + 1 < count) pages.add(current + 1)

  const sorted = [...pages].sort((a, b) => a - b)
  const result: (number | '…')[] = []

  for (const [index, page] of sorted.entries()) {
    const previous = sorted[index - 1]
    if (previous !== undefined && page - previous > 1) result.push('…')
    result.push(page)
  }
  return result
}

export function Pagination({
  page,
  pageCount,
  total,
  pageSize,
  buildHref,
  label = 'éléments',
}: {
  page: number
  pageCount: number
  total: number
  pageSize: number
  buildHref: (page: number) => string
  label?: string
}) {
  if (total === 0) return null

  const first = (page - 1) * pageSize + 1
  const last = Math.min(page * pageSize, total)

  return (
    <nav
      data-tour="clients.pagination"
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3"
    >
      <p className="text-sm text-muted">
        <span className="font-medium text-ink">
          {first}–{last}
        </span>{' '}
        sur {total} {label}
      </p>

      {pageCount > 1 ? (
        <div className="flex items-center gap-1">
          <Step
            href={buildHref(page - 1)}
            disabled={page <= 1}
            label="Page précédente"
          >
            <ChevronLeft className="size-4" />
          </Step>

          {pageNumbers(page, pageCount).map((entry, index) =>
            entry === '…' ? (
              <span
                key={`gap-${index}`}
                className="px-1.5 text-sm text-faint"
                aria-hidden
              >
                …
              </span>
            ) : (
              <Link
                key={entry}
                href={buildHref(entry)}
                aria-current={entry === page ? 'page' : undefined}
                className={`min-w-8 rounded-lg px-2.5 py-1.5 text-center text-sm font-medium transition-colors ${
                  entry === page
                    ? 'bg-primary text-white'
                    : 'text-muted hover:bg-subtle hover:text-ink'
                }`}
              >
                {entry}
              </Link>
            ),
          )}

          <Step
            href={buildHref(page + 1)}
            disabled={page >= pageCount}
            label="Page suivante"
          >
            <ChevronRight className="size-4" />
          </Step>
        </div>
      ) : null}
    </nav>
  )
}

function Step({
  href,
  disabled,
  label,
  children,
}: {
  href: string
  disabled: boolean
  label: string
  children: React.ReactNode
}) {
  if (disabled) {
    return (
      <span
        aria-hidden
        className="rounded-lg p-1.5 text-faint opacity-40"
      >
        {children}
      </span>
    )
  }

  return (
    <Link
      href={href}
      aria-label={label}
      className="rounded-lg p-1.5 text-muted transition-colors hover:bg-subtle hover:text-ink"
    >
      {children}
    </Link>
  )
}
