/**
 * Vérifie le courriel d'accès envoyé à un nouveau compte.
 *
 * Le message porte un mot de passe : une faute de composition ne se voit pas
 * en relisant le code, elle se voit à la réception — c'est-à-dire trop tard,
 * et une seule fois, puisque le mot de passe n'est plus relisible ensuite.
 *
 * Usage : npx tsx scripts/check-invitation.ts
 */
import 'dotenv/config'

import { buildInvitation } from '../src/lib/invitation-message'

let failures = 0

function check(label: string, passed: boolean, detail = ''): void {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

const MDP = 'Xy7-provisoire_9Az'

const creation = buildInvitation({
  email: 'nouvelle.recrue@bpay.com',
  name: 'Nouvelle Recrue',
  password: MDP,
})

check('Objet distinct pour une création', creation.subject.includes('vos accès'))

for (const [nom, contenu] of [
  ['texte brut', creation.text],
  ['version HTML', creation.html],
] as const) {
  check(`${nom} : porte l'identifiant`, contenu.includes('nouvelle.recrue@bpay.com'))
  check(`${nom} : porte le mot de passe`, contenu.includes(MDP))
  check(`${nom} : porte le nom du destinataire`, contenu.includes('Nouvelle Recrue'))
  check(
    `${nom} : annonce que le mot de passe est provisoire`,
    /provisoire/i.test(contenu),
  )
}

// Le lien de connexion dépend d'APP_URL : sans elle, mieux vaut aucun lien
// qu'un lien vers localhost, inutilisable par le destinataire.
const url = process.env.APP_URL
check(
  url ? `Lien de connexion présent (${url})` : 'Aucun lien, APP_URL absente',
  url ? creation.html.includes('/login') : !creation.html.includes('Se connecter'),
)

const reset = buildInvitation({
  email: 'a@b.com',
  name: 'Quelqu’un',
  password: MDP,
  reset: true,
})
check('Objet distinct pour une réinitialisation', reset.subject.includes('réinitialisé'))
check(
  'Le texte de réinitialisation ne parle pas de création',
  !reset.text.includes('a été créé pour vous'),
)

/**
 * Échappement. Un nom porteur de balises viendrait d'un formulaire : sans
 * échappement, il casserait la mise en page du courriel, et le mot de passe
 * pourrait se retrouver hors de son cadre — voire dans un attribut.
 */
const hostile = buildInvitation({
  email: 'x@y.com',
  name: '<script>alert(1)</script>',
  password: MDP,
})
check(
  'Le nom est échappé dans le HTML',
  hostile.html.includes('&lt;script&gt;') && !hostile.html.includes('<script>alert'),
)

if (failures > 0) {
  console.error(`\n${failures} vérification(s) en échec.`)
  process.exit(1)
}
console.log('\nCourriel d’accès conforme.')
