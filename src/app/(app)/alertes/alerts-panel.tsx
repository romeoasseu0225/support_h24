'use client'

import { useState, useTransition } from 'react'
import type { AlertKind, AlertStatus, BlockerSeverity } from '@prisma/client'
import {
  AlertCircle,
  Check,
  CircleSlash,
  LoaderCircle,
  RadioTower,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react'
import type { ProactiveDraft } from '@/lib/ai/draft-proactive-message'
import { BLOCKER_SEVERITY_LABELS } from '@/lib/constants'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Select,
} from '@/components/ui'
import {
  dismissAlert,
  draftMessage,
  linkMerchant,
  markAlertSent,
  scanNow,
  type AlertState,
} from './actions'

const KIND_LABELS: Record<AlertKind, string> = {
  STUCK_TRANSACTIONS: 'Transactions figées',
  FAILURE_RATE_SPIKE: "Dérive du taux d'échec",
  PROVIDER_OUTAGE: 'Incident opérateur',
  MISSING_CALLBACK_URL: 'URL de callback absente',
  CALLBACK_NOT_DELIVERED: 'Notifications non délivrées',
}

const RESPONSIBILITY_LABELS: Record<string, string> = {
  BPAY: 'Côté BPay',
  CLIENT: 'Côté client',
  PROVIDER: 'Côté opérateur',
  UNKNOWN: 'Indéterminé',
}

export type AlertRow = {
  id: string
  kind: AlertKind
  severity: BlockerSeverity
  title: string
  merchantId: number | null
  merchantName: string | null
  facts: Record<string, string | number>
  draftMessage: string | null
  status: AlertStatus
  client: { id: string; name: string } | null
}

