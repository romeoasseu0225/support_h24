/**
 * Prise de main sur un dossier : qui intervient dessus en ce moment.
 *
 * Le besoin est celui d'un jeton de présence, pas d'une attribution. Deux
 * personnes qui traitent le même dossier au même moment se contredisent devant
 * le client : l'une promet un délai que l'autre vient de démentir. La main levée
 * dit « je m'en occupe », et le nom affiché dit à qui parler avant d'intervenir.
 *
 * Ce n'est délibérément PAS un verrou de sécurité. Un administrateur peut
 * reprendre une main oubliée, et rien n'empêche physiquement de contourner —
 * l'objet est de rendre la collision visible, pas de l'interdire. Un verrou
 * strict transformerait un oubli de fin de journée en dossier inaccessible.
 *
 * Module pur : la règle se décide sur des valeurs, sans base, pour être
 * vérifiable par un script comme `cookie-policy.ts` et `invite-parse.ts`.
 */

import { roleAtLeast } from './constants'
import type { Role } from '@prisma/client'

export type Claim = {
  claimedById: string | null
  claimedAt: Date | null
}

export type Acteur = { id: string; role: Role }

export type EtatMain =
  /** Personne n'occupe le dossier : chacun peut agir et prendre la main. */
  | { etat: 'libre'; peutAgir: true; peutPrendre: true; peutRendre: false }
  /** L'acteur occupe le dossier lui-même. */
  | { etat: 'mienne'; peutAgir: true; peutPrendre: false; peutRendre: true }
  /** Quelqu'un d'autre l'occupe : lecture seule, sauf pour un administrateur. */
  | {
      etat: 'occupee'
      peutAgir: boolean
      peutPrendre: false
      peutRendre: boolean
      parId: string
    }

/**
 * Un administrateur n'est jamais bloqué.
 *
 * Sans cette exception, une main oubliée avant un congé rendrait le dossier
 * intouchable jusqu'au retour de la personne — un verrou dont personne ne
 * détient la clé est un incident, pas une protection.
 */
export function etatDeLaMain(claim: Claim, acteur: Acteur): EtatMain {
  if (!claim.claimedById) {
    return { etat: 'libre', peutAgir: true, peutPrendre: true, peutRendre: false }
  }

  if (claim.claimedById === acteur.id) {
    return { etat: 'mienne', peutAgir: true, peutPrendre: false, peutRendre: true }
  }

  const admin = roleAtLeast(acteur.role, 'ADMIN')
  return {
    etat: 'occupee',
    peutAgir: admin,
    peutPrendre: false,
    peutRendre: admin,
    parId: claim.claimedById,
  }
}

/** Raccourci pour les gardes des actions serveur. */
export function peutAgirSurDossier(claim: Claim, acteur: Acteur): boolean {
  return etatDeLaMain(claim, acteur).peutAgir
}

/**
 * Message unique, pour que tous les refus disent la même chose.
 *
 * Le nom de l'occupant y figure : « dossier verrouillé » n'aide personne, alors
 * que « Awa Traoré intervient dessus » indique à qui parler.
 */
export function refusDeMain(nomOccupant: string | null): string {
  return `${nomOccupant ?? 'Quelqu’un'} a la main sur ce dossier. Attendez qu’elle soit rendue, ou demandez à un administrateur de la reprendre.`
}
