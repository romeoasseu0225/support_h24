'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { Select } from '@/components/ui'
import {
  PERIODS,
  SOURCES,
  type PeriodKey,
  type SourceKey,
} from './periods'

export function ReportFilters({
  clientId,
  period,
  source,
}: {
  clientId: string
  period: PeriodKey
  source: SourceKey
}) {
  const router = useRouter()
  const [pending, start] = useTransition()

  function go(next: { periode?: string; source?: string }) {
    const params = new URLSearchParams({
      periode: next.periode ?? period,
      source: next.source ?? source,
    })
    start(() => {
      router.replace(`/clients/${clientId}/rapport?${params}`)
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        value={source}
        disabled={pending}
        aria-label="Origine des blocages"
        className="w-auto"
        onChange={(event) => go({ source: event.target.value })}
      >
        {(Object.keys(SOURCES) as SourceKey[]).map((key) => (
          <option key={key} value={key}>
            {SOURCES[key].label}
          </option>
        ))}
      </Select>

      <Select
        value={period}
        disabled={pending}
        aria-label="Période du rapport"
        className="w-auto"
        onChange={(event) => go({ periode: event.target.value })}
      >
        {(Object.keys(PERIODS) as PeriodKey[]).map((key) => (
          <option key={key} value={key}>
            {PERIODS[key].label}
          </option>
        ))}
      </Select>
    </div>
  )
}
