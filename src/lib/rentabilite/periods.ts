/**
 * Découpage du temps pour la balance financière.
 *
 * Une balance se lit par exercice : une journée, une semaine, un mois, une
 * année — et toujours face à la période équivalente qui précède. Tout est
 * calculé en UTC, comme l'agrégat quotidien, pour qu'une même journée porte
 * le même nom des deux côtés.
 */

export const GRAINS = ['jour', 'semaine', 'mois', 'annee'] as const
export type Grain = (typeof GRAINS)[number]

export const GRAIN_LABELS: Record<Grain, string> = {
  jour: 'Jour',
  semaine: 'Semaine',
  mois: 'Mois',
  annee: 'Année',
}

const DAY_MS = 86_400_000

export type Period = {
  grain: Grain
  /** Début inclus. */
  from: Date
  /** Fin exclue. */
  to: Date
  /** Début de la période de comparaison (elle se termine à `from`). */
  previousFrom: Date
  /** Intitulé lisible : « Mars 2026 », « Semaine du 2 au 8 mars 2026 ». */
  label: string
  /** Intitulé de la période de comparaison. */
  previousLabel: string
  /** Vrai si la période n'est pas terminée. */
  running: boolean
  /**
   * Jours écoulés dans la période. Pour une période en cours, la comparaison
   * ne porte que sur ce nombre de jours de la période précédente — sinon un
   * mois entamé se comparerait à un mois complet.
   */
  elapsedDays: number
  /** Nombre de jours que compte la période une fois terminée. */
  totalDays: number
}

function utcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  )
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS)
}

function addMonths(date: Date, months: number): Date {
  const result = new Date(date)
  result.setUTCMonth(result.getUTCMonth() + months)
  return result
}

/** Lundi de la semaine contenant `date`. La semaine française commence lundi. */
function startOfWeek(date: Date): Date {
  const day = utcDay(date)
  // getUTCDay : 0 = dimanche. On ramène dimanche à 6 pour que lundi vaille 0.
  const offset = (day.getUTCDay() + 6) % 7
  return addDays(day, -offset)
}

function startOfMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))
}

const DATE_FMT = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

const DAY_MONTH_FMT = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})

const MONTH_FMT = new Intl.DateTimeFormat('fr-FR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function labelFor(grain: Grain, from: Date, to: Date): string {
  switch (grain) {
    case 'jour':
      return capitalize(DATE_FMT.format(from))
    case 'semaine': {
      const last = addDays(to, -1)
      // « du 2 au 8 mars 2026 » plutôt que de répéter le mois des deux côtés.
      const sameMonth = from.getUTCMonth() === last.getUTCMonth()
      return `Semaine du ${sameMonth ? from.getUTCDate() : DAY_MONTH_FMT.format(from)} au ${DATE_FMT.format(last)}`
    }
    case 'mois':
      return capitalize(MONTH_FMT.format(from))
    case 'annee':
      return String(from.getUTCFullYear())
  }
}

/**
 * Construit une période.
 *
 * `offset` recule (valeurs négatives) ou avance dans le temps : 0 est la
 * période en cours, -1 la précédente. C'est ce qui permet de feuilleter les
 * exercices sans changer de granularité.
 */
export function buildPeriod(
  grain: Grain,
  offset: number = 0,
  now: Date = new Date(),
): Period {
  const today = utcDay(now)
  let from: Date
  let to: Date
  let previousFrom: Date

  switch (grain) {
    case 'jour': {
      from = addDays(today, offset)
      to = addDays(from, 1)
      previousFrom = addDays(from, -1)
      break
    }
    case 'semaine': {
      from = addDays(startOfWeek(today), offset * 7)
      to = addDays(from, 7)
      previousFrom = addDays(from, -7)
      break
    }
    case 'mois': {
      from = addMonths(startOfMonth(today), offset)
      to = addMonths(from, 1)
      previousFrom = addMonths(from, -1)
      break
    }
    case 'annee': {
      from = new Date(Date.UTC(today.getUTCFullYear() + offset, 0, 1))
      to = new Date(Date.UTC(from.getUTCFullYear() + 1, 0, 1))
      previousFrom = new Date(Date.UTC(from.getUTCFullYear() - 1, 0, 1))
      break
    }
  }

  const running = today >= from && today < to
  const totalDays = Math.round((to.getTime() - from.getTime()) / DAY_MS)
  // Une période en cours inclut la journée d'aujourd'hui, partielle mais réelle.
  const elapsedDays = running
    ? Math.round((today.getTime() - from.getTime()) / DAY_MS) + 1
    : totalDays

  return {
    grain,
    from,
    to,
    previousFrom,
    label: labelFor(grain, from, to),
    previousLabel: labelFor(grain, previousFrom, from),
    running,
    elapsedDays,
    totalDays,
  }
}

/**
 * Fin de la fenêtre de comparaison.
 *
 * Pour une période close, c'est le début de la période courante. Pour une
 * période en cours, on s'arrête au même nombre de jours écoulés : comparer un
 * mois entamé de trois jours à un mois complet ferait conclure à un effondrement
 * tous les débuts de mois.
 */
export function previousTo(period: Period): Date {
  if (!period.running) return period.from
  return new Date(period.previousFrom.getTime() + period.elapsedDays * DAY_MS)
}

/**
 * Découpe la période en intervalles d'affichage pour la courbe.
 *
 * Une année se lit par mois, un mois par jour : la maille suit ce que l'œil
 * peut distinguer, pas la granularité de stockage.
 */
export function buckets(period: Period): { from: Date; to: Date; label: string }[] {
  const result: { from: Date; to: Date; label: string }[] = []

  if (period.grain === 'annee') {
    for (let month = 0; month < 12; month += 1) {
      const from = new Date(Date.UTC(period.from.getUTCFullYear(), month, 1))
      result.push({
        from,
        to: addMonths(from, 1),
        label: new Intl.DateTimeFormat('fr-FR', {
          month: 'short',
          timeZone: 'UTC',
        }).format(from),
      })
    }
    return result
  }

  if (period.grain === 'jour') {
    // Une seule journée : la courbe n'a rien à montrer, on la remplace par les
    // sept jours qui la précèdent pour donner un contexte.
    for (let index = 6; index >= 0; index -= 1) {
      const from = addDays(period.from, -index)
      result.push({
        from,
        to: addDays(from, 1),
        label: DAY_MONTH_FMT.format(from),
      })
    }
    return result
  }

  for (
    let cursor = period.from;
    cursor < period.to;
    cursor = addDays(cursor, 1)
  ) {
    result.push({
      from: cursor,
      to: addDays(cursor, 1),
      label: DAY_MONTH_FMT.format(cursor),
    })
  }
  return result
}

export function parseGrain(value: unknown): Grain {
  return (GRAINS as readonly string[]).includes(String(value))
    ? (value as Grain)
    : 'mois'
}

export function parseOffset(value: unknown): number {
  const offset = Number(value)
  // Borné : au-delà, on sort de l'historique repris et l'écran serait vide
  // sans que rien ne l'explique.
  return Number.isFinite(offset) ? Math.max(-36, Math.min(0, Math.trunc(offset))) : 0
}
