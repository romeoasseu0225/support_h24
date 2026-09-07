/**
 * Mise en forme des nombres de la balance.
 *
 * Conventions comptables, pas conventions de tableau de bord : les montants
 * sont donnés en entier — une balance qui arrondit à « 3,2 M » n'est plus une
 * balance — et les nombres négatifs s'écrivent entre parenthèses. C'est ainsi
 * qu'on les lit dans un compte de résultat, et cela évite qu'un signe moins
 * passe inaperçu en fin de colonne.
 */

const FULL = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })

const COMPACT = new Intl.NumberFormat('fr-FR', {
  notation: 'compact',
  maximumFractionDigits: 1,
})

/** Montant exact, sans devise : la colonne porte l'unité une seule fois. */
export function amount(value: number): string {
  return FULL.format(Math.round(value))
}

/**
 * Écriture comptable : les négatifs entre parenthèses, sans signe moins.
 * `(1 042 442)` se repère de loin, `-1 042 442` se confond avec ses voisins.
 */
export function accounting(value: number): string {
  const rounded = Math.round(value)
  if (rounded === 0) return '—'
  return rounded < 0 ? `(${FULL.format(-rounded)})` : FULL.format(rounded)
}

/** Montant abrégé, réservé aux intitulés et aux phrases. */
export function money(value: number): string {
  const rounded = Math.round(value)
  if (rounded === 0) return '0 F'
  const body =
    Math.abs(rounded) < 10_000 ? FULL.format(rounded) : COMPACT.format(rounded)
  return `${body} F`
}

export function moneyFull(value: number): string {
  return `${FULL.format(Math.round(value))} FCFA`
}

export function count(value: number): string {
  return FULL.format(Math.round(value))
}

/** Pourcentage déjà exprimé en points (12,4 pour 12,4 %). */
export function percent(value: number, digits = 1): string {
  return `${value.toFixed(digits).replace('.', ',')} %`
}

/** Points de marge — un écart entre deux taux, jamais un pourcentage. */
export function pts(value: number): string {
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1).replace('.', ',')} pt`
}

/**
 * Variation en proportion (0,12 pour +12 %).
 *
 * Au-delà d'un triplement le pourcentage cesse d'informer : on bascule sur un
 * multiple, qui se comprend d'un coup.
 */
export function variation(value: number | null): string {
  if (value === null) return '—'
  if (value >= 3) return `×${(value + 1).toFixed(1).replace('.', ',')}`
  const percentage = Math.round(value * 100)
  return `${percentage > 0 ? '+' : percentage < 0 ? '−' : ''}${Math.abs(percentage)} %`
}

/** Abrège un nom trop long sans couper un mot en deux quand c'est évitable. */
export function shortName(name: string, max = 30): string {
  const clean = name.trim().replace(/\s+/g, ' ')
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max)
  const space = cut.lastIndexOf(' ')
  return `${space > max * 0.6 ? cut.slice(0, space) : cut}…`
}
