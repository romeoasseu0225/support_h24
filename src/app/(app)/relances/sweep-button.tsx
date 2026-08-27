'use client'

import { useState, useTransition } from 'react'
import { AlertCircle, Check, LoaderCircle, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui'
import { sweepNow, type SweepState } from './actions'

export function SweepButton() {
  const [state, setState] = useState<SweepState>({})
  const [pending, start] = useTransition()

  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {state.error ? (
        <span
          role="alert"
          className="flex items-center gap-1.5 text-sm text-danger"
        >
          <AlertCircle className="size-4" />
          {state.error}
        </span>
      ) : null}
      {state.success ? (
        <span
          role="status"
          className="flex items-center gap-1.5 text-sm text-success"
        >
          <Check className="size-4" />
          {state.success}
        </span>
      ) : null}

      <Button
        variant="secondary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setState(await sweepNow())
          })
        }
      >
        {pending ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : (
          <RefreshCw className="size-4" />
        )}
        Actualiser les relances
      </Button>
    </div>
  )
}
