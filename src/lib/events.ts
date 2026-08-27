import { EventEmitter } from 'node:events'

/**
 * Bus d'événements en mémoire, partagé entre le surveillant et les connexions
 * SSE ouvertes.
 *
 * En mémoire, donc limité à un seul processus : avec plusieurs instances
 * Node derrière un répartiteur de charge, il faudrait passer par Redis ou
 * l'écoute d'une table. Pour une équipe support sur une seule instance, c'est
 * la solution la plus simple qui fonctionne.
 */
export type AppEvent =
  | { type: 'alerts'; created: number; detected: number; reason: string | null }
  | { type: 'pulse'; stuck: number; failed: number; total: number }
  | { type: 'heartbeat' }

const globalForEvents = globalThis as unknown as {
  appEvents: EventEmitter | undefined
}

// Le rechargement à chaud réévalue ce module ; sans ce cache, les connexions
// déjà ouvertes écouteraient un émetteur devenu orphelin.
export const appEvents =
  globalForEvents.appEvents ??
  (() => {
    const emitter = new EventEmitter()
    // Un onglet par membre de l'équipe, plus les rechargements : la limite
    // par défaut de 10 est vite atteinte et produit un avertissement trompeur.
    emitter.setMaxListeners(100)
    return emitter
  })()

globalForEvents.appEvents = appEvents

export function publish(event: AppEvent): void {
  appEvents.emit('event', event)
}

export function subscribe(listener: (event: AppEvent) => void): () => void {
  appEvents.on('event', listener)
  return () => {
    appEvents.off('event', listener)
  }
}
