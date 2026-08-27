'use client'

import { useState, useTransition } from 'react'
import { AlertCircle, Check, LoaderCircle, Sparkles } from 'lucide-react'
import { Badge, Button, Card, CardHeader } from '@/components/ui'
import { normalizeBlockerCategories, type NormalizeState } from './actions'

export function FrictionPanel({
  recurring,
  pendingNormalization,
}: {
  recurring: { category: string; count: number }[]
  pendingNormalization: number
}) {
  const [state, setState] = useState<NormalizeState>({})
  const [pending, start] = useTransition()

  if (recurring.length === 0 && pendingNormalization === 0) return null

  return (
    <Card className="mb-6">
      <CardHeader
        title="Frictions récurrentes"
        description="Points qui bloquent plusieurs clients à la fois — un signal produit, pas un signal support."
        action={
          pendingNormalization > 0 ? (
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  setState(await normalizeBlockerCategories())
                })
              }
            >
              {pending ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <Sparkles className="size-4" />
              )}
              Regrouper {pendingNormalization} catégorie
              {pendingNormalization > 1 ? 's' : ''}
            </Button>
          ) : null
        }
      />

      {pendingNormalization > 0 ? (
        <p className="border-b border-border bg-subtle px-5 py-3 text-sm text-muted">
          {pendingNormalization} blocage{pendingNormalization > 1 ? 's' : ''} ont
          une catégorie saisie librement et ne sont pas encore rapprochés des
          autres. Tant qu'ils ne le sont pas, un même problème écrit de deux
          façons compte pour deux frictions distinctes.
        </p>
      ) : null}

      {state.error ? (
        <p
          role="alert"
          className="mx-5 my-3 flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {state.error}
        </p>
      ) : null}

      {state.normalized !== undefined ? (
        <p
          role="status"
          className="mx-5 my-3 flex items-start gap-2 rounded-lg bg-success-soft px-3 py-2 text-sm text-success"
        >
          <Check className="mt-0.5 size-4 shrink-0" />
          {state.normalized} catégorie{state.normalized > 1 ? 's' : ''}{' '}
          regroupée{state.normalized > 1 ? 's' : ''}
          {state.cost ? ` — coût : ${state.cost}` : ''}.
          {state.notice ? ` ${state.notice}` : ''}
        </p>
      ) : null}

      {state.notice && state.normalized === undefined ? (
        <p className="mx-5 my-3 rounded-lg bg-subtle px-3 py-2 text-sm text-muted">
          {state.notice}
        </p>
      ) : null}

      {recurring.length > 0 ? (
        <ul className="divide-y divide-border">
          {recurring.map((row) => (
            <li
              key={row.category}
              className="flex items-center justify-between px-5 py-3"
            >
              <span className="text-sm font-medium text-ink">
                {row.category}
              </span>
              <Badge tone="warn">{row.count} clients concernés</Badge>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  )
}
