'use client'

/**
 * Correction de son propre nom d'affichage.
 *
 * Il est posé dans la carte d'identité plutôt que dans une carte à part : le
 * nom s'y trouve déjà, à côté de l'adresse et du rôle, et l'y éditer sur place
 * évite de le montrer deux fois sur le même écran.
 */

import { useActionState } from 'react'
import { AlertCircle, Check, LoaderCircle } from 'lucide-react'
import { Button, Field, Input } from '@/components/ui'
import { updateName, type ProfileState } from './actions'

export function NameForm({ current }: { current: string }) {
  const [state, formAction, pending] = useActionState<ProfileState, FormData>(
    updateName,
    {},
  )

  return (
    <form action={formAction} className="space-y-3 border-t border-border px-5 py-4">
      <Field
        label="Nom affiché"
        hint="Visible de toute l’équipe : sur les relances, l’historique des échanges et les fiches clients."
      >
        {/*
          `defaultValue` et non `value` : le champ reste libre pendant la
          frappe, et reprend la valeur du serveur au rechargement qui suit
          l'enregistrement. Un champ contrôlé demanderait un état local qui
          divergerait de la base sans rien apporter.
        */}
        <Input
          name="name"
          defaultValue={current}
          required
          minLength={2}
          maxLength={80}
          autoComplete="name"
        />
      </Field>

      {state.error ? (
        <p
          role="alert"
          className="flex items-start gap-2 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {state.error}
        </p>
      ) : null}

      {state.success ? (
        <p role="status" className="flex items-start gap-2 text-sm text-success">
          <Check className="mt-0.5 size-4 shrink-0" />
          {state.success}
        </p>
      ) : null}

      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? (
          <>
            <LoaderCircle className="size-4 animate-spin" />
            Enregistrement…
          </>
        ) : (
          'Enregistrer le nom'
        )}
      </Button>
    </form>
  )
}
