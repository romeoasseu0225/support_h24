/**
 * Contrôles de la couche notification qui ne touchent pas la base : traduction
 * des erreurs SMTP, réglages par défaut, présence des clés VAPID.
 * Utilisable même quand la base est injoignable.
 * Usage : npx tsx scripts/check-notify-pure.ts
 */
import 'dotenv/config'

import { readFileSync } from 'node:fs'

import {
  DEFAULT_EMAIL_PREFS,
  translateSmtpError,
} from '../src/lib/channels/email'
import { pushAvailable, publicVapidKey } from '../src/lib/channels/push'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

check(
  'Erreur d’authentification SMTP traduite',
  translateSmtpError({ code: 'EAUTH' }).includes("mot de passe d'application"),
  'le cas Gmail est le plus fréquent',
)
check(
  'Connexion refusée traduite',
  translateSmtpError({ code: 'ECONNREFUSED' }).includes('port'),
)
check(
  'Délai dépassé traduit',
  translateSmtpError({ code: 'ETIMEDOUT' }).includes('TLS'),
)
check(
  'Serveur introuvable traduit',
  translateSmtpError({ message: 'getaddrinfo ENOTFOUND' }).includes(
    'introuvable',
  ),
)
check(
  'Erreur inconnue reste lisible',
  translateSmtpError({ message: 'boum' }).startsWith('SMTP'),
)

check(
  'Relances quotidiennes décochées par défaut',
  DEFAULT_EMAIL_PREFS.newFollowUps === false,
  'reçues chaque jour par courriel, elles finiraient en filtre',
)
check(
  'Escalades cochées par défaut',
  DEFAULT_EMAIL_PREFS.escalations === true,
)
check(
  'Anomalies de transactions cochées par défaut',
  DEFAULT_EMAIL_PREFS.proactiveAlerts === true,
)

check(
  'Clés VAPID présentes dans l’environnement',
  pushAvailable(),
  publicVapidKey()?.slice(0, 20) ?? 'absentes',
)
check(
  'Clé publique VAPID au format base64url',
  /^[A-Za-z0-9_-]+$/.test(publicVapidKey() ?? ''),
)

/**
 * Indépendance des canaux : le push et l’e-mail ne doivent pas dépendre de
 * Slack.
 *
 * Le contrôle porte sur la SOURCE, faute de mieux : la propriété est un ordre
 * d’instructions, que ni le typage ni un test unitaire ne peuvent tenir. Deux
 * fonctions sur trois plaçaient le verrou Slack en tête et faisaient taire les
 * deux autres canaux avec lui — une panne silencieuse, puisque tout continuait
 * de fonctionner tant que Slack était branché.
 */
const notify = readFileSync('src/lib/notify.ts', 'utf8')

for (const fonction of ['notifyNewFollowUps', 'notifyEscalations', 'notifyCriticalBlocker', 'notifyProactiveAlerts']) {
  const debut = notify.indexOf(`export async function ${fonction}`)
  const suivante = notify.indexOf('export async function', debut + 10)
  const corps = notify.slice(debut, suivante === -1 ? undefined : suivante)

  const posDispatch = corps.indexOf('dispatch(')
  const posSlack = corps.indexOf('slackAlertsEnabled(')

  check(
    `${fonction} : dispatch avant le verrou Slack`,
    posDispatch !== -1 && (posSlack === -1 || posDispatch < posSlack),
    posSlack !== -1 && posDispatch > posSlack
      ? 'le verrou Slack fait taire le push et l’e-mail'
      : '',
  )
}

if (failures > 0) {
  console.error(`\n${failures} vérification(s) en échec.`)
  process.exit(1)
}
console.log('\nCouche notification (hors base) conforme.')
