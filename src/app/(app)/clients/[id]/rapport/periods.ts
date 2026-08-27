/**
 * Périodes du rapport. Volontairement hors du composant client : une valeur
 * exportée depuis un module « use client » est remplacée par une référence
 * proxy côté serveur, et devient inutilisable là où on en a besoin.
 */
export const PERIODS = {
  D30: { label: '30 derniers jours', days: 30 },
  D90: { label: '90 derniers jours', days: 90 },
  Y1: { label: '12 derniers mois', days: 365 },
  ALL: { label: 'Depuis le début', days: null },
} as const

export type PeriodKey = keyof typeof PERIODS

export function isPeriodKey(value: unknown): value is PeriodKey {
  return typeof value === 'string' && value in PERIODS
}

/** D'où proviennent les blocages retenus dans le rapport. */
export const SOURCES = {
  ALL: {
    label: 'Toutes origines',
    hint: 'Blocages saisis par l’équipe et blocages repérés par analyse.',
  },
  AI: {
    label: 'Issus des conversations WhatsApp',
    hint: 'Uniquement ce que l’analyse des conversations importées a fait remonter.',
  },
  MANUAL: {
    label: 'Saisis par l’équipe',
    hint: 'Uniquement les blocages ouverts manuellement dans l’outil.',
  },
} as const

export type SourceKey = keyof typeof SOURCES

export function isSourceKey(value: unknown): value is SourceKey {
  return typeof value === 'string' && value in SOURCES
}
