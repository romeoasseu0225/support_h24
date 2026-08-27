import Link from 'next/link'
import { ArrowUpRight, Clock, TriangleAlert } from 'lucide-react'
import type { Stage, TaskReason, TaskStatus } from '@prisma/client'
import { STAGE_LABELS } from '@/lib/constants'
import { timeAgo } from '@/lib/utils'
import { Badge } from './ui'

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
  client: { id: string; name: string; stage: Stage }
  assignee: { name: string } | null
}

export function TaskRow({ task }: { task: TaskRowData }) {
  const escalated = task.status === 'ESCALATED'

  return (
    <li>
      <Link
        href={`/clients/${task.client.id}`}
        className="group flex items-start gap-3 px-5 py-3.5 transition-colors hover:bg-subtle"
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
    </li>
  )
}
