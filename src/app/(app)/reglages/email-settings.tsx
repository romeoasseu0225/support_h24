'use client'

import { useActionState, useState, useTransition } from 'react'
import { AlertCircle, Check, LoaderCircle, Mail, Send } from 'lucide-react'
import type { EmailAlertPrefs } from '@/lib/channels/email'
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
  disconnectEmail,
  saveEmailSettings,
  testEmail,
  type SettingsState,
} from './actions'

const ALERT_LABELS: Record<keyof EmailAlertPrefs, string> = {
  newFollowUps: 'Nouvelles relances',
  escalations: 'Escalades',
  criticalBlockers: 'Blocages critiques',
  proactiveAlerts: 'Anomalies de transactions',
}

export function EmailSettings({
  connected,
  active,
  host,
  port,
  secure,
  user,
  passwordSet,
  fromName,
  fromAddress,
  recipients,
  alerts,
  lastError,
  lastUsedAt,
}: {
  connected: boolean
  active: boolean
  host: string
  port: number
  secure: boolean
  user: string
  passwordSet: boolean
  fromName: string
  fromAddress: string
  recipients: string[]
  alerts: EmailAlertPrefs
  lastError: string | null
  lastUsedAt: Date | null
}) {
  const [state, formAction, pending] = useActionState<SettingsState, FormData>(
    saveEmailSettings,
    {},
  )
  const [testState, setTestState] = useState<SettingsState>({})
  const [testing, startTest] = useTransition()
  const [removing, startRemove] = useTransition()

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Mail className="size-4" />
            Notifications par e-mail
          </span>
        }
        description="Les mêmes alertes que Slack, envoyées par votre serveur SMTP."
        action={
          <Badge tone={active ? 'success' : connected ? 'neutral' : 'neutral'}>
            {active ? 'Actif' : connected ? 'Configuré, inactif' : 'Non configuré'}
          </Badge>
        }
      />

      <form action={formAction} className="space-y-5 px-5 py-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Serveur SMTP">
            <Input
              name="host"
              defaultValue={host}
              required
              placeholder="smtp.gmail.com"
            />
          </Field>
          <Field label="Port">
            <Input
              name="port"
              type="number"
              defaultValue={port || 587}
              required
            />
          </Field>
          <Field label="Chiffrement" hint="465 avec TLS, 587 sans.">
            <Select name="secure" defaultValue={secure ? 'on' : ''}>
              <option value="">STARTTLS (587)</option>
              <option value="on">TLS implicite (465)</option>
            </Select>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Utilisateur">
            <Input
              name="user"
              defaultValue={user}
              autoComplete="off"
              placeholder="notifications@bpay.com"
            />
          </Field>
          <Field
            label="Mot de passe"
            hint={
              passwordSet
                ? 'Déjà enregistré — laissez vide pour le conserver.'
                : "Sur Gmail, utilisez un mot de passe d'application."
            }
          >
            <Input
              name="password"
              type="password"
              autoComplete="new-password"
              placeholder={passwordSet ? '••••••••••••' : ''}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nom d'expéditeur">
            <Input name="fromName" defaultValue={fromName || 'SupportH24'} required />
          </Field>
          <Field label="Adresse d'expédition">
            <Input
              name="fromAddress"
              type="email"
              defaultValue={fromAddress}
              required
              placeholder="notifications@bpay.com"
            />
          </Field>
        </div>

        <Field
          label="Destinataires"
          hint="Séparés par des virgules. Laissez vide pour envoyer à tous les administrateurs actifs."
        >
          <Input
            name="recipients"
            defaultValue={recipients.join(', ')}
            placeholder="support@bpay.com, direction@bpay.com"
          />
        </Field>

        <fieldset className="space-y-3 rounded-lg border border-border p-4">
          <legend className="px-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
            Alertes à envoyer par e-mail
          </legend>
          {(Object.keys(ALERT_LABELS) as (keyof EmailAlertPrefs)[]).map(
            (key) => (
              <label key={key} className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  name={key}
                  defaultChecked={alerts[key]}
                  className="size-4 rounded border-border-strong text-primary focus:ring-primary/30"
                />
                <span className="text-sm text-ink">{ALERT_LABELS[key]}</span>
              </label>
            ),
          )}
          <p className="text-xs text-muted">
            Les relances quotidiennes sont décochées par défaut : reçues chaque
            jour par courriel, elles finiraient en filtre.
          </p>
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
              Activer les envois par e-mail
            </span>
            <span className="block text-xs text-muted">
              Décoché, la configuration est conservée mais rien n'est envoyé.
            </span>
          </span>
        </label>

        <Feedback state={state} />
        <Feedback state={testState} />

        {lastError && !state.success ? (
          <p className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            Dernière erreur : {lastError}
          </p>
        ) : null}

        {lastUsedAt ? (
          <p className="text-xs text-muted">
            Dernier envoi le {formatDateTime(lastUsedAt)}.
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {connected ? (
            <Button
              type="button"
              variant="ghost"
              disabled={removing}
              onClick={() => startRemove(() => void disconnectEmail())}
            >
              Supprimer la configuration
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
                startTest(async () => setTestState(await testEmail()))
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
