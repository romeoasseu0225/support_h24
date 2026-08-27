'use client'

import { useActionState, useState, useTransition } from 'react'
import { AlertCircle, Check, Hash, LoaderCircle, Send } from 'lucide-react'
import type {
  MentionMode,
  MinSeverity,
  SlackAlertPrefs,
} from '@/lib/channels/slack'
import { formatDateTime } from '@/lib/utils'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  Select,
} from '@/components/ui'
import {
  disconnectSlack,
  saveSlackSettings,
  testSlackConnection,
  type SettingsState,
} from './actions'

const ALERT_LABELS: Record<
  keyof SlackAlertPrefs,
  { label: string; hint: string }
> = {
  newFollowUps: {
    label: 'Nouvelles relances',
    hint: "Une alerte groupée dès qu'un ou plusieurs clients dépassent leur délai de silence.",
  },
  escalations: {
    label: 'Escalades',
    hint: "Quand une relance reste sans suite au-delà du délai et remonte au responsable support.",
  },
  criticalBlockers: {
    label: 'Blocages critiques',
    hint: "À l'ouverture d'un blocage de sévérité critique.",
  },
  proactiveAlerts: {
    label: 'Anomalies de transactions',
    hint: "Transactions figées, dérive du taux d'échec, panne opérateur — détectées sur la journée en cours.",
  },
}

