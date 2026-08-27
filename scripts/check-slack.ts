/**
 * Vérifie la couche « canal » sans jeton Slack valide :
 *  - le chiffrement des jetons fait bien l'aller-retour ;
 *  - l'application reste inerte tant qu'aucun canal n'est actif ;
 *  - les erreurs réelles de l'API Slack sont traduites en français.
 * Usage : npx tsx scripts/check-slack.ts
 */
import 'dotenv/config'

import { decryptSecret, encryptSecret, maskSecret } from '../src/lib/crypto'
import {
  postToSlack,
  slackAlertsEnabled,
  translateSlackError,
  verifySlackCredentials,
  detectSlackMode,
  translateWebhookError,
} from '../src/lib/channels/slack'
import { notifyNewFollowUps } from '../src/lib/notify'
import { db } from '../src/lib/db'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

async function main() {
  // 1. Chiffrement
  const secret = 'xoxb-1234567890-abcdefghijklmnop'
  const sealed = encryptSecret(secret)
  check('Chiffrement aller-retour', decryptSecret(sealed) === secret)
  check(
    'Le jeton chiffré ne contient pas le clair',
    !sealed.includes('xoxb-1234567890'),
  )
  check('Deux chiffrements diffèrent (IV aléatoire)', encryptSecret(secret) !== sealed)
  check(
    'Jeton masqué pour affichage',
    maskSecret(secret) === 'xoxb-…mnop',
    maskSecret(secret),
  )

  let tampered = false
  try {
    const parts = sealed.split('.')
    const data = Buffer.from(parts[2]!, 'base64')
    data[0] = data[0]! ^ 0xff
    decryptSecret(`${parts[0]}.${parts[1]}.${data.toString('base64')}`)
  } catch {
    tampered = true
  }
  check('Une altération du chiffré est rejetée', tampered)

  // 2. Inertie quand aucun canal n'est actif
  const existing = await db.channelConnection.findUnique({
    where: { type: 'SLACK' },
  })
  if (existing) {
    console.log('\n(une connexion Slack existe déjà — tests d’inertie ignorés)\n')
  } else {
    check('Aucun envoi sans canal configuré', (await postToSlack('test')) === false)
    check(
      'Aucune alerte déclarée active',
      (await slackAlertsEnabled('newFollowUps')) === false,
    )

    let threw = false
    try {
      await notifyNewFollowUps([
        { id: 'x', name: 'Client test', detail: 'sans contact depuis 9 jours' },
      ])
    } catch {
      threw = true
    }
    check('Notifier sans canal ne lève pas d’exception', !threw)
  }

  // 3. Traduction des erreurs
  check(
    'Erreur connue traduite',
    translateSlackError('not_in_channel').includes('/invite'),
  )
  check(
    'Erreur inconnue reste lisible',
    translateSlackError('some_new_code') === 'Erreur Slack : some_new_code',
  )

  // 4. Appel réel à l'API Slack avec un jeton bidon : valide tout le chemin
  //    HTTP, le parsing et la traduction, sans exposer aucune donnée.
  const result = await verifySlackCredentials('xoxb-invalide-pour-test')
  check(
    'Jeton invalide refusé par Slack et traduit',
    result.ok === false && result.error.length > 0,
    result.ok ? '' : result.error,
  )

  await db.$disconnect()

  if (failures > 0) {
    console.error(`\n${failures} vérification(s) en échec.`)
    process.exit(1)
  }
  console.log('\nCouche canal conforme.')
}

main().catch(async (error) => {
  console.error(error)
  await db.$disconnect()
  process.exit(1)
})
