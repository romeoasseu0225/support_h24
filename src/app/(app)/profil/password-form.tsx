'use client'

import { useActionState, useEffect, useRef } from 'react'
import { AlertCircle, Check, LoaderCircle } from 'lucide-react'
import { Button, Card, CardHeader, Field, Input } from '@/components/ui'
import { changePassword, type ProfileState } from './actions'

export function PasswordForm() {
  const [state, formAction, pending] = useActionState<ProfileState, FormData>(
    changePassword,
    {},
  )
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (state.success) formRef.current?.reset()
  }, [state.success])

  return (
    <Card>
      <CardHeader
        title="Changer mon mot de passe"
        description="Les autres sessions ouvertes seront fermées ; celle-ci reste active."
      />

      <form ref={formRef} action={formAction} className="space-y-4 px-5 py-5">
        <Field label="Mot de passe actuel">
          <Input
            name="current"
            type="password"
            autoComplete="current-password"
            required
          />
        </Field>

        <Field
          label="Nouveau mot de passe"
          hint="12 caractères au minimum. Une phrase longue vaut mieux qu’une suite de symboles."
        >
          <Input
            name="next"
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
          />
        </Field>

        <Field label="Confirmer le nouveau mot de passe">
          <Input
            name="confirm"
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
          />
        </Field>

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

        <div className="flex justify-end">
          <Button type="submit" disabled={pending}>
            {pending ? <LoaderCircle className="size-4 animate-spin" /> : null}
            Modifier le mot de passe
          </Button>
        </div>
      </form>
    </Card>
  )
}
