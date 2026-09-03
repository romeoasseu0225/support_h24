'use client'

import { useState, useTransition } from 'react'
import {
  AlertCircle,
  Check,
  LoaderCircle,
  Lock,
  Sparkles,
} from 'lucide-react'
import { formatDateTime } from '@/lib/utils'
import { Badge, Button, Card, CardHeader } from '@/components/ui'
import { toggleAi, type SettingsState } from './actions'

export function AiSettings({
  keyPresent,
  enabled,
  canToggle,
  updatedAt,
  updatedBy,
}: {
  keyPresent: boolean
  enabled: boolean
  canToggle: boolean
  updatedAt: Date | null
  updatedBy: string | null
}) {
  const [state, setState] = useState<SettingsState>({})
  const [pending, start] = useTransition()

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Sparkles className="size-4" />
            Analyse par intelligence artificielle
          </span>
        }
        description="Analyse des conversations WhatsApp, rédaction des messages proactifs et regroupement des catégories de blocages."
        action={
          <Badge tone={enabled ? (keyPresent ? 'success' : 'warn') : 'neutral'}>
            {enabled
              ? keyPresent
                ? 'Active'
                : 'Activée, sans clé'
              : 'Désactivée'}
          </Badge>
        }
      />

      <div className="space-y-4 px-5 py-5">
        <p className="text-sm text-muted">
          Coupée, l’application continue de fonctionner entièrement : les
          conversations restent importées et conservées, la détection
          d’anomalies tourne, et les alertes Slack partent. Seuls les boutons
          qui appellent le modèle deviennent inopérants — aucune dépense n’est
          alors possible.
        </p>

        {!keyPresent ? (
          <p className="flex items-start gap-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            Aucune <code>ANTHROPIC_API_KEY</code> dans l’environnement :
            l’interrupteur ci-dessous ne suffira pas à rendre la fonction
            utilisable.
          </p>
        ) : null}

        {updatedAt ? (
          <p className="text-xs text-muted">
            Dernière modification le {formatDateTime(updatedAt)}
            {updatedBy ? ` par ${updatedBy}` : ''}.
          </p>
        ) : (
          <p className="text-xs text-muted">
            Jamais modifiée — active par défaut.
          </p>
        )}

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

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          {canToggle ? (
            <p className="text-sm text-muted">
              {enabled
                ? 'Couper la fonction empêchera tout appel au modèle.'
                : 'Réactiver rendra les fonctions IA disponibles à toute l’équipe.'}
            </p>
          ) : (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Lock className="size-4 shrink-0" />
              Seul un super administrateur peut modifier ce réglage.
            </p>
          )}

          <Button
            variant={enabled ? 'danger' : 'primary'}
            disabled={!canToggle || pending}
            onClick={() =>
              start(async () => {
                setState(await toggleAi(!enabled))
              })
            }
          >
            {pending ? <LoaderCircle className="size-4 animate-spin" /> : null}
            {enabled ? "Désactiver l'analyse IA" : "Activer l'analyse IA"}
          </Button>
        </div>
      </div>
    </Card>
  )
}
