/**
 * Éprouve une URL de webhook Slack : détection du mode, refus des formats
 * invalides, traduction des erreurs, puis envoi réel d'un message de test.
 *
 * Usage : npx tsx scripts/check-webhook.ts <url-du-webhook>
 * Sans argument, seuls les contrôles hors-ligne sont exécutés.
 */
import 'dotenv/config'

import {
  detectSlackMode,
  translateWebhookError,
  verifySlackCredentials,
} from '../src/lib/channels/slack'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

async function main() {
  // ------------------------------------------------- Détection du format
  check(
    'URL de webhook reconnue',
    detectSlackMode('https://hooks.slack.com/services/T00/B00/xxx') === 'WEBHOOK',
  )
  check('Jeton de bot reconnu', detectSlackMode('xoxb-1-2-abc') === 'BOT')
  check(
    'Jeton utilisateur refusé',
    detectSlackMode('xoxp-1-2-abc') === null,
    'xoxp- ne donne pas les droits attendus',
  )
  check('Texte quelconque refusé', detectSlackMode('bonjour') === null)
  check(
    'URL Slack non-webhook refusée',
    detectSlackMode('https://slack.com/api/chat.postMessage') === null,
  )

  // -------------------------------------------- Traduction des erreurs HTTP
  check(
    'no_service traduit',
    translateWebhookError(404, 'no_service').includes('révoqué'),
  )
  check(
    'channel_not_found traduit',
    translateWebhookError(404, 'channel_not_found').includes('supprimé'),
  )
  check(
    'invalid_payload traduit',
    translateWebhookError(400, 'invalid_payload').includes('mal formé'),
  )
  check(
    'Erreur inconnue reste lisible',
    translateWebhookError(500, 'boom').includes('HTTP 500'),
  )

  check(
    'Format invalide rejeté avant tout appel réseau',
    (await verifySlackCredentials('pas-une-url')).ok === false,
  )

  // ------------------------------------------------------ Envoi réel
  const url = process.argv[2]
  if (!url) {
    console.log('\n(aucune URL fournie — envoi réel ignoré)')
  } else {
    console.log('\nEnvoi d’un message de test vers le webhook fourni…')
    const result = await verifySlackCredentials(url)
    check(
      'Webhook accepté par Slack',
      result.ok,
      result.ok ? `mode ${result.mode}` : result.error,
    )
  }

  if (failures > 0) {
    console.error(`\n${failures} vérification(s) en échec.`)
    process.exit(1)
  }
  console.log('\nCouche webhook conforme.')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
