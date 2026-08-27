/**
 * Génère une paire de clés VAPID pour les notifications push, et l'écrit dans
 * .env si elle n'y figure pas déjà.
 *
 * Changer ces clés invalide TOUS les abonnements existants : les utilisateurs
 * devront réactiver les notifications sur chaque appareil.
 *
 * Usage : npm run push:keys
 */
import 'dotenv/config'

import fs from 'node:fs'
import path from 'node:path'
import webpush from 'web-push'

const ENV_PATH = path.join(process.cwd(), '.env')

function main() {
  const existing = fs.existsSync(ENV_PATH)
    ? fs.readFileSync(ENV_PATH, 'utf8')
    : ''

  if (/^VAPID_PUBLIC_KEY="?.+"?$/m.test(existing)) {
    console.log('Des clés VAPID sont déjà présentes dans .env.')
    console.log(
      'Les remplacer invaliderait tous les abonnements push existants.',
    )
    console.log('Supprimez les lignes VAPID_* à la main pour en générer d’autres.')
    return
  }

  const keys = webpush.generateVAPIDKeys()

  const block = [
    '',
    '# Notifications push (Web Push). Générées par : npm run push:keys',
    '# Les remplacer invalide tous les abonnements existants.',
    `VAPID_PUBLIC_KEY="${keys.publicKey}"`,
    `VAPID_PRIVATE_KEY="${keys.privateKey}"`,
    '# Adresse de contact exigée par les services de push en cas d’abus.',
    'VAPID_SUBJECT="mailto:support@bpay.com"',
    '',
  ].join('\n')

  fs.writeFileSync(ENV_PATH, existing.trimEnd() + '\n' + block)

  console.log('\n✔ Clés VAPID générées et ajoutées à .env')
  console.log(`  Clé publique : ${keys.publicKey.slice(0, 24)}…`)
  console.log('  La clé privée n’est pas affichée ici.')
  console.log('\nRedémarrez le serveur pour qu’il les charge.')
}

main()
