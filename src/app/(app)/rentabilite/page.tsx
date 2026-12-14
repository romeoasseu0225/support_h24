import { Suspense } from 'react'
import { Scale, TriangleAlert } from 'lucide-react'
import { requireRole } from '@/lib/auth'
import { proactiveDetectionAvailable } from '@/lib/bpay/readonly'
import { loadRentabilite } from '@/lib/rentabilite/data'
import {
  buildPeriod,
  parseGrain,
  parseOffset,
  type Grain,
} from '@/lib/rentabilite/periods'
import { Card, EmptyState, PageHeader } from '@/components/ui'
import { Balance } from './balance'

export const metadata = { title: 'Rentabilité — SupportH24' }

export default async function RentabilitePage({
  searchParams,
}: PageProps<'/rentabilite'>) {
  // Réservé aux administrateurs : l'écran expose les marges de BPay et les
  // taux reversés à ses agrégateurs, pas seulement l'activité d'un client.
  // Le masquer dans la barre latérale ne suffirait pas, l'URL reste devinable.
  await requireRole('ADMIN')

  const params = await searchParams
  const grain = parseGrain(params.g)
  const offset = parseOffset(params.o)

  if (!(await proactiveDetectionAvailable())) {
    return (
      <>
        <Header />
        <Card>
          <EmptyState
            icon={<Scale className="size-8" />}
            title="Base métier non configurée"
            description="Un super administrateur doit la renseigner dans Réglages → Base métier BPay : les montants et les taux de commission viennent de la base de paiement, lue en lecture seule."
          />
        </Card>
      </>
    )
  }

  return (
    <>
      <Header />
      {/*
        La première ouverture du jour resynchronise les dernières journées
        depuis la base métier. Sous Suspense, l'écran s'affiche immédiatement
        et la balance arrive quand elle est prête.
      */}
      <div data-tour="rentabilite.balance">
        <Suspense key={`${grain}:${offset}`} fallback={<BalanceSkeleton />}>
          <Sheet grain={grain} offset={offset} />
        </Suspense>
      </div>
    </>
  )
}

function Header() {
  return (
    <PageHeader
      title="Rentabilité"
      description="Ce que chaque marchand rapporte, ce qu’il coûte, et ce qu’il reste."
    />
  )
}

async function Sheet({ grain, offset }: { grain: Grain; offset: number }) {
  const period = buildPeriod(grain, offset)

  let data: Awaited<ReturnType<typeof loadRentabilite>>
  try {
    data = await loadRentabilite(period)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    return (
      <Card>
        <EmptyState
          icon={<TriangleAlert className="size-8" />}
          title="Impossible d’établir la balance"
          description={message}
        />
      </Card>
    )
  }

  // Sans agrégat, l'écran serait vide sans que rien ne l'explique : mieux vaut
  // dire quelle commande le remplit.
  if (data.coverageFrom === null) {
    return (
      <Card>
        <EmptyState
          icon={<Scale className="size-8" />}
          title="Aucun historique repris"
          description="L’agrégat quotidien est vide. Lancez « npm run rentabilite:backfill -- 24 » pour reprendre deux ans d’activité depuis la base métier ; l’opération dure environ trois minutes et ne se fait qu’une fois."
        />
      </Card>
    )
  }

  return (
    <Balance
      merchants={data.merchants}
      loads={data.loads}
      grain={grain}
      offset={offset}
      periodLabel={period.label}
      previousLabel={period.previousLabel}
      running={period.running}
      elapsedDays={period.elapsedDays}
      totalDays={period.totalDays}
      computedAt={data.computedAt.toISOString()}
      refreshed={data.refreshed}
      coverageFrom={
        data.coverageFrom
          ? data.coverageFrom.toLocaleDateString('fr-FR', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
              timeZone: 'UTC',
            })
          : null
      }
      ms={data.ms}
      providerRates={data.providerRates.map((rate) => ({
        identifier: rate.identifier,
        depot: rate.depot,
        retrait: rate.retrait,
      }))}
      unpricedProviders={data.unpricedProviders}
      beyondCoverage={
        data.coverageFrom !== null && period.from < data.coverageFrom
      }
    />
  )
}

/** Reprend la silhouette de la balance pour que l'attente ressemble à ce qui
 *  va s'afficher plutôt qu'à une page en panne. */
function BalanceSkeleton() {
  return (
    <div className="animate-pulse space-y-5">
      <div className="h-14 rounded-xl border border-border bg-surface" />
      <div className="rounded-xl border border-border bg-surface">
        <div className="border-b border-border px-5 py-3">
          <div className="h-3 w-56 rounded bg-subtle" />
        </div>
        <div className="space-y-3 px-5 py-4">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="flex justify-between gap-4">
              <div className="h-3 w-48 rounded bg-subtle" />
              <div className="h-3 w-32 rounded bg-subtle" />
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-xl border border-border bg-surface">
        <div className="border-b border-border px-4 py-3">
          <div className="h-3 w-40 rounded bg-subtle" />
        </div>
        <div className="divide-y divide-border">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="flex items-center gap-4 px-4 py-3">
              <div className="h-3 flex-1 rounded bg-subtle" />
              <div className="h-3 w-24 rounded bg-subtle" />
              <div className="h-3 w-24 rounded bg-subtle" />
              <div className="h-3 w-24 rounded bg-subtle" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
