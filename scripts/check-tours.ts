/**
 * Vérifie que chaque ancre citée par une visite existe encore dans les sources.
 *
 * C'est la pièce qui empêche la fonctionnalité de pourrir. Une visite guidée se
 * dégrade en silence : on renomme un composant, l'ancre disparaît, et personne
 * ne s'en aperçoit avant qu'un nouvel arrivant lance la visite et tombe sur une
 * étape manquante. Rien n'échoue, rien n'alerte — le contenu ment, simplement.
 *
 * Ce script rend la panne bruyante au moment où elle est introduite.
 *
 * Une ancre `facultative` est traitée à part : elle a le droit d'être absente
 * du rendu — un bouton réservé à un rôle, une pagination qui n'apparaît qu'au
 * delà d'une page — mais PAS d'être absente des sources. Un `data-tour` qui
 * n'existe nulle part est une faute dans les deux cas.
 *
 * Usage : npx tsx scripts/check-tours.ts
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { VISITES } from '../src/lib/guide/tours'

const RACINE = 'src'

function fichiers(dossier: string): string[] {
  return readdirSync(dossier).flatMap((entree) => {
    const chemin = join(dossier, entree)
    if (statSync(chemin).isDirectory()) return fichiers(chemin)
    return /\.tsx?$/.test(entree) ? [chemin] : []
  })
}

/** Toutes les valeurs de `data-tour` présentes dans le code. */
function ancresDuCode(): Map<string, string> {
  const trouvees = new Map<string, string>()
  for (const fichier of fichiers(RACINE)) {
    const source = readFileSync(fichier, 'utf8')
    for (const m of source.matchAll(/data-tour="([^"]+)"/g)) {
      const valeur = m[1]!
      // Le moteur construit lui-même un sélecteur `data-tour="${...}"` : c'est
      // une expression, pas une ancre. La retenir la ferait signaler comme
      // orpheline à chaque exécution, et le script perdrait toute autorité.
      if (valeur.includes('${')) continue
      trouvees.set(valeur, fichier)
    }
  }
  return trouvees
}

let echecs = 0

function verifier(libelle: string, ok: boolean, detail = ''): void {
  if (!ok) echecs += 1
  console.log(`${ok ? '✔' : '✘'} ${libelle}${detail ? ` — ${detail}` : ''}`)
}

const ancres = ancresDuCode()
const citees = new Set<string>()

console.log(`${ancres.size} ancre(s) trouvée(s) dans ${RACINE}/\n`)

for (const visite of VISITES) {
  console.log(`— ${visite.titre} (${visite.route})`)

  verifier(
    `  identifiant « ${visite.id} » unique`,
    VISITES.filter((v) => v.id === visite.id).length === 1,
  )
  verifier(`  au moins une étape`, visite.etapes.length > 0)

  for (const etape of visite.etapes) {
    citees.add(etape.ancre)
    const fichier = ancres.get(etape.ancre)
    verifier(
      `  ancre ${etape.ancre}`,
      fichier !== undefined,
      fichier ?? 'introuvable dans les sources',
    )

    // Un texte vide passerait le typage et donnerait une bulle vide à l'écran.
    verifier(`  texte de « ${etape.titre} »`, etape.texte.trim().length > 20)
  }
  console.log('')
}

// L'inverse compte aussi : une ancre laissée dans le code sans visite qui s'en
// serve est un reste de remaniement, à retirer ou à documenter.
for (const [ancre, fichier] of ancres) {
  if (!citees.has(ancre)) {
    verifier(`ancre orpheline ${ancre}`, false, `${fichier} — citée par aucune visite`)
  }
}

// Deux visites sur la même route : la seconde serait inatteignable depuis le
// bouton d'en-tête, qui résout par l'adresse.
const parRoute = new Map<string, number>()
for (const v of VISITES) parRoute.set(v.route, (parRoute.get(v.route) ?? 0) + 1)
for (const [route, n] of parRoute) {
  verifier(`une seule visite pour ${route}`, n === 1, n > 1 ? `${n} visites` : '')
}

if (echecs > 0) {
  console.error(`\n${echecs} vérification(s) en échec.`)
  process.exit(1)
}
console.log('Toutes les ancres des visites sont en place.')
