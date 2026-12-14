/**
 * Exécuté une fois au démarrage du serveur Next. C'est l'endroit prévu pour
 * lancer un processus de fond sans dépendre d'un planificateur externe.
 */
export async function register() {
  // Le surveillant ouvre des connexions vers bpay_bd et n'a de sens que côté Node :
  // sur le runtime Edge, ces modules ne sont pas disponibles.
  if (process.env.NEXT_RUNTIME !== 'nodejs') return

  const { startWatcher } = await import('./lib/watcher')
  startWatcher()
}
