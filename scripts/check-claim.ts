/**
 * Vérifie la règle de prise de main.
 *
 * Elle décide qui peut écrire sur un dossier : une erreur y ouvre une porte ou
 * en ferme une, sans que rien ne le signale. Le cas le plus dangereux n'est pas
 * l'accès refusé — qui se plaint tout seul — mais l'accès accordé à tort, dont
 * personne ne s'aperçoit jamais.
 *
 * Usage : npx tsx scripts/check-claim.ts
 */
import { etatDeLaMain, peutAgirSurDossier, refusDeMain } from '../src/lib/claim'

let failures = 0

function check(label: string, passed: boolean, detail = ''): void {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

const moi = { id: 'u1', role: 'SUPPORT' as const }
const admin = { id: 'u3', role: 'ADMIN' as const }
const superAdmin = { id: 'u4', role: 'SUPER_ADMIN' as const }
const lecteur = { id: 'u5', role: 'VIEWER' as const }

const libre = { claimedById: null, claimedAt: null }
const prisParMoi = { claimedById: 'u1', claimedAt: new Date() }
const prisParAutre = { claimedById: 'u2', claimedAt: new Date() }

// ------------------------------------------------------------- Dossier libre

const l = etatDeLaMain(libre, moi)
check('Libre : état « libre »', l.etat === 'libre')
check('Libre : chacun peut agir', l.peutAgir)
check('Libre : la main peut être prise', l.peutPrendre)
check('Libre : rien à rendre', !l.peutRendre)

// --------------------------------------------------------- Main que je tiens

const m = etatDeLaMain(prisParMoi, moi)
check('Ma main : état « mienne »', m.etat === 'mienne')
check('Ma main : je peux agir', m.peutAgir)
check('Ma main : je peux la rendre', m.peutRendre)
check('Ma main : je ne la reprends pas', !m.peutPrendre)

// --------------------------------------------------- Main tenue par un autre

const o = etatDeLaMain(prisParAutre, moi)
check('Main d’un autre : état « occupee »', o.etat === 'occupee')
check('Main d’un autre : je ne peux PAS agir', !o.peutAgir)
check('Main d’un autre : je ne peux pas la prendre', !o.peutPrendre)
check('Main d’un autre : je ne peux pas la rendre', !o.peutRendre)
check(
  'Main d’un autre : l’occupant est nommé',
  o.etat === 'occupee' && o.parId === 'u2',
)

// -------------------------------------------------------- Exception encadrée

/*
 * L'administrateur passe outre. Sans cela, une main oubliée avant un congé
 * rendrait le dossier intouchable jusqu'au retour de son auteur : un verrou
 * dont personne ne détient la clé est un incident, pas une protection.
 */
const a = etatDeLaMain(prisParAutre, admin)
check('Administrateur : peut agir malgré la main d’un autre', a.peutAgir)
check('Administrateur : peut reprendre la main', a.peutRendre)

const sa = etatDeLaMain(prisParAutre, superAdmin)
check(
  'Super administrateur : traité comme un administrateur, pas par égalité de rang',
  sa.peutAgir && sa.peutRendre,
)

// Un lecteur reste un lecteur : la main libre ne lui donne aucun droit
// supplémentaire, ceux-ci sont vérifiés ailleurs par le rôle.
check(
  'Lecture seule : la règle de main ne le bloque pas de son côté',
  peutAgirSurDossier(libre, lecteur),
  'les droits de rôle sont contrôlés séparément',
)

// --------------------------------------------------------------- Cohérence

check(
  'Le raccourci suit l’état complet',
  peutAgirSurDossier(prisParAutre, moi) === etatDeLaMain(prisParAutre, moi).peutAgir &&
    peutAgirSurDossier(prisParAutre, admin) ===
      etatDeLaMain(prisParAutre, admin).peutAgir,
)

check(
  'Le refus nomme l’occupant',
  refusDeMain('Awa Traoré').includes('Awa Traoré'),
  refusDeMain('Awa Traoré'),
)
check(
  'Le refus reste lisible sans nom connu',
  refusDeMain(null).length > 20 && !refusDeMain(null).includes('null'),
)

if (failures > 0) {
  console.error(`\n${failures} vérification(s) en échec.`)
  process.exit(1)
}
console.log('\nRègle de prise de main conforme.')
