'use client'

import { useActionState, useRef, useState } from 'react'
import { Plus, ShieldAlert } from 'lucide-react'
import type { Blocker } from '@prisma/client'
import {
  BLOCKER_SEVERITY_LABELS,
  BLOCKER_SIDE_LABELS,
  BLOCKER_STATUS_LABELS,
} from '@/lib/constants'
import { timeAgo } from '@/lib/utils'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  Select,
  Textarea,
} from '@/components/ui'
import { createBlocker, setBlockerStatus, type ActionState } from '../actions'

type BlockerWithAssignee = Blocker & { assignee: { name: string } | null }

export function BlockerPanel({
  clientId,
  blockers,
}: {
  clientId: string
  blockers: BlockerWithAssignee[]
}) {
  const [open, setOpen] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  /**
   * Vider le formulaire et replier le panneau se fait ici, à la retombée de
   * l'action, et non dans un effet qui observerait `state.ok`. Un envoi qui
   * aboutit est un évènement ; un effet sert à synchroniser un état, pas à
   * réagir à ce qui vient de se produire. Passer par l'effet relançait aussi
   * un rendu en cascade à chaque succès.
   */
  const submit = async (previous: ActionState, formData: FormData) => {
    const result = await createBlocker(previous, formData)
    if (result.ok) {
      formRef.current?.reset()
      setOpen(false)
    }
    return result
  }

  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    submit,
    {},
  )

  const active = blockers.filter((b) => b.status !== 'RESOLVED')
  const resolved = blockers.filter((b) => b.status === 'RESOLVED')

  return (
    <Card>
      <CardHeader
        title="Blocages"
        description={
          active.length > 0
            ? `${active.length} en cours`
            : 'Aucun blocage en cours'
        }
        action={
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            <Plus className="size-3.5" />
            Ajouter
          </button>
        }
      />

      {open ? (
        <form
          ref={formRef}
          action={formAction}
          className="space-y-3 border-b border-border bg-subtle px-5 py-4"
        >
          <input type="hidden" name="clientId" value={clientId} />

          <Field label="Intitulé">
            <Input
              name="title"
              required
              placeholder="Ex. Signature du webhook invalide"
            />
          </Field>

          <Field label="Détail">
            <Textarea name="description" rows={2} placeholder="Facultatif" />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Responsabilité">
              <Select name="side" defaultValue="BPAY">
                {Object.entries(BLOCKER_SIDE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Sévérité">
              <Select name="severity" defaultValue="MEDIUM">
                {Object.entries(BLOCKER_SEVERITY_LABELS).map(
                  ([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ),
                )}
              </Select>
            </Field>
          </div>

          <Field
            label="Catégorie"
            hint="Utilisée pour repérer les frictions produit récurrentes."
          >
            <Input name="category" placeholder="Ex. webhooks, authentification" />
          </Field>

          {state.error ? (
            <p role="alert" className="text-sm text-danger">
              {state.error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setOpen(false)}
            >
              Annuler
            </Button>
            <Button type="submit" disabled={pending}>
              Ajouter
            </Button>
          </div>
        </form>
      ) : null}

      {blockers.length === 0 ? (
        <p className="flex items-center gap-2 px-5 py-6 text-sm text-muted">
          <ShieldAlert className="size-4 text-faint" />
          Aucun blocage signalé.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {[...active, ...resolved].map((blocker) => (
            <BlockerRow key={blocker.id} blocker={blocker} />
          ))}
        </ul>
      )}
    </Card>
  )
}

function BlockerRow({ blocker }: { blocker: BlockerWithAssignee }) {
  const resolved = blocker.status === 'RESOLVED'

  return (
    <li className="px-5 py-3">
      <div className="flex items-start justify-between gap-3">
        <p
          className={`text-sm ${resolved ? 'text-muted line-through' : 'font-medium text-ink'}`}
        >
          {blocker.title}
        </p>
        <Badge
          tone={
            resolved
              ? 'success'
              : blocker.severity === 'CRITICAL'
                ? 'danger'
                : 'warn'
          }
        >
          {BLOCKER_SEVERITY_LABELS[blocker.severity]}
        </Badge>
      </div>

      {blocker.description && !resolved ? (
        <p className="mt-1 text-sm text-muted">{blocker.description}</p>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
        <span>{BLOCKER_SIDE_LABELS[blocker.side]}</span>
        <span>·</span>
        <span>Ouvert {timeAgo(blocker.openedAt)}</span>
      </div>

      <form
        action={async (formData: FormData) => {
          await setBlockerStatus(blocker.id, String(formData.get('status')))
        }}
        className="mt-2"
      >
        <Select
          name="status"
          defaultValue={blocker.status}
          onChange={(event) => event.currentTarget.form?.requestSubmit()}
          className="py-1 text-xs"
          aria-label={`Statut du blocage ${blocker.title}`}
        >
          {Object.entries(BLOCKER_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </form>
    </li>
  )
}
