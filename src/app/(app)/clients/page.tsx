import Link from 'next/link'
import { Building2, Plus } from 'lucide-react'
import { listClientsPage } from '@/lib/queries'
import { CLIENT_TYPE_LABELS, STAGE_LABELS } from '@/lib/constants'
import { initials, plural, timeAgo } from '@/lib/utils'
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui'
import { ClientFilters } from './client-filters'
import { SyncButton } from './sync-button'
import { Pagination } from '@/components/pagination'

export const metadata = { title: 'Clients — SupportH24' }

export default async function ClientsPage({
  searchParams,
}: PageProps<'/clients'>) {
  const params = await searchParams
  const query = typeof params.q === 'string' ? params.q.trim() : ''
  const stage = typeof params.stage === 'string' ? params.stage : ''

  const requested = Number(params.page)
  const { clients, total, page, pageCount, pageSize } = await listClientsPage(
    {
      ...(query ? { name: { contains: query, mode: 'insensitive' } } : {}),
      ...(stage ? { stage: stage as never } : {}),
    },
    Number.isFinite(requested) && requested > 0 ? requested : 1,
  )

  // Les filtres survivent au changement de page : sans cela, passer à la page 2
  // repartirait sur le portefeuille entier.
  const hrefFor = (target: number) => {
    const next = new URLSearchParams()
    if (query) next.set('q', query)
    if (stage) next.set('stage', stage)
    if (target > 1) next.set('page', String(target))
    const qs = next.toString()
    return qs ? `/clients?${qs}` : '/clients'
  }

  return (
    <>
      <PageHeader
        title="Clients et partenaires"
        description={`${total} ${plural(total, 'dossier')} suivi${total > 1 ? 's' : ''}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <span data-tour="clients.sync">
              <SyncButton />
            </span>
            <Link
              data-tour="clients.nouveau"
              href="/clients/nouveau"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
            >
              <Plus className="size-4" />
              Nouveau client
            </Link>
          </div>
        }
      />

      <p className="mb-4 text-sm text-muted">
        « Mise à jour des clients » importe les marchands de la base métier.
        Créez un dossier à la main pour un prospect qui n&apos;a pas encore de
        compte marchand — en phase de découverte de la documentation ou de
        tests d&apos;API, par exemple.
      </p>

      <div data-tour="clients.filtres">
        <ClientFilters query={query} stage={stage} />
      </div>

      <Card data-tour="clients.tableau" className="mt-4 overflow-hidden">
        {clients.length === 0 ? (
          <EmptyState
            icon={<Building2 className="size-8" />}
            title="Aucun client ne correspond"
            description={
              query || stage
                ? 'Essayez d’élargir les filtres.'
                : 'Créez votre premier dossier de suivi pour démarrer.'
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem] text-sm">
              <thead>
                <tr className="border-b border-border bg-subtle text-left">
                  <Th>Client</Th>
                  <Th>Étape</Th>
                  <Th>Dernier contact</Th>
                  <Th>Blocages</Th>
                  <Th>Responsable</Th>
                  <Th className="text-right">Risque</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {clients.map((client) => (
                  <tr
                    key={client.id}
                    className="transition-colors hover:bg-subtle"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/clients/${client.id}`}
                        className="block font-medium text-ink hover:text-primary"
                      >
                        {client.name}
                      </Link>
                      <span className="text-xs text-muted">
                        {CLIENT_TYPE_LABELS[client.type]}
                        {client.whatsappGroup ? ` · ${client.whatsappGroup}` : ''}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        tone={
                          client.stage === 'PRODUCTION'
                            ? 'success'
                            : client.stage === 'LOST'
                              ? 'danger'
                              : 'neutral'
                        }
                      >
                        {STAGE_LABELS[client.stage]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          client.silence.health === 'RED'
                            ? 'font-medium text-danger'
                            : client.silence.health === 'AMBER'
                              ? 'text-warn'
                              : 'text-muted'
                        }
                      >
                        {client.lastContactAt
                          ? timeAgo(client.lastContactAt)
                          : 'Jamais contacté'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {client._count.blockers > 0 ? (
                        <Badge tone="warn">{client._count.blockers}</Badge>
                      ) : (
                        <span className="text-faint">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {client.owner ? (
                        <span className="flex items-center gap-2">
                          <span
                            className="flex size-6 items-center justify-center rounded-full text-[10px] font-semibold text-white"
                            style={{ backgroundColor: client.owner.avatarColor }}
                            aria-hidden
                          >
                            {initials(client.owner.name)}
                          </span>
                          <span className="text-muted">{client.owner.name}</span>
                        </span>
                      ) : (
                        <span className="text-danger">Non assigné</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Badge
                        tone={
                          client.risk.level === 'HIGH'
                            ? 'danger'
                            : client.risk.level === 'MEDIUM'
                              ? 'warn'
                              : 'success'
                        }
                      >
                        {client.risk.score}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <Pagination
              page={page}
              pageCount={pageCount}
              total={total}
              pageSize={pageSize}
              buildHref={hrefFor}
              label="dossiers"
            />
          </>
        )}
      </Card>
    </>
  )
}

function Th({
  children,
  className = '',
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <th
      className={`px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted ${className}`}
    >
      {children}
    </th>
  )
}
