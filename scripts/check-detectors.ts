/**
 * Exécute les détecteurs contre la vraie base métier, en lecture seule,
 * et vérifie que la session refuse bien toute écriture.
 * Usage : npx tsx scripts/check-detectors.ts
 */
import 'dotenv/config'

import {
  detectAll,
  detectFailureRateSpikes,
  detectMissingCallbackUrls,
  detectProviderOutages,
  detectStuckTransactions,
  detectUndeliveredCallbacks,
} from '../src/lib/bpay/detectors'
import {
  closeBpayPool,
  proactiveDetectionAvailable,
  readQuery,
} from '../src/lib/bpay/readonly'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

async function main() {
  check('Détection proactive configurée', await proactiveDetectionAvailable())

  // Garde-fou principal : le serveur doit refuser l'écriture de lui-même.
  let writeRejected = false
  let writeError = ''
  try {
    await readQuery(
      'CREATE TEMPORARY TABLE __test_ecriture_interdite (id INT)',
    )
  } catch (error) {
    writeRejected = true
    writeError = error instanceof Error ? error.message.slice(0, 70) : ''
  }
  check('Toute écriture est refusée par la session', writeRejected, writeError)

  // La lecture, elle, doit fonctionner.
  const ping = await readQuery<{ n: number }>(
    'SELECT COUNT(*) AS n FROM transactions WHERE created_at >= CURDATE()',
  )
  const today = ping[0]?.n ?? 0
  check('Lecture autorisée', typeof today === 'number', `${today} transactions aujourd'hui`)
  check(
    'Les COUNT() reviennent en nombre, pas en BigInt',
    typeof today === 'number',
    typeof today,
  )

  const detectors = [
    ['Transactions bloquées', detectStuckTransactions],
    ['Dérive du taux d’échec', detectFailureRateSpikes],
    ['Panne opérateur', detectProviderOutages],
    ['Callbacks non délivrés', detectUndeliveredCallbacks],
    ['URL de callback absente', detectMissingCallbackUrls],
  ] as const

  for (const [label, detector] of detectors) {
    const started = Date.now()
    const found = await detector()
    const ms = Date.now() - started

    check(
      `${label} — exécuté en ${ms} ms`,
      ms < 15_000,
      `${found.length} anomalie(s)`,
    )
    check(
      `${label} — signatures uniques`,
      new Set(found.map((a) => a.signature)).size === found.length,
    )
  }

  const all = await detectAll()
  console.log(`\n${all.length} anomalie(s) détectée(s) aujourd'hui :\n`)
  for (const anomaly of all.slice(0, 12)) {
    console.log(
      `  [${anomaly.severity.padEnd(8)}] ${anomaly.merchantName ?? '(tous marchands)'}`,
    )
    console.log(`             ${anomaly.title}`)
  }

  await closeBpayPool()

  if (failures > 0) {
    console.error(`\n${failures} vérification(s) en échec.`)
    process.exit(1)
  }
  console.log('\nDétecteurs conformes.')
}

main().catch(async (error) => {
  console.error(error)
  await closeBpayPool().catch(() => {})
  process.exit(1)
})
