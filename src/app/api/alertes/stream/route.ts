import { getCurrentUser } from '@/lib/auth'
import { subscribe, type AppEvent } from '@/lib/events'
import { watcherStatus } from '@/lib/watcher'

/**
 * Flux d'événements (SSE) : le serveur pousse dès qu'une anomalie apparaît,
 * plutôt que de faire interroger la page en boucle.
 *
 * SSE plutôt que WebSocket : le flux est à sens unique, le navigateur
 * reconnecte tout seul, et rien à configurer côté proxy.
 */
export const dynamic = 'force-dynamic'

/** Sans trafic, certains proxys coupent une connexion inactive au bout d'une minute. */
const HEARTBEAT_MS = 25_000

export async function GET(request: Request) {
  const user = await getCurrentUser()
  if (!user) {
    return new Response('Non autorisé', { status: 401 })
  }

  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    start(controller) {
      let closed = false

      const send = (event: AppEvent | { type: 'ready'; watcher: unknown }) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
        } catch {
          closed = true
        }
      }

      // Premier message : l'interface sait tout de suite si la surveillance
      // tourne, plutôt que de rester dans le doute jusqu'au premier événement.
      send({ type: 'ready', watcher: watcherStatus() })

      const unsubscribe = subscribe(send)
      const heartbeat = setInterval(() => send({ type: 'heartbeat' }), HEARTBEAT_MS)

      const close = () => {
        if (closed) return
        closed = true
        clearInterval(heartbeat)
        unsubscribe()
        try {
          controller.close()
        } catch {
          // Déjà fermé par le client.
        }
      }

      request.signal.addEventListener('abort', close)
    },
  })

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      // Empêche la mise en tampon côté nginx, qui retiendrait les événements.
      'x-accel-buffering': 'no',
    },
  })
}
