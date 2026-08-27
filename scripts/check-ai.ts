/**
 * Vérifie que la clé Anthropic fonctionne et que la sortie structurée revient
 * bien typée, sur un cas minuscule (quelques centimes de token).
 * N'affiche jamais la clé.
 * Usage : npx tsx scripts/check-ai.ts
 */
import 'dotenv/config'

import { aiAvailable, costUsd, formatCost } from '../src/lib/ai/client'
import { draftProactiveMessage } from '../src/lib/ai/draft-proactive-message'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

async function main() {
  check('Clé Anthropic présente', aiAvailable())
  if (!aiAvailable()) process.exit(1)

  // Cas réel repris de la détection du jour, mais volontairement minuscule.
  const { draft, usage } = await draftProactiveMessage({
    kind: 'STUCK_TRANSACTIONS',
    severity: 'HIGH',
    title: '12 transactions figées depuis plus de 30 min',
    merchantName: 'Marchand de démonstration',
    facts: {
      transactionsBloquees: 12,
      plusAncienneMinutes: 95,
      modesDePaiement: 'OM_CI, WAVE_CI',
      seuilMinutes: 30,
    },
    clientName: 'Client de démonstration',
    clientStage: 'PRODUCTION',
  })

  check('Réponse reçue et validée par le schéma', Boolean(draft))
  check(
    'Diagnostic non vide',
    draft.diagnosis.length > 20,
    `${draft.diagnosis.length} caractères`,
  )
  check(
    'Responsabilité dans les valeurs attendues',
    ['BPAY', 'CLIENT', 'PROVIDER', 'UNKNOWN'].includes(draft.responsibility),
    draft.responsibility,
  )
  check(
    'Message client rédigé',
    draft.clientMessage.length > 40,
    `${draft.clientMessage.length} caractères`,
  )
  check('Prochaine étape interne fournie', draft.internalNextStep.length > 10)
  check(
    'Aucun montant ni numéro de téléphone dans le message',
    !/\b\d{6,}\b/.test(draft.clientMessage),
  )

  const cost = costUsd(usage)
  console.log(
    `\nTokens : ${usage.inputTokens} en entrée, ${usage.outputTokens} en sortie` +
      `\nCoût de cet appel : ${formatCost(cost)}`,
  )

  console.log('\n── Diagnostic interne ──')
  console.log(draft.diagnosis)
  console.log('\n── Message proposé au client ──')
  console.log(draft.clientMessage)
  console.log('\n── À faire côté support ──')
  console.log(draft.internalNextStep)
  console.log(`\nResponsabilité : ${draft.responsibility}`)
  console.log(`Contacter le client : ${draft.shouldContactClient ? 'oui' : 'non'}`)

  if (failures > 0) {
    console.error(`\n${failures} vérification(s) en échec.`)
    process.exit(1)
  }
  console.log('\nCouche IA conforme.')
}

main().catch((error) => {
  // On affiche le type d'erreur, jamais l'en-tête d'authentification.
  console.error(
    error?.status
      ? `Erreur API ${error.status} : ${error.error?.error?.message ?? error.message}`
      : error,
  )
  process.exit(1)
})
