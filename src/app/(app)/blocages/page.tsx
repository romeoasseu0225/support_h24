import Link from 'next/link'
import { ShieldCheck } from 'lucide-react'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import {
  BLOCKER_SEVERITY_LABELS,
  BLOCKER_SIDE_LABELS,
  BLOCKER_STATUS_LABELS,
} from '@/lib/constants'
import { plural, timeAgo } from '@/lib/utils'
import { Badge, Card, CardHeader, EmptyState, PageHeader } from '@/components/ui'
import { FrictionPanel } from './friction-panel'

export const metadata = { title: 'Blocages — SupportH24' }

export default async function BlocagesPage() {
  await requireUser()

  const [blockers, byCategory] = await Promise.all([
    db.blocker.findMany({
      where: { status: { not: 'RESOLVED' } },
      orderBy: [{ severity: 'desc' }, { openedAt: 'asc' }],
      include: {
        client: { select: { id: true, name: true } },
        assignee: { select: { name: true } },
      },
    }),
    // Un même point de friction chez plusieurs clients est un signal produit,
    // pas un signal support. Le regroupement porte sur la catégorie normalisée :
    // sur le texte libre, « webhooks » et « signature webhook » ne se
    // rejoindraient jamais.
    db.blocker.groupBy({
      by: ['canonicalCategory'],
      where: {
        status: { not: 'RESOLVED' },
        canonicalCategory: { not: null },
      },
      _count: { _all: true },
      orderBy: { _count: { canonicalCategory: 'desc' } },
    }),
  ])

  const recurring = byCategory.filter((row) => row._count._all > 1)
  const pendingNormalization = await db.blocker.count({
    where: { category: { not: null }, canonicalCategory: null },
  })

  return (
    <>
      <PageHeader
        title="Blocages"
        description={`${blockers.length} ${plural(blockers.length, 'blocage')} non résolu${blockers.length > 1 ? 's' : ''} sur l'ensemble du portefeuille`}
      />

      <div data-tour="blocages.frictions">
        <FrictionPanel
          recurring={recurring.map((row) => ({
            category: row.canonicalCategory!,
            count: row._count._all,
          }))}
          pendingNormalization={pendingNormalization}
        />
      </div>

      <Card data-tour="blocages.liste">
        <CardHeader title="Tous les blocages ouverts" />
        {blockers.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="size-8" />}
            title="Aucun blocage ouvert"
            description="Rien ne bloque l'avancement des intégrations en cours."
          />
        ) : (
          <ul className="divide-y divide-border">
            {blockers.map((blocker) => (
              <li key={blocker.id} className="px-5 py-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink">
                      {blocker.title}
                    </p>
                    <p className="mt-0.5 text-sm text-muted">
                      <Link
                        href={`/clients/${blocker.client.id}`}
                        className="text-primary hover:underline"
                      >
                        {blocker.client.name}
                      </Link>
                      {' · '}
                      {BLOCKER_SIDE_LABELS[blocker.side]}
                      {' · '}
                      ouvert {timeAgo(blocker.openedAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge>{BLOCKER_STATUS_LABELS[blocker.status]}</Badge>
                    <Badge
                      tone={
                        blocker.severity === 'CRITICAL' ? 'danger' : 'warn'
                      }
                    >
                      {BLOCKER_SEVERITY_LABELS[blocker.severity]}
                    </Badge>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  )
}
