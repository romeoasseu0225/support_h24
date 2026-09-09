import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, FileText, Lock, MessageSquare, Phone, Mail } from 'lucide-react'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { getSlaByStage, riskScore, silenceState } from '@/lib/cadence'
import {
  CHANNEL_LABELS,
  CLIENT_TYPE_LABELS,
  SATISFACTION_LABELS,
  STAGE_LABELS,
} from '@/lib/constants'
import { formatDate, plural, timeAgo } from '@/lib/utils'
import { Badge, Card, CardHeader, EmptyState } from '@/components/ui'
import { HandButton } from '@/components/hand-button'
import { etatDeLaMain } from '@/lib/claim'
import { BoutonVisite } from '@/components/tour'
import { ContactForm } from './contact-form'
import { ImportPanel } from './import-panel'
import { MilestoneList } from './milestone-list'
import { BlockerPanel } from './blocker-panel'

export default async function ClientPage({ params }: PageProps<'/clients/[id]'>) {
  const { id } = await params
  const user = await requireUser()

  const [client, slaByStage] = await Promise.all([
    db.client.findUnique({
      where: { id },
      include: {
        owner: { select: { id: true, name: true } },
        claimedBy: { select: { id: true, name: true } },
        contacts: {
          orderBy: { occurredAt: 'desc' },
          take: 20,
          include: { user: { select: { name: true } } },
        },
        blockers: {
          orderBy: [{ status: 'asc' }, { severity: 'desc' }],
          include: { assignee: { select: { name: true } } },
        },
        milestones: {
          include: { template: true },
          orderBy: { template: { position: 'asc' } },
        },
        tasks: {
          where: { status: { in: ['OPEN', 'ESCALATED'] } },
          select: { id: true, detail: true, status: true },
        },
      },
    }),
    getSlaByStage(),
  ])

  if (!client || client.archivedAt) notFound()

  const openBlockers = client.blockers.filter((b) => b.status !== 'RESOLVED')
  const silence = silenceState(client, slaByStage)
  const risk = riskScore(
    {
      ...client,
      openBlockers: openBlockers.length,
      criticalBlockers: openBlockers.filter((b) => b.severity === 'CRITICAL')
        .length,
    },
    slaByStage,
  )

  const main = etatDeLaMain(client, user)
  // Grisée et sans interaction : le contenu reste LISIBLE — on doit pouvoir
  // consulter un dossier qu'on n'a pas le droit de modifier, ne serait-ce que
  // pour savoir quoi dire à celui qui l'occupe.
  const zoneGrisee =
    main.peutAgir ? '' : 'pointer-events-none select-none opacity-60'

  const doneMilestones = client.milestones.filter(
    (m) => m.status === 'DONE',
  ).length

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/clients"
          className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" />
          Retour aux clients
        </Link>
        <Link
          data-tour="client.rapport"
          href={`/clients/${client.id}/rapport`}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-primary ring-1 ring-inset ring-border-strong transition-colors hover:bg-primary-soft"
        >
          <FileText className="size-4" />
          Rapport des blocages
        </Link>
        <BoutonVisite />
      </div>

      <header data-tour="client.entete" className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-ink">
              {client.name}
            </h1>
            <Badge tone={client.stage === 'PRODUCTION' ? 'success' : 'primary'}>
              {STAGE_LABELS[client.stage]}
            </Badge>
            <Badge>{CLIENT_TYPE_LABELS[client.type]}</Badge>
          </div>
          <p className="mt-1.5 text-sm text-muted">
            {client.owner ? (
              <>Suivi par {client.owner.name}</>
            ) : (
              <span className="text-danger">Aucun responsable assigné</span>
            )}
            {client.whatsappGroup ? ` · ${client.whatsappGroup}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span data-tour="client.main">
            <HandButton
              clientId={client.id}
              etat={{
                occupantNom: client.claimedBy?.name ?? null,
                parMoi: main.etat === 'mienne',
                peutPrendre: main.peutPrendre,
                peutRendre: main.peutRendre,
              }}
            />
          </span>
          <Badge
            tone={
              silence.health === 'RED'
                ? 'danger'
                : silence.health === 'AMBER'
                  ? 'warn'
                  : 'success'
            }
          >
            {client.lastContactAt
              ? `Contact ${timeAgo(client.lastContactAt)}`
              : 'Jamais contacté'}
          </Badge>
          <Badge
            tone={
              risk.level === 'HIGH'
                ? 'danger'
                : risk.level === 'MEDIUM'
                  ? 'warn'
                  : 'success'
            }
          >
            Risque {risk.score}/100
          </Badge>
        </div>
      </header>

      {client.tasks.length > 0 ? (
        <div className="mb-6 rounded-xl border border-danger/25 bg-danger-soft px-5 py-4">
          <p className="text-sm font-semibold text-danger">
            {client.tasks.length}{' '}
            {plural(client.tasks.length, 'relance')} en attente
          </p>
          <ul className="mt-1.5 space-y-0.5 text-sm text-danger/90">
            {client.tasks.map((task) => (
              <li key={task.id}>
                {task.detail}
                {task.status === 'ESCALATED' ? ' (escaladé)' : ''}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-danger/80">
            Elles se ferment automatiquement dès qu’un contact est enregistré
            ci-dessous.
          </p>
        </div>
      ) : null}

      {/*
        Le bandeau précède la zone grisée : sans lui, on verrait une page éteinte
        sans savoir pourquoi, et on croirait à une panne plutôt qu'à une règle.
      */}
      {main.etat === 'occupee' ? (
        <div className="mb-6 flex items-start gap-2 rounded-xl border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-warn">
          <Lock className="mt-0.5 size-4 shrink-0" />
          <p>
            <strong className="font-medium">
              {client.claimedBy?.name ?? 'Quelqu’un'}
            </strong>{' '}
            intervient sur ce dossier
            {client.claimedAt ? ` depuis ${timeAgo(client.claimedAt)}` : ''}.
            Vous pouvez le consulter, non le modifier — parlez-lui avant d’agir,
            ou demandez à un administrateur de reprendre la main.
          </p>
        </div>
      ) : null}

      <div className={`grid gap-6 lg:grid-cols-3 ${zoneGrisee}`}>
        <div className="space-y-6 lg:col-span-2">
          <div data-tour="client.contact">
            <ContactForm
              clientId={client.id}
              currentStage={client.stage}
              currentSatisfaction={client.satisfaction}
            />
          </div>

          <div data-tour="client.import">
            <ImportPanel clientId={client.id} />
          </div>

          <Card>
            <CardHeader
              title="Historique des échanges"
              description={`${client.contacts.length} ${plural(client.contacts.length, 'échange')} enregistré${client.contacts.length > 1 ? 's' : ''}`}
            />
            {client.contacts.length === 0 ? (
              <EmptyState
                icon={<MessageSquare className="size-8" />}
                title="Aucun échange enregistré"
                description="Le compteur de silence part de la date de création du dossier."
              />
            ) : (
              <ul className="divide-y divide-border">
                {client.contacts.map((contact) => (
                  <li key={contact.id} className="px-5 py-3.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      <Badge>{CHANNEL_LABELS[contact.channel]}</Badge>
                      <span>{formatDate(contact.occurredAt)}</span>
                      {contact.user ? <span>· {contact.user.name}</span> : null}
                      {contact.stageAfter ? (
                        <span className="text-primary">
                          → {STAGE_LABELS[contact.stageAfter]}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-sm text-ink">
                      {contact.summary}
                    </p>
                    {contact.nextAction ? (
                      <p className="mt-1.5 text-sm text-muted">
                        <span className="font-medium text-ink">
                          Prochaine action :
                        </span>{' '}
                        {contact.nextAction}
                        {contact.nextActionAt
                          ? ` (${formatDate(contact.nextActionAt)})`
                          : ''}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card data-tour="client.jalons">
            <CardHeader
              title="Checklist d'intégration"
              description={`${doneMilestones} / ${client.milestones.length} jalons franchis`}
            />
            <MilestoneList milestones={client.milestones} />
          </Card>

          <div data-tour="client.blocages">
            <BlockerPanel clientId={client.id} blockers={client.blockers} />
          </div>

          <Card>
            <CardHeader title="Fiche" />
            <dl className="space-y-3 px-5 py-4 text-sm">
              <Row label="Satisfaction">
                {client.satisfaction
                  ? SATISFACTION_LABELS[client.satisfaction]
                  : '—'}
              </Row>
              <Row label="Prochaine action">
                {client.nextAction ? (
                  <>
                    {client.nextAction}
                    {client.nextActionAt ? (
                      <span className="block text-xs text-muted">
                        {formatDate(client.nextActionAt)}
                      </span>
                    ) : null}
                  </>
                ) : (
                  '—'
                )}
              </Row>
              <Row label="Interlocuteur">{client.contactName ?? '—'}</Row>
              {client.contactEmail ? (
                <Row label="E-mail">
                  <a
                    href={`mailto:${client.contactEmail}`}
                    className="inline-flex items-center gap-1.5 text-primary hover:underline"
                  >
                    <Mail className="size-3.5" />
                    {client.contactEmail}
                  </a>
                </Row>
              ) : null}
              {client.contactPhone ? (
                <Row label="Téléphone">
                  <a
                    href={`tel:${client.contactPhone}`}
                    className="inline-flex items-center gap-1.5 text-primary hover:underline"
                  >
                    <Phone className="size-3.5" />
                    {client.contactPhone}
                  </a>
                </Row>
              ) : null}
              <Row label="Dossier créé">{formatDate(client.createdAt)}</Row>
            </dl>
          </Card>
        </div>
      </div>
    </>
  )
}

function Row({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-muted">
        {label}
      </dt>
      <dd className="mt-0.5 text-ink">{children}</dd>
    </div>
  )
}
