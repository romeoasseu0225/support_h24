'use client'

import { useActionState, useTransition } from 'react'
import { AlertCircle, Check, Database, LoaderCircle } from 'lucide-react'
import { formatDateTime } from '@/lib/utils'
import type { BpaySsl } from '@/lib/bpay/settings'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  Select,
} from '@/components/ui'
import { disconnectBpay, saveBpaySettings, type SettingsState } from './actions'

export function BpaySettings({
  canEdit,
  connected,
  host,
  port,
  user,
  database,
  ssl,
  passwordSet,
  updatedAt,
  updatedBy,
}: {
  /** Seul un super administrateur saisit ces identifiants de production. */
  canEdit: boolean
  connected: boolean
  host: string
  port: number
  user: string
  database: string
  ssl: BpaySsl
  passwordSet: boolean
  updatedAt: Date | null
  updatedBy: string | null
}) {
  const [state, formAction, pending] = useActionState<SettingsState, FormData>(
    saveBpaySettings,
    {},
  )
  const [removing, startRemove] = useTransition()

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Database className="size-4" />
            Base métier BPay
          </span>
        }
        description="La base de paiement (MySQL), lue en lecture seule : détection proactive, rentabilité et synchronisation des marchands."
        action={
          <Badge tone={connected ? 'success' : 'neutral'}>
            {connected ? 'Connectée' : 'Non configurée'}
          </Badge>
        }
      />

      <form action={formAction} className="space-y-5 px-5 py-5">
        <fieldset disabled={!canEdit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Field label="Serveur MySQL">
                <Input
                  name="host"
                  defaultValue={host}
                  required
                  placeholder="monserveur.mysql.database.azure.com"
                />
              </Field>
            </div>
            <Field label="Port">
              <Input name="port" type="number" defaultValue={port || 3306} required />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Utilisateur">
              <Input name="user" defaultValue={user} required autoComplete="off" />
            </Field>
            <Field
              label="Mot de passe"
              hint={passwordSet ? 'Déjà enregistré — laissez vide pour le conserver.' : undefined}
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
            <Field label="Base de données">
              <Input name="database" defaultValue={database || 'bpay_bd'} required />
            </Field>
            <Field label="Chiffrement" hint="Azure impose TLS.">
              <Select name="ssl" defaultValue={ssl}>
                <option value="strict">TLS, certificat vérifié</option>
                <option value="accept_invalid">TLS, certificat non vérifié</option>
                <option value="off">Sans TLS (serveur local)</option>
              </Select>
            </Field>
          </div>
        </fieldset>

        <p className="text-xs text-muted">
          La connexion est testée avant d’être enregistrée, et chaque session est
          ouverte en lecture seule côté serveur : SupportH24 ne peut rien écrire
          dans cette base. Le mot de passe est stocké chiffré.
        </p>

        {state.error ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {state.error}
          </p>
        ) : null}
        {state.success ? (
          <p
            role="status"
            className="flex items-start gap-2 rounded-lg bg-success-soft px-3 py-2 text-sm text-success"
          >
            <Check className="mt-0.5 size-4 shrink-0" />
            {state.success}
          </p>
        ) : null}

        {updatedAt ? (
          <p className="text-xs text-muted">
            Modifiée le {formatDateTime(updatedAt)}
            {updatedBy ? ` par ${updatedBy}` : ''}.
          </p>
        ) : null}

        {canEdit ? (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {connected ? (
              <Button
                type="button"
                variant="ghost"
                disabled={removing}
                onClick={() => startRemove(() => void disconnectBpay())}
              >
                Supprimer la connexion
              </Button>
            ) : (
              <span />
            )}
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
        ) : (
          <p className="text-sm text-muted">
            Seul un super administrateur peut modifier cette connexion.
          </p>
        )}
      </form>
    </Card>
  )
}