export function SlackSettings({
  connected,
  active,
  tokenPreview,
  channelId,
  channelName,
  alerts,
  mentionMode,
  minSeverity,
  lastError,
  lastUsedAt,
}: {
  connected: boolean
  active: boolean
  tokenPreview: string | null
  channelId: string
  channelName: string
  alerts: SlackAlertPrefs
  mentionMode: MentionMode
  minSeverity: MinSeverity
  lastError: string | null
  lastUsedAt: Date | null
}) {
  const [state, formAction, pending] = useActionState<SettingsState, FormData>(
    saveSlackSettings,
    {},
  )
  const [testState, setTestState] = useState<SettingsState>({})
  const [testing, startTest] = useTransition()
  const [disconnecting, startDisconnect] = useTransition()

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Hash className="size-4" />
            Slack
          </span>
        }
        description="Brancher un canal Slack pour y recevoir relances, blocages et anomalies de transactions."
        action={
          connected ? (
            <Badge tone={active ? 'success' : 'neutral'}>
              {active ? 'Actif' : 'Configuré, inactif'}
            </Badge>
          ) : (
            <Badge>Non connecté</Badge>
          )
        }
      />

      <div className="space-y-3 border-b border-border bg-subtle px-5 py-4 text-sm text-muted">
        <div>
          <p className="font-medium text-ink">
            Option recommandée — un Incoming Webhook
          </p>
          <ol className="mt-1.5 list-decimal space-y-1 pl-4">
            <li>
              Sur{' '}
              <a
                href="https://api.slack.com/apps"
                target="_blank"
                rel="noreferrer noopener"
                className="text-primary hover:underline"
              >
                api.slack.com/apps
              </a>
              , ouvrez votre application →{' '}
              <em>Incoming Webhooks</em> → activez l'option.
            </li>
            <li>
              <em>Add New Webhook to Workspace</em>, puis choisissez le canal qui
              recevra les alertes.
            </li>
            <li>
              Copiez l'URL obtenue (
              <code className="text-ink">
                https://hooks.slack.com/services/…
              </code>
              ) et collez-la ci-dessous.
            </li>
          </ol>
          <p className="mt-1.5 text-xs">
            Le canal est figé à la création du webhook : le champ « identifiant
            du canal » ne sert alors à rien. Cette URL vaut mot de passe —
            quiconque l'obtient peut écrire dans le canal. Elle est chiffrée en
            base.
          </p>
        </div>

        <details>
          <summary className="cursor-pointer font-medium text-ink">
            Ou avec un jeton de bot (permet de changer de canal sans refaire
            l'URL)
          </summary>
          <ol className="mt-1.5 list-decimal space-y-1 pl-4">
            <li>
              Ajoutez la permission{' '}
              <code className="text-ink">chat:write</code> à l'application, puis
              installez-la sur l'espace de travail.
            </li>
            <li>
              Copiez le <em>Bot User OAuth Token</em> (
              <code className="text-ink">xoxb-…</code>).
            </li>
            <li>
              Invitez le bot dans le canal :{' '}
              <code className="text-ink">/invite @votre-app</code> — sans ça,
              l'envoi échoue.
            </li>
            <li>
              Renseignez l'identifiant du canal (menu du canal →{' '}
              <em>Copier le lien</em>, la partie commençant par C).
            </li>
          </ol>
        </details>
      </div>

      <form action={formAction} className="space-y-5 px-5 py-5">
        <Field
          label="Webhook ou jeton de bot"
          hint={
            tokenPreview
              ? `Enregistré (${tokenPreview}) — laissez vide pour le conserver.`
              : 'URL https://hooks.slack.com/services/… ou jeton xoxb-…'
          }
        >
          <Input
            name="secret"
            type="password"
            autoComplete="off"
            placeholder={tokenPreview ? '••••••••••••' : 'https://hooks.slack.com/services/…'}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Identifiant du canal"
            hint="Inutile avec un webhook : son canal est figé à sa création."
          >
            <Input
              name="channelId"
              defaultValue={channelId}
              placeholder="C0123ABCDEF"
            />
          </Field>
          <Field label="Nom du canal" hint="Facultatif, pour vous y retrouver.">
            <Input
              name="channelName"
              defaultValue={channelName}
              placeholder="#support-integrations"
            />
          </Field>
        </div>

        <fieldset className="space-y-3 rounded-lg border border-border p-4">
          <legend className="px-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
            Alertes à envoyer
          </legend>
          {(
            Object.keys(ALERT_LABELS) as (keyof SlackAlertPrefs)[]
          ).map((key) => (
            <label key={key} className="flex items-start gap-2.5">
              <input
                type="checkbox"
                name={key}
                defaultChecked={alerts[key]}
                className="mt-0.5 size-4 rounded border-border-strong text-primary focus:ring-primary/30"
              />
              <span>
                <span className="block text-sm font-medium text-ink">
                  {ALERT_LABELS[key].label}
                </span>
                <span className="block text-xs text-muted">
                  {ALERT_LABELS[key].hint}
                </span>
              </span>
            </label>
          ))}
        </fieldset>

        <fieldset className="grid gap-4 rounded-lg border border-border p-4 sm:grid-cols-2">
          <legend className="px-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
            Alerter les administrateurs
          </legend>

          <Field
            label="Qui mentionner"
            hint="En mode « Administrateurs », seuls ceux dont l'identifiant Slack est renseigné dans Équipe sont cités."
          >
            <Select name="mentionMode" defaultValue={mentionMode}>
              <option value="ADMINS">Les administrateurs nommément</option>
              <option value="HERE">Les personnes connectées (@here)</option>
              <option value="CHANNEL">Tout le canal (@channel)</option>
              <option value="NONE">Personne — simple message</option>
            </Select>
          </Field>

          <Field
            label="Gravité minimale"
            hint="En dessous, l'anomalie est enregistrée mais ne déclenche aucune notification."
          >
            <Select name="minSeverity" defaultValue={minSeverity}>
              <option value="LOW">Toutes les anomalies</option>
              <option value="MEDIUM">Moyenne et au-dessus</option>
              <option value="HIGH">Élevée et critique</option>
              <option value="CRITICAL">Critique uniquement</option>
            </Select>
          </Field>
        </fieldset>

        <label className="flex items-start gap-2.5">
          <input
            type="checkbox"
            name="enabled"
            defaultChecked={active}
            className="mt-0.5 size-4 rounded border-border-strong text-primary focus:ring-primary/30"
          />
          <span>
            <span className="block text-sm font-medium text-ink">
              Activer les alertes Slack
            </span>
            <span className="block text-xs text-muted">
              Décoché, rien n'est envoyé — la configuration reste enregistrée.
            </span>
          </span>
        </label>

        <Feedback state={state} />
        <Feedback state={testState} />

        {lastError && !state.success ? (
          <p className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            Dernière erreur rencontrée : {lastError}
          </p>
        ) : null}

        {lastUsedAt ? (
          <p className="text-xs text-muted">
            Dernier message envoyé le {formatDateTime(lastUsedAt)}.
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {connected ? (
            <Button
              type="button"
              variant="ghost"
              disabled={disconnecting}
              onClick={() =>
                startDisconnect(() => {
                  void disconnectSlack()
                })
              }
            >
              Déconnecter Slack
            </Button>
          ) : (
            <span />
          )}

          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={!active || testing}
              onClick={() =>
                startTest(async () => {
                  setTestState(await testSlackConnection())
                })
              }
            >
              {testing ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <Send className="size-4" />
              )}
              Envoyer un test
            </Button>

            <Button type="submit" disabled={pending}>
              {pending ? (
                <>
                  <LoaderCircle className="size-4 animate-spin" />
                  Vérification…
                </>
              ) : (
                'Enregistrer'
              )}
            </Button>
          </div>
        </div>
      </form>
    </Card>
  )
}

function Feedback({ state }: { state: SettingsState }) {
  if (state.error) {
    return (
      <p
        role="alert"
        className="flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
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
        className="flex items-start gap-2 rounded-lg bg-success-soft px-3 py-2 text-sm text-success"
      >
        <Check className="mt-0.5 size-4 shrink-0" />
        {state.success}
      </p>
    )
  }
  return null
}
