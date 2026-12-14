import Link from 'next/link'
import { ArrowUpRight, Clock, TriangleAlert } from 'lucide-react'
import type { Role, Stage, TaskReason, TaskStatus } from '@prisma/client'
import { STAGE_LABELS } from '@/lib/constants'
import { timeAgo } from '@/lib/utils'
import { etatDeLaMain } from '@/lib/claim'
import { Badge } from './ui'
import { HandButton } from './hand-button'

const REASON_LABELS: Record<TaskReason, string> = {
  SILENCE_SLA: 'Sans nouvelles',
  NEXT_ACTION_DUE: 'Action arrivée à échéance',
  MANUAL: 'Relance manuelle',
}

export type TaskRowData = {
  id: string
  reason: TaskReason
  status: TaskStatus
  detail: string | null
  dueAt: Date
  client: {
    id: string
    name: string
    stage: Stage
    claimedById: string | null
    claimedBy: { name: string } | null
  }
  assignee: { name: string } | null
}

function mainBouton(task: TaskRowData, main: ReturnType<typeof etatDeLaMain>) {
  return (
    <HandButton
      clientId={task.client.id}
      compact
      etat={{
        occupantNom: task.client.claimedBy?.name ?? null,
        parMoi: main.etat === 'mienne',
        peutPrendre: main.peutPrendre,
        peutRendre: main.peutRendre,
      }}
    />
  )
}

export function TaskRow({
  task,
  viewer,
}: {
  task: TaskRowData
  /** Sans lecteur identifié, la main n'est pas rendue — elle n'aurait pas d'état. */
  viewer?: { id: string; role: Role }
}) {
  const escalated = task.status === 'ESCALATED'
  const main = viewer
    ? etatDeLaMain(
        { claimedById: task.client.claimedById, claimedAt: null },
        viewer,
      )
    : null

  /*
    La ligne était un `Link` unique. Un bouton ne peut pas y être imbriqué :
    l'imbrication est invalide en HTML, et le clic naviguerait au lieu d'agir.
    Le lien couvre donc la partie consultable, la main reste à côté.
  */
  return (
    <li className="flex items-stretch">
      <Link
        href={`/clients/${task.client.id}`}
        className="group flex min-w-0 flex-1 items-start gap-3 px-5 py-3.5 transition-colors hover:bg-subtle"
      >
        <span
          className={`mt-0.5 shrink-0 ${escalated ? 'text-danger' : 'text-faint'}`}
        >
          {escalated ? (
            <TriangleAlert className="size-4" />
          ) : (
            <Clock className="size-4" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-ink">
              {task.client.name}
            </span>
            <Badge tone="neutral">{STAGE_LABELS[task.client.stage]}</Badge>
            {escalated ? <Badge tone="danger">Escaladé</Badge> : null}
          </div>
          <p className="mt-0.5 line-clamp-1 text-sm text-muted">
            {task.detail ?? REASON_LABELS[task.reason]}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3 text-right">
          <div className="leading-tight">
            <p className="text-xs font-medium text-muted">
              {timeAgo(task.dueAt)}
            </p>
            {task.assignee ? (
              <p className="text-xs text-faint">{task.assignee.name}</p>
            ) : (
              <p className="text-xs text-danger">Non assigné</p>
            )}
          </div>
          <ArrowUpRight className="size-4 text-faint opacity-0 transition-opacity group-hover:opacity-100" />
        </div>
      </Link>

      {main ? (
        /*
          L'ancre se répète sur chaque ligne, et c'est voulu : la visite guidée
          résout par `querySelector`, donc elle désigne la première de la liste.
          La porter sur une ligne choisie demanderait à `TaskRow` de savoir son
          propre rang, ce qui ne le regarde pas.

          Elle n'est posée que là où la main se clique : ailleurs, `HandButton`
          n'affiche qu'un cadenas en lecture seule, et l'étape « Cliquez la
          main » montrerait un geste impossible. Sans aucune main cliquable,
          l'étape (facultative) est sautée.
        */
        main.peutPrendre || main.peutRendre ? (
          <div data-tour="relances.main" className="flex shrink-0 items-center pr-4">
            {mainBouton(task, main)}
          </div>
        ) : (
          <div className="flex shrink-0 items-center pr-4">{mainBouton(task, main)}</div>
        )
      ) : null}
    </li>
  )
}
