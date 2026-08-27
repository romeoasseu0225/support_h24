'use client'

import { useTransition } from 'react'
import { Check } from 'lucide-react'
import type { ClientMilestone, MilestoneTemplate } from '@prisma/client'
import { formatDate } from '@/lib/utils'
import { toggleMilestone } from '../actions'

type Milestone = ClientMilestone & { template: MilestoneTemplate }

export function MilestoneList({ milestones }: { milestones: Milestone[] }) {
  const [pending, startTransition] = useTransition()

  if (milestones.length === 0) {
    return (
      <p className="px-5 py-6 text-sm text-muted">
        Aucun jalon configuré pour ce dossier.
      </p>
    )
  }

  return (
    <ul className="divide-y divide-border">
      {milestones.map((milestone) => {
        const done = milestone.status === 'DONE'
        return (
          <li key={milestone.id}>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                startTransition(() => {
                  void toggleMilestone(milestone.id)
                })
              }
              className="flex w-full items-start gap-3 px-5 py-3 text-left transition-colors hover:bg-subtle disabled:opacity-60"
            >
              <span
                aria-hidden
                className={`mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-[5px] border transition-colors ${
                  done
                    ? 'border-primary bg-primary text-white'
                    : 'border-border-strong bg-surface'
                }`}
              >
                {done ? <Check className="size-3" strokeWidth={3} /> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className={`block text-sm ${done ? 'text-muted line-through' : 'font-medium text-ink'}`}
                >
                  {milestone.template.label}
                </span>
                {done && milestone.doneAt ? (
                  <span className="block text-xs text-faint">
                    {formatDate(milestone.doneAt)}
                    {milestone.doneBy === 'CLIENT' ? ' · par le client' : ''}
                  </span>
                ) : (
                  <span className="block text-xs text-muted">
                    {milestone.template.description}
                  </span>
                )}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
