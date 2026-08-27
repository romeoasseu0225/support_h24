/**
 * Contrôles de la couche notification qui ne touchent pas la base : traduction
 * des erreurs SMTP, réglages par défaut, présence des clés VAPID.
 * Utilisable même quand la base est injoignable.
 * Usage : npx tsx scripts/check-notify-pure.ts
 */
import 'dotenv/config'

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

if (failures > 0) {
  console.error(`\n${failures} vérification(s) en échec.`)
  process.exit(1)
}
console.log('\nCouche notification (hors base) conforme.')
