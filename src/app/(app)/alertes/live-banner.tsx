'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Activity, RefreshCw, WifiOff } from 'lucide-react'

type Connection = 'connecting' | 'live' | 'lost'

type WatcherInfo = {
  active: boolean
  intervalMs: number
  lastPulse: { stuck: number; failed: number; total: number } | null
}

/**
 * Écoute le flux d'événements et rafraîchit la page dès qu'une anomalie
 * apparaît. Sans cela, il faut recharger à la main pour voir ce que la
 * surveillance a détecté — ce qui vide le temps réel de son intérêt.
 */
export function LiveBanner() {
  const router = useRouter()
  const [connection, setConnection] = useState<Connection>('connecting')
  const [watcher, setWatcher] = useState<WatcherInfo | null>(null)
  const [pulse, setPulse] = useState<WatcherInfo['lastPulse']>(null)
  const [fresh, setFresh] = useState(0)
  const [reason, setReason] = useState<string | null>(null)
  const sourceRef = useRef<EventSource | null>(null)

  useEffect(() => {
    const source = new EventSource('/api/alertes/stream')
    sourceRef.current = source

    source.onopen = () => setConnection('live')

    source.onmessage = (message) => {
      const event = JSON.parse(message.data) as
        | { type: 'ready'; watcher: WatcherInfo }
        | { type: 'pulse'; stuck: number; failed: number; total: number }
        | { type: 'alerts'; created: number; reason: string | null }
        | { type: 'heartbeat' }

      if (event.type === 'ready') {
        setWatcher(event.watcher)
        setPulse(event.watcher.lastPulse)
        setConnection('live')
      }
      if (event.type === 'pulse') {
        setPulse({ stuck: event.stuck, failed: event.failed, total: event.total })
      }
      if (event.type === 'alerts') {
        setFresh((count) => count + event.created)
        setReason(event.reason)
        // Recharge les données du serveur sans perdre l'état de la page.
        router.refresh()
      }
    }

    source.onerror = () => setConnection('lost')

    return () => {
      source.close()
      sourceRef.current = null
    }
  }, [router])

  return (
    <div className="mb-4 space-y-3">
      {fresh > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/25 bg-danger-soft px-4 py-3">
          <p className="text-sm font-medium text-danger">
            {fresh} nouvelle{fresh > 1 ? 's' : ''} anomalie
            {fresh > 1 ? 's' : ''} détectée{fresh > 1 ? 's' : ''}
            {reason ? ` — ${reason}` : ''}.
          </p>
          <button
            type="button"
            onClick={() => {
              setFresh(0)
              setReason(null)
              router.refresh()
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-danger px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-danger/90"
          >
            <RefreshCw className="size-3.5" />
            Actualiser
          </button>
        </div>
      ) : null}

      <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
        {connection === 'live' ? (
          <>
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-success" />
            </span>
            <span>
              Surveillance active
              {watcher?.intervalMs
                ? ` — relevé toutes les ${Math.round(watcher.intervalMs / 1000)} s`
                : ''}
            </span>
          </>
        ) : connection === 'connecting' ? (
          <>
            <Activity className="size-3.5" />
            Connexion au flux…
          </>
        ) : (
          <>
            <WifiOff className="size-3.5 text-warn" />
            <span className="text-warn">
              Flux interrompu — le navigateur tente de se reconnecter.
            </span>
          </>
        )}

        {pulse ? (
          <span className="ml-1 text-faint">
            · {pulse.total} transactions aujourd&apos;hui, {pulse.stuck} figée
            {pulse.stuck > 1 ? 's' : ''}, {pulse.failed} en échec
          </span>
        ) : null}

        {watcher && !watcher.active ? (
          <span className="text-warn">
            · surveillance inactive sur le serveur
          </span>
        ) : null}
      </p>
    </div>
  )
}
