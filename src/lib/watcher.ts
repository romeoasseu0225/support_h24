import { comparePulse, readPulse, type Pulse } from './bpay/probe'
import { proactiveDetectionAvailable } from './bpay/readonly'
import { runProactiveScan } from './proactive'
import { publish } from './events'

/**
 * Surveillant de la base métier.
 *
 * Interroge la sonde à intervalle court et ne déclenche le balayage complet
 * que si l'état a bougé. Le but est que l'écran Alertes reflète la réalité
 * sans que personne n'ait à cliquer.
 */

const PROBE_INTERVAL_MS = Number(process.env.WATCHER_INTERVAL_MS ?? 30_000)

/** Même si rien ne bouge, on rebalaye de temps en temps : certaines anomalies
 *  n'apparaissent qu'avec le temps (une transaction qui franchit les 30 min). */
const FORCED_SCAN_MS = 5 * 60_000

type WatcherState = {
  timer: NodeJS.Timeout | null
  lastPulse: Pulse | null
  lastScanAt: number
  running: boolean
  scans: number
  probes: number
  lastError: string | null
  /** La connexion à `bpay_bd` existait au dernier passage. */
  configured: boolean
}

const globalForWatcher = globalThis as unknown as {
  watcher: WatcherState | undefined
}

const state: WatcherState = (globalForWatcher.watcher ??= {
  timer: null,
  lastPulse: null,
  lastScanAt: 0,
  running: false,
  scans: 0,
  probes: 0,
  lastError: null,
  configured: false,
})

export function watcherStatus() {
  return {
    // « Actif » veut dire « surveille vraiment » : un minuteur qui tourne à
    // vide faute de connexion configurée ne compte pas.
    active: state.timer !== null && state.configured,
    intervalMs: PROBE_INTERVAL_MS,
    probes: state.probes,
    scans: state.scans,
    lastPulse: state.lastPulse,
    lastScanAt: state.lastScanAt || null,
    lastError: state.lastError,
  }
}

async function tick(): Promise<void> {
  // Une passe lente ne doit pas en déclencher une seconde par-dessus.
  if (state.running) return
  state.running = true

  try {
    // La connexion se configure dans Réglages, serveur démarré : on la
    // vérifie à chaque passage plutôt qu'une fois pour toutes au lancement.
    state.configured = await proactiveDetectionAvailable()
    if (!state.configured) return

    const pulse = await readPulse()
    state.probes += 1

    const verdict = comparePulse(state.lastPulse, pulse)
    state.lastPulse = pulse
    state.lastError = null

    publish({
      type: 'pulse',
      stuck: pulse.stuck,
      failed: pulse.failed,
      total: pulse.total,
    })

    const stale = Date.now() - state.lastScanAt > FORCED_SCAN_MS
    if (!verdict.changed && !stale) return

    const result = await runProactiveScan()
    state.scans += 1
    state.lastScanAt = Date.now()

    // On ne réveille les navigateurs que si quelque chose de neuf est apparu :
    // un rafraîchissement sans nouvelle information use l'attention.
    if (result.created > 0) {
      publish({
        type: 'alerts',
        created: result.created,
        detected: result.detected,
        reason: verdict.reason,
      })
    }
  } catch (error) {
    state.lastError = error instanceof Error ? error.message : 'Erreur inconnue'
  } finally {
    state.running = false
  }
}

export function startWatcher(): void {
  if (state.timer) return

  console.log(
    `[surveillant] actif dès que la base métier est configurée (Réglages) — sonde toutes les ${Math.round(PROBE_INTERVAL_MS / 1000)} s, balayage forcé toutes les ${FORCED_SCAN_MS / 60_000} min.`,
  )

  // `unref` : ce minuteur ne doit pas empêcher le processus de s'arrêter.
  state.timer = setInterval(() => void tick(), PROBE_INTERVAL_MS)
  state.timer.unref?.()

  // Premier relevé immédiat, pour ne pas attendre le premier intervalle.
  void tick()
}

export function stopWatcher(): void {
  if (state.timer) {
    clearInterval(state.timer)
    state.timer = null
  }
}
