import { BoutonVisite } from '@/components/tour'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import {
  BLOCKER_SEVERITY_LABELS,
  BLOCKER_SIDE_LABELS,
  CLIENT_TYPE_LABELS,
  STAGE_LABELS,
} from '@/lib/constants'
import { formatDate, plural } from '@/lib/utils'
import { PrintButton } from './print-button'
import { ReportFilters } from './report-filters'
import { CriticalPoints, collectCriticalPoints } from './critical-points'
import {
  PERIODS,
  SOURCES,
  isPeriodKey,
  isSourceKey,
  type PeriodKey,
  type SourceKey,
} from './periods'

export const metadata = { title: 'Rapport des points critiques — SupportH24' }

function periodStart(period: PeriodKey): Date | null {
  const days = PERIODS[period].days
  if (days === null) return null
  const from = new Date()
  from.setDate(from.getDate() - days)
  from.setHours(0, 0, 0, 0)
  return from
}

/** Durée de résolution en jours, arrondie au dixième pour les cas < 1 jour. */
function resolutionDays(openedAt: Date, resolvedAt: Date): number {
  const ms = resolvedAt.getTime() - openedAt.getTime()
  return Math.max(0, Math.round((ms / 86_400_000) * 10) / 10)
}

export default async function RapportPage({
  params,
  searchParams,
}: PageProps<'/clients/[id]/rapport'>) {
  const { id } = await params
  const query = await searchParams
  await requireUser()

  const period: PeriodKey = isPeriodKey(query.periode) ? query.periode : 'ALL'
  const source: SourceKey = isSourceKey(query.source) ? query.source : 'ALL'
  const from = periodStart(period)

  const client = await db.client.findUnique({
    where: { id },
    include: {
      owner: { select: { name: true } },
      group: { select: { name: true } },
      blockers: {
        where: {
          status: 'RESOLVED',
          ...(from ? { resolvedAt: { gte: from } } : {}),
          ...(source === 'AI' ? { origin: 'AI' as const } : {}),
          ...(source === 'MANUAL' ? { origin: { not: 'AI' as const } } : {}),
        },
        orderBy: { resolvedAt: 'desc' },
        include: {
          assignee: { select: { name: true } },
          analysis: {
            select: {
              completedAt: true,
              import: { select: { fileName: true, messageCount: true } },
            },
          },
        },
      },
      imports: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          fileName: true,
          messageCount: true,
          firstMessageAt: true,
          lastMessageAt: true,
          createdAt: true,
          analyses: {
            where: { status: 'DONE', kind: 'IMPORT_ANALYSIS' },
            select: { id: true },
          },
        },
      },
      analyses: {
        where: { status: 'DONE', kind: 'IMPORT_ANALYSIS' },
        orderBy: { completedAt: 'desc' },
        select: {
          id: true,
          completedAt: true,
          result: true,
          import: { select: { fileName: true, messageCount: true } },
        },
      },
      _count: { select: { blockers: { where: { status: { not: 'RESOLVED' } } } } },
    },
  })

  if (!client || client.archivedAt) notFound()

  // Un blocage résolu sans date de résolution ne peut pas entrer dans les
  // moyennes : on l'affiche, mais on ne l'invente pas.
  const timed = client.blockers.filter(
    (blocker): blocker is typeof blocker & { resolvedAt: Date } =>
      blocker.resolvedAt !== null,
  )
  const durations = timed.map((b) => resolutionDays(b.openedAt, b.resolvedAt))
  const average =
    durations.length > 0
      ? durations.reduce((sum, d) => sum + d, 0) / durations.length
      : null
  const longest = durations.length > 0 ? Math.max(...durations) : null

  const bySide = client.blockers.reduce<Record<string, number>>((acc, b) => {
    acc[b.side] = (acc[b.side] ?? 0) + 1
    return acc
  }, {})

  const byCategory = client.blockers.reduce<Record<string, number>>((acc, b) => {
    const key = b.canonicalCategory ?? b.category ?? 'Non catégorisé'
    acc[key] = (acc[key] ?? 0) + 1
    return acc
  }, {})

  const total = client.blockers.length
  const criticalPoints = collectCriticalPoints(client.analyses)

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={`/clients/${client.id}`}
          className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" />
          Retour à la fiche
        </Link>
        <div className="flex items-center gap-3">
          <div data-tour="rapport.filtres">
            <ReportFilters
              clientId={client.id}
              period={period}
              source={source}
            />
          </div>
          <span data-tour="rapport.impression">
            <PrintButton />
          </span>
          <BoutonVisite />
        </div>
      </div>

      <article className="rounded-xl border border-border bg-surface p-8 print:rounded-none print:border-0 print:p-0">
        <header className="border-b border-border pb-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Rapport des points critiques
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">
            {client.name}
          </h1>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-4">
            <Meta label="Type">{CLIENT_TYPE_LABELS[client.type]}</Meta>
            <Meta label="Étape">{STAGE_LABELS[client.stage]}</Meta>
            <Meta label="Responsable">{client.owner?.name ?? '—'}</Meta>
            <Meta label="Équipe">{client.group?.name ?? '—'}</Meta>
            <Meta label="Période">{PERIODS[period].label}</Meta>
            <Meta label="Origine">{SOURCES[source].label}</Meta>
            <Meta label="Édité le">{formatDate(new Date())}</Meta>
          </dl>
        </header>

        <section className="grid grid-cols-2 gap-4 border-b border-border py-5 sm:grid-cols-4">
          <Stat label="Blocages résolus" value={total} />
          <Stat
            label="Délai moyen"
            value={average === null ? '—' : `${average.toFixed(1)} j`}
          />
          <Stat
            label="Le plus long"
            value={longest === null ? '—' : `${longest.toFixed(1)} j`}
          />
          <Stat
            label="Encore ouverts"
            value={client._count.blockers}
            tone={client._count.blockers > 0 ? 'warn' : 'success'}
          />
        </section>

        {total > 0 ? (
          <section className="grid gap-6 border-b border-border py-5 sm:grid-cols-2">
            <Breakdown
              title="Par responsabilité"
              rows={Object.entries(bySide).map(([key, count]) => ({
                label: BLOCKER_SIDE_LABELS[key as keyof typeof BLOCKER_SIDE_LABELS],
                count,
              }))}
              total={total}
            />
            <Breakdown
              title="Par catégorie"
              rows={Object.entries(byCategory)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 6)
                .map(([label, count]) => ({ label, count }))}
              total={total}
            />
          </section>
        ) : null}

        {source !== 'MANUAL' ? <CriticalPoints points={criticalPoints} /> : null}

        <section className="pt-5">
          <h2 className="mb-3 text-sm font-semibold text-ink">
            Détail des blocages résolus
          </h2>

          {total === 0 ? (
            <p className="rounded-lg bg-subtle px-4 py-6 text-center text-sm text-muted">
              Aucun blocage résolu sur cette période.
            </p>
          ) : (
            <ol className="space-y-3">
              {client.blockers.map((blocker, index) => (
                <li
                  key={blocker.id}
                  className="break-inside-avoid rounded-lg border border-border p-4"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-medium text-ink">
                      {index + 1}. {blocker.title}
                    </p>
                    <p className="text-xs text-muted">
                      {BLOCKER_SEVERITY_LABELS[blocker.severity]} ·{' '}
                      {BLOCKER_SIDE_LABELS[blocker.side]}
                      {blocker.canonicalCategory || blocker.category
                        ? ` · ${blocker.canonicalCategory ?? blocker.category}`
                        : ''}
                    </p>
                  </div>

                  {blocker.description ? (
                    <p className="mt-1.5 text-sm text-muted">
                      {blocker.description}
                    </p>
                  ) : null}

                  <p className="mt-2 text-xs text-muted">
                    Ouvert le {formatDate(blocker.openedAt)}
                    {blocker.resolvedAt ? (
                      <>
                        {' '}· résolu le {formatDate(blocker.resolvedAt)} ·{' '}
                        <span className="font-medium text-ink">
                          {resolutionDays(blocker.openedAt, blocker.resolvedAt).toFixed(1)}{' '}
                          {plural(
                            resolutionDays(blocker.openedAt, blocker.resolvedAt),
                            'jour',
                          )}
                        </span>
                      </>
                    ) : (
                      <> · date de résolution non renseignée</>
                    )}
                    {blocker.assignee ? ` · traité par ${blocker.assignee.name}` : ''}
                  </p>

                  {blocker.origin === 'AI' ? (
                    <p className="mt-1.5 rounded bg-primary-soft px-2 py-1 text-xs text-primary">
                      Repéré par l’analyse de la conversation WhatsApp
                      {blocker.analysis?.import
                        ? ` « ${blocker.analysis.import.fileName} » (${blocker.analysis.import.messageCount} messages)`
                        : ''}
                      {blocker.analysis?.completedAt
                        ? `, analysée le ${formatDate(blocker.analysis.completedAt)}`
                        : ''}
                      .
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </section>

        {client.imports.length > 0 ? (
          <section className="mt-6 break-inside-avoid border-t border-border pt-5">
            <h2 className="mb-1 text-sm font-semibold text-ink">
              Conversations WhatsApp analysées
            </h2>
            <p className="mb-3 text-xs text-muted">
              Sur quoi repose la partie « issue des conversations » de ce rapport.
            </p>
            <ul className="space-y-1.5 text-sm">
              {client.imports.map((file) => (
                <li
                  key={file.id}
                  className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-1.5 last:border-b-0"
                >
                  <span className="text-ink">{file.fileName}</span>
                  <span className="text-xs text-muted">
                    {file.messageCount} messages
                    {file.firstMessageAt && file.lastMessageAt
                      ? ` · du ${formatDate(file.firstMessageAt)} au ${formatDate(file.lastMessageAt)}`
                      : ''}
                    {' · '}
                    {file.analyses.length > 0
                      ? `analysée le ${formatDate(file.createdAt)}`
                      : 'importée, non analysée'}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : source === 'AI' ? (
          <section className="mt-6 border-t border-border pt-5">
            <p className="rounded-lg bg-subtle px-4 py-4 text-sm text-muted">
              Aucune conversation WhatsApp n’a encore été importée pour ce
              client : ce rapport ne peut donc rien contenir. Importez un export
              depuis la fiche client, puis lancez l’analyse.
            </p>
          </section>
        ) : null}

        <footer className="mt-6 border-t border-border pt-4 text-xs text-muted">
          SupportH24 — rapport généré le {formatDate(new Date())}.
          {timed.length < total
            ? ` ${total - timed.length} ${plural(total - timed.length, 'blocage')} sans date de résolution ${total - timed.length > 1 ? 'sont exclus' : 'est exclu'} des moyennes.`
            : ''}
        </footer>
      </article>
    </div>
  )
}

function Meta({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-medium text-ink">{children}</dd>
    </div>
  )
}

function Stat({
  label,
  value,
  tone = 'neutral',
}: {
  label: string
  value: string | number
  tone?: 'neutral' | 'warn' | 'success'
}) {
  const color = {
    neutral: 'text-ink',
    warn: 'text-warn',
    success: 'text-success',
  }[tone]

  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-0.5 text-2xl font-semibold tabular-nums ${color}`}>
        {value}
      </p>
    </div>
  )
}

function Breakdown({
  title,
  rows,
  total,
}: {
  title: string
  rows: { label: string; count: number }[]
  total: number
}) {
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
        {title}
      </h3>
      <ul className="space-y-1.5">
        {rows.map((row) => (
          <li key={row.label}>
            <div className="mb-0.5 flex items-baseline justify-between gap-2 text-sm">
              <span className="text-ink">{row.label}</span>
              <span className="tabular-nums text-muted">
                {row.count} ({Math.round((row.count / total) * 100)} %)
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-subtle">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${Math.round((row.count / total) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