export function AlertsPanel({
  alerts,
  clients,
  detectionReady,
  aiReady,
}: {
  alerts: AlertRow[]
  clients: { id: string; name: string }[]
  detectionReady: boolean
  aiReady: boolean
}) {
  const [state, setState] = useState<AlertState>({})
  const [scanning, startScan] = useTransition()

  const open = alerts.filter(
    (alert) => alert.status === 'NEW' || alert.status === 'ACKNOWLEDGED',
  )
  const handled = alerts.filter((alert) => !open.includes(alert))

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Balayage des transactions du jour"
          description={
            detectionReady
              ? 'Lecture seule sur la base métier. Ré-exécutable sans risque de doublon.'
              : 'Base métier non configurée.'
          }
          action={
            <Button
              variant="secondary"
              disabled={!detectionReady || scanning}
              onClick={() =>
                startScan(async () => {
                  setState(await scanNow())
                })
              }
            >
              {scanning ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <RefreshCw className="size-4" />
              )}
              Analyser maintenant
            </Button>
          }
        />
        <Feedback state={state} />
      </Card>

      {open.length === 0 ? (
        <Card>
          <EmptyState
            icon={<RadioTower className="size-8" />}
            title="Aucune anomalie en attente"
            description="Lancez un balayage pour examiner les transactions de la journée."
          />
        </Card>
      ) : (
        open.map((alert) => (
          <AlertCard
            key={alert.id}
            alert={alert}
            clients={clients}
            aiReady={aiReady}
            onState={setState}
          />
        ))
      )}

      {handled.length > 0 ? (
        <Card>
          <CardHeader
            title="Traitées aujourd'hui"
            description={`${handled.length} alerte(s)`}
          />
          <ul className="divide-y divide-border">
            {handled.map((alert) => (
              <li
                key={alert.id}
                className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm"
              >
                <span className="min-w-0">
                  <span className="font-medium text-ink">
                    {alert.merchantName ?? 'Tous marchands'}
                  </span>
                  <span className="ml-2 text-muted">{alert.title}</span>
                </span>
                <Badge tone={alert.status === 'MESSAGE_SENT' ? 'success' : 'neutral'}>
                  {alert.status === 'MESSAGE_SENT' ? 'Message envoyé' : 'Écartée'}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  )
}

function AlertCard({
  alert,
  clients,
  aiReady,
  onState,
}: {
  alert: AlertRow
  clients: { id: string; name: string }[]
  aiReady: boolean
  onState: (state: AlertState) => void
}) {
  const [draft, setDraft] = useState<ProactiveDraft | null>(null)
  const [cost, setCost] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const tone =
    alert.severity === 'CRITICAL'
      ? 'danger'
      : alert.severity === 'HIGH'
        ? 'warn'
        : 'neutral'

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {alert.merchantName ?? 'Tous marchands'}
            <Badge tone={tone}>{BLOCKER_SEVERITY_LABELS[alert.severity]}</Badge>
            <Badge>{KIND_LABELS[alert.kind]}</Badge>
          </span>
        }
        description={alert.title}
      />

      <dl className="grid grid-cols-2 gap-3 border-b border-border px-5 py-3 text-sm sm:grid-cols-3">
        {Object.entries(alert.facts).map(([key, value]) => (
          <div key={key}>
            <dt className="text-xs text-muted">{humanize(key)}</dt>
            <dd className="mt-0.5 font-medium tabular-nums text-ink">
              {String(value)}
            </dd>
          </div>
        ))}
      </dl>

      {alert.merchantId !== null ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3 text-sm">
          <span className="text-muted">Dossier de suivi :</span>
          <Select
            defaultValue={alert.client?.id ?? ''}
            disabled={pending}
            className="w-auto py-1 text-xs"
            aria-label="Rattacher à un dossier"
            onChange={(event) => {
              const clientId = event.target.value
              start(async () => {
                onState(
                  await linkMerchant(
                    alert.merchantId!,
                    clientId,
                    alert.merchantName ?? undefined,
                  ),
                )
              })
            }}
          >
            <option value="">— Non rattaché —</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </Select>
          {!alert.client ? (
            <span className="text-xs text-muted">
              Sans rattachement, l’envoi ne sera pas enregistré comme contact.
            </span>
          ) : null}
        </div>
      ) : null}

      {draft ? (
        <div className="space-y-3 border-b border-border px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              tone={
                draft.responsibility === 'CLIENT'
                  ? 'warn'
                  : draft.responsibility === 'BPAY'
                    ? 'danger'
                    : 'neutral'
              }
            >
              {RESPONSIBILITY_LABELS[draft.responsibility]}
            </Badge>
            {cost ? (
              <span className="text-xs text-muted">Coût : {cost}</span>
            ) : null}
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              Diagnostic interne
            </p>
            <p className="mt-1 text-sm text-ink">{draft.diagnosis}</p>
          </div>

          {draft.shouldContactClient ? (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Message à envoyer au client
              </p>
              <p className="mt-1 whitespace-pre-wrap rounded-lg bg-subtle px-3 py-2.5 text-sm text-ink">
                {draft.clientMessage}
              </p>
            </div>
          ) : (
            <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
              Contacter le client n’est pas recommandé ici — traitez en interne.
            </p>
          )}

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              À faire côté support
            </p>
            <p className="mt-1 text-sm text-ink">{draft.internalNextStep}</p>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2 px-5 py-3">
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() =>
            start(async () => {
              onState(await dismissAlert(alert.id))
            })
          }
        >
          <CircleSlash className="size-4" />
          Écarter
        </Button>

        {aiReady && !draft ? (
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const result = await draftMessage(alert.id)
                if (result.draft) {
                  setDraft(result.draft)
                  setCost(result.cost ?? null)
                }
                onState(result)
              })
            }
          >
            {pending ? (
              <LoaderCircle className="size-4 animate-spin" />
            ) : (
              <Sparkles className="size-4" />
            )}
            Préparer le message
          </Button>
        ) : null}

        <Button
          disabled={pending}
          onClick={() =>
            start(async () => {
              onState(await markAlertSent(alert.id))
            })
          }
        >
          <Send className="size-4" />
          Marquer comme envoyé
        </Button>
      </div>
    </Card>
  )
}

function humanize(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (char) => char.toUpperCase())
    .trim()
}

function Feedback({ state }: { state: AlertState }) {
  if (state.error) {
    return (
      <p
        role="alert"
        className="flex items-start gap-2 border-t border-border bg-danger-soft px-5 py-3 text-sm text-danger"
      >
        <AlertCircle className="mt-0.5 size-4 shrink-0" />
        {state.error}
      </p>
    )
  }
  if (state.success) {
    return (
      <p
        role="status"
        className="flex items-start gap-2 border-t border-border bg-success-soft px-5 py-3 text-sm text-success"
      >
        <Check className="mt-0.5 size-4 shrink-0" />
        {state.success}
      </p>
    )
  }
  return null
}
