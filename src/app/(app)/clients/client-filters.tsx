'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useTransition } from 'react'
import { Search } from 'lucide-react'
import { PIPELINE_STAGES, STAGE_LABELS } from '@/lib/constants'
import { Input, Select } from '@/components/ui'

export function ClientFilters({
  query,
  stage,
}: {
  query: string
  stage: string
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [pending, startTransition] = useTransition()

  function update(key: string, value: string) {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)

    startTransition(() => {
      router.replace(next.size > 0 ? `/clients?${next}` : '/clients')
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative min-w-56 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
        <Input
          type="search"
          defaultValue={query}
          placeholder="Rechercher un client…"
          className="pl-9"
          onChange={(event) => update('q', event.target.value)}
        />
      </div>

      <Select
        defaultValue={stage}
        onChange={(event) => update('stage', event.target.value)}
        className="w-auto"
        aria-label="Filtrer par étape"
      >
        <option value="">Toutes les étapes</option>
        {PIPELINE_STAGES.map((s) => (
          <option key={s} value={s}>
            {STAGE_LABELS[s]}
          </option>
        ))}
        <option value="SUSPENDED">{STAGE_LABELS.SUSPENDED}</option>
        <option value="LOST">{STAGE_LABELS.LOST}</option>
      </Select>

      <span
        aria-live="polite"
        className={`text-xs text-muted transition-opacity ${pending ? 'opacity-100' : 'opacity-0'}`}
      >
        Filtrage…
      </span>
    </div>
  )
}
