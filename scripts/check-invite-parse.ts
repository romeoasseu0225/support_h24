/**
 * Vérifie la lecture des adresses collées et la déduction des noms.
 *
 * Cette entrée vient d'un copier-coller humain : carnet d'adresses, tableur,
 * fil de discussion. Les séparateurs y sont mélangés et les formes multiples.
 * Une erreur de lecture ne se voit pas — elle crée un compte de trop, ou en
 * oublie un, et c'est le collègue absent de l'outil qui le signale une semaine
 * plus tard.
 *
 * Usage : npx tsx scripts/check-invite-parse.ts
 */
import { lireInvites, nomDepuisEmail } from '../src/lib/invite-parse'

let failures = 0

function check(label: string, passed: boolean, detail = ''): void {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

// ------------------------------------------------------- Déduction du nom

for (const [email, attendu] of [
  ['jean.dupont@bpay.com', 'Jean Dupont'],
  ['marie-claire.kone@bpay.com', 'Marie Claire Kone'],
  ['a_b@bpay.com', 'A B'],
  ['jean.dupont2@bpay.com', 'Jean Dupont'],
  ['CONTACT@bpay.com', 'Contact'],
] as const) {
  const obtenu = nomDepuisEmail(email)
  check(`« ${email} » → « ${attendu} »`, obtenu === attendu, obtenu)
}

// Une partie locale inexploitable doit retomber sur l'adresse, jamais sur vide :
// un nom vide traverserait la création de compte et s'afficherait partout.
check(
  'Partie locale numérique : repli sur l’adresse',
  nomDepuisEmail('42@bpay.com') === '42@bpay.com',
  nomDepuisEmail('42@bpay.com'),
)

// ------------------------------------------------------ Lecture d'une liste

const melange = `jean.dupont@bpay.com, marie@bpay.com
paul@bpay.com;  sophie@bpay.com
"Awa Traoré" <awa.traore@bpay.com>
jean.dupont@bpay.com
pas-une-adresse
@bpay.com`

const r = lireInvites(melange)

check('Cinq adresses retenues', r.valides.length === 5, `${r.valides.length} trouvée(s)`)
check(
  'Séparateurs mêlés : virgule, point-virgule, espace, retour à la ligne',
  ['jean.dupont@bpay.com', 'marie@bpay.com', 'paul@bpay.com', 'sophie@bpay.com'].every(
    (e) => r.valides.some((v) => v.email === e),
  ),
)
check(
  'Forme « Nom <adresse> » : le nom fourni fait foi',
  r.valides.find((v) => v.email === 'awa.traore@bpay.com')?.name === 'Awa Traoré',
  r.valides.find((v) => v.email === 'awa.traore@bpay.com')?.name,
)
check('Doublon signalé une fois', r.doublons.length === 1, r.doublons.join(', '))
check('Deux entrées invalides écartées', r.invalides.length === 2, r.invalides.join(' | '))

// La casse ne doit pas créer deux comptes pour une seule personne.
const casse = lireInvites('Jean.Dupont@BPAY.com jean.dupont@bpay.com')
check(
  'Casse différente : une seule adresse retenue',
  casse.valides.length === 1 && casse.doublons.length === 1,
  `${casse.valides.length} valide(s), ${casse.doublons.length} doublon(s)`,
)
check(
  'Adresse normalisée en minuscules',
  casse.valides[0]?.email === 'jean.dupont@bpay.com',
  casse.valides[0]?.email,
)

// Le cas qui a fait tomber la première version : une adresse nue et une forme
// « Nom <adresse> » voisines, séparées comme le fait un vrai copier-coller.
const voisines = lireInvites('paul@bpay.com, Awa Traoré <awa@bpay.com>')
check(
  'Adresse nue puis forme « Nom <adresse> », séparées par une virgule',
  voisines.valides.length === 2 && voisines.invalides.length === 0,
  voisines.valides.map((v) => `${v.email} (${v.name})`).join(' | '),
)

check('Saisie vide : aucune adresse, aucune erreur', lireInvites('   \n  ').valides.length === 0)

if (failures > 0) {
  console.error(`\n${failures} vérification(s) en échec.`)
  process.exit(1)
}
console.log('\nLecture des invitations conforme.')
