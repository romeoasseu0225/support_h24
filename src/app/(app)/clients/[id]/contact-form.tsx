'use client'

import { useActionState, useRef, useState } from 'react'
import { AlertCircle, Check, LoaderCircle, PenLine } from 'lucide-react'
import type { Satisfaction, Stage } from '@prisma/client'
import {
  CHANNEL_LABELS,
  PIPELINE_STAGES,
  SATISFACTION_LABELS,
  STAGE_LABELS,
} from '@/lib/constants'
import { Button, Card, Field, Input, Select, Textarea } from '@/components/ui'
import { logContact, type ActionState } from '../actions'

function today() {
  return new Date().toISOString().slice(0, 10)
}

/**
 * Le geste doit tenir en une quinzaine de secondes, sinon il ne sera pas fait.
 * D'où les valeurs par défaut : date du jour, étape inchangée, canal WhatsApp.
 * Seul le résumé est réellement à saisir ; le reste est déjà juste.
 */
export function ContactForm({
  clientId,
  currentStage,
  currentSatisfaction,
}: {
  clientId: string
  currentStage: Stage
  currentSatisfaction: Satisfaction | null
}) {
  const [expanded, setExpanded] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  /**
   * Vider le formulaire et replier les champs avancés se fait à la retombée de
   * l'action, et non dans un effet qui observerait `state.ok` : un contact
   * enregistré est un évènement, pas un état à synchroniser.
   */
  const submit = async (previous: ActionState, formData: FormData) => {
    const result = await logContact(previous, formData)
    if (result.ok) {
      formRef.current?.reset()
      setExpanded(false)
    }
    return result
  }

  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    submit,
    {},
  )

  return (
    <Card className="border-primary/25 bg-primary-soft/40 p-5">
      <div className="mb-3 flex items-center gap-2">
        <PenLine className="size-4 text-primary" />
        <h2 className="text-sm font-semibold text-ink">J’ai eu un contact</h2>
      </div>

      <form ref={formRef} action={formAction} className="space-y-4">
        <input type="hidden" name="clientId" value={clientId} />

        <Field label="Ce qui s'est dit">
          <Textarea
            name="summary"
            required
            rows={2}
            placeholder="Ex. Point technique sur les webhooks, ils testent la signature cette semaine."
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Date">
            <Input name="occurredAt" type="date" defaultValue={today()} required />
          </Field>

          <Field label="Canal">
            <Select name="channel" defaultValue="WHATSAPP">
              {Object.entries(CHANNEL_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Étape">
            <Select name="stageAfter" defaultValue={currentStage}>
              {PIPELINE_STAGES.map((stage) => (
                <option key={stage} value={stage}>
                  {STAGE_LABELS[stage]}
                </option>
              ))}
              <option value="SUSPENDED">{STAGE_LABELS.SUSPENDED}</option>
              <option value="LOST">{STAGE_LABELS.LOST}</option>
            </Select>
          </Field>
        </div>

        {expanded ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Satisfaction ressentie">
              <Select
                name="satisfactionAfter"
                defaultValue={currentSatisfaction ?? ''}
              >
                <option value="">— Inchangée —</option>
                {Object.entries(SATISFACTION_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Prochaine action">
              <Input
                name="nextAction"
                placeholder="Ex. Relancer sur les URLs de callback"
              />
            </Field>

            <Field label="Échéance">
              <Input name="nextActionAt" type="date" />
            </Field>
          </div>
        ) : null}

        {state.error ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {state.error}
          </p>
        ) : null}

        {state.ok ? (
          <p
            role="status"
            className="flex items-center gap-2 rounded-lg bg-success-soft px-3 py-2 text-sm text-success"
          >
            <Check className="size-4 shrink-0" />
            Contact enregistré. Les relances en attente ont été refermées.
          </p>
        ) : null}

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-sm text-muted hover:text-ink"
          >
            {expanded ? 'Masquer les détails' : '+ Satisfaction et prochaine action'}
          </button>

          <Button type="submit" disabled={pending}>
            {pending ? (
              <>
                <LoaderCircle className="size-4 animate-spin" />
                Enregistrement…
              </>
            ) : (
              'Enregistrer'
            )}
          </Button>
        </div>
      </form>
    </Card>
  )
}
