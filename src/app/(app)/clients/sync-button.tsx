'use client'

import { useState, useTransition } from 'react'
import { AlertCircle, Check, LoaderCircle, RefreshCw } from 'lucide-react'
import { syncMerchants, type SyncState } from './sync-actions'

export function SyncButton() {
  const [state, setState] = useState<SyncState>({})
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

      <button
        type="button"
        disabled={pending}
        title="Importe les marchands de la base métier comme dossiers de suivi"
        onClick={() =>
          start(async () => {
            setState(await syncMerchants())
          })
        }
        className="inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium text-primary ring-1 ring-inset ring-border-strong transition-colors hover:bg-primary-soft disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : (
          <RefreshCw className="size-4" />
        )}
        Mise à jour des clients
      </button>
    </div>
  )
}
