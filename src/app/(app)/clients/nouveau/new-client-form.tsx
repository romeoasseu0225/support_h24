'use client'

import { useActionState } from 'react'
import { AlertCircle, LoaderCircle } from 'lucide-react'
import {
  CLIENT_TYPE_LABELS,
  PIPELINE_STAGES,
  STAGE_LABELS,
} from '@/lib/constants'
import { Button, Card, Field, Input, Select } from '@/components/ui'
import { createClient, type ActionState } from '../actions'

export function NewClientForm({
  owners,
  groups,
  defaultOwnerId,
}: {
  owners: { id: string; name: string }[]
  groups: { id: string; name: string }[]
  defaultOwnerId: string
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    createClient,
    {},
  )

  return (
    <Card className="p-6">
      <form action={formAction} className="space-y-5">
        <Field label="Nom du client ou partenaire">
          <Input name="name" required autoFocus placeholder="Ex. Société Alpha" />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type">
            <Select name="type" defaultValue="CLIENT">
              {Object.entries(CLIENT_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Étape d'intégration">
            <Select name="stage" defaultValue="CONTACT">
              {PIPELINE_STAGES.map((stage) => (
                <option key={stage} value={stage}>
                  {STAGE_LABELS[stage]}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field
          label="Responsable BPay"
          hint="Un dossier sans responsable n'est relancé par personne."
        >
          <Select name="ownerId" defaultValue={defaultOwnerId}>
            <option value="">— Aucun —</option>
            {owners.map((owner) => (
              <option key={owner.id} value={owner.id}>
                {owner.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field
          label="Équipe responsable"
          hint="Reçoit les relances escaladées si le responsable ne donne pas suite."
        >
          <Select name="groupId" defaultValue="">
            <option value="">— Aucune —</option>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Groupe WhatsApp" hint="Facultatif — nom du groupe de suivi.">
          <Input name="whatsappGroup" placeholder="Ex. BPay × Alpha — Intégration" />
        </Field>

        <fieldset className="space-y-4 rounded-lg border border-border p-4">
          <legend className="px-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
            Interlocuteur principal
          </legend>

          <Field label="Nom">
            <Input name="contactName" placeholder="Facultatif" />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="E-mail">
              <Input name="contactEmail" type="email" placeholder="Facultatif" />
            </Field>
            <Field label="Téléphone">
              <Input name="contactPhone" placeholder="Facultatif" />
            </Field>
          </div>
        </fieldset>

        {state.error ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {state.error}
          </p>
        ) : null}

        <div className="flex justify-end">
          <Button type="submit" disabled={pending}>
            {pending ? (
              <>
                <LoaderCircle className="size-4 animate-spin" />
                Création…
              </>
            ) : (
              'Créer le dossier'
            )}
          </Button>
        </div>
      </form>
    </Card>
  )
}
