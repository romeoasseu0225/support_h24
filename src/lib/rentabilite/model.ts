import type { MerchantFinancials } from '@/lib/bpay/revenue'

/**
 * Modèle de rentabilité — volontairement pur et sans entrée/sortie.
 *
 * Le serveur lit les chiffres, ce module les interprète. Aucune dépendance à
 * Node ni à Prisma : le tableau de bord le rejoue tel quel dans le navigateur
 * à chaque fois qu'on bouge une hypothèse de coût, sans aller-retour réseau et
 * sans qu'un second calcul, écrit ailleurs, puisse diverger du premier.
 */

// ------------------------------------------------------------- Hypothèses

export type CostAssumptions = {
  /** Coût d'une unité d'effort support, en FCFA. */
  supportUnitCost: number
  /**
   * Taux fournisseur retenu quand aucun relevé ne le donne, en points.
   * `provider_balance_snapshots` ne couvre que deux agrégateurs sur douze.
   */
  defaultProviderRate: number
}

export const DEFAULT_ASSUMPTIONS: CostAssumptions = {
  // Ordre de grandeur d'une demi-heure de support chargée. C'est une hypothèse,
  // pas une mesure : elle est affichée et réglable dans l'écran.
  supportUnitCost: 5_000,
  // Médiane des taux fournisseurs relevés (intouch 1,2/1,0 · pixel 1,5/1,5).
  defaultProviderRate: 1.5,
}

/**
 * Effort de support, en unités. Une unité vaut grossièrement une demi-heure.
 * Ces poids traduisent un ordre de grandeur observé, pas une comptabilité
 * analytique : ils servent à comparer des dossiers entre eux, pas à facturer.
 */
export const EFFORT_UNITS = {
  /** Un échange tenu, préparé et consigné. */
  contact: 1,
  /** Un blocage : qualification, allers-retours, vérification de la correction. */
  blocker: 4,
  /** Une relance à traiter. */
  task: 1,
  /** Une alerte à lire et qualifier. */
  alert: 0.5,
} as const

// ------------------------------------------------------------ Charge support

export type SupportLoad = {
  merchantId: number
  clientId: string
  clientName: string
  stage: string
  ownerName: string | null
  satisfaction: string | null
  contacts: number
  blockers: number
  openBlockers: number
  tasks: number
  alerts: number
  lastContactAt: string | null
}

export function supportUnits(load: SupportLoad | null): number {
  if (!load) return 0
  return (
    load.contacts * EFFORT_UNITS.contact +
    load.blockers * EFFORT_UNITS.blocker +
    load.tasks * EFFORT_UNITS.task +
    load.alerts * EFFORT_UNITS.alert
  )
}

// ------------------------------------------------------------------ Causes

export type CauseCode =
  | 'MARGE_NEGATIVE'
  | 'MARGE_ECRASEE'
  | 'ECHECS'
  | 'TARIF_SOUS_MEDIANE'
  | 'GRATUITE'
  | 'PANIER_FAIBLE'
  | 'VOLUME_INSUFFISANT'
  | 'DECLIN'
  | 'DORMANT'
  | 'GELE'
  | 'SUPPORT_LOURD'
  | 'INTEGRATION_INACHEVEE'
  | 'CALLBACK_ABSENT'

export type CauseSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW'

export type Cause = {
  code: CauseCode
  label: string
  severity: CauseSeverity
  /** Le constat chiffré, tel qu'il sera lu. */
  detail: string
  /** Ce que la correction rapporterait sur la période, en FCFA. Null si non chiffrable. */
  impact: number | null
  /** Ce qu'il y a à faire, formulé pour être exécutable. */
  action: string
}

export const CAUSE_LABELS: Record<CauseCode, string> = {
  MARGE_NEGATIVE: 'Marge négative',
  MARGE_ECRASEE: 'Marge écrasée par le fournisseur',
  ECHECS: 'Taux d’échec',
  TARIF_SOUS_MEDIANE: 'Tarification sous la médiane',
  GRATUITE: 'Transactions non facturées',
  PANIER_FAIBLE: 'Panier moyen faible',
  VOLUME_INSUFFISANT: 'Volume insuffisant',
  DECLIN: 'Activité en recul',
  DORMANT: 'Compte dormant',
  GELE: 'Compte gelé ou service coupé',
  SUPPORT_LOURD: 'Coût de support disproportionné',
  INTEGRATION_INACHEVEE: 'Intégration inachevée',
  CALLBACK_ABSENT: 'URL de callback absente',
}

const SEVERITY_RANK: Record<CauseSeverity, number> = {
  CRITICAL: 3,
  HIGH: 2,
  MEDIUM: 1,
  LOW: 0,
}

// ------------------------------------------------------------------- Seuils

/** En deçà, les ratios d'un marchand ne veulent statistiquement rien dire. */
const MIN_SIGNIFICANT_SUCCESSES = 30

/** Marge unitaire, en points, sous laquelle le tarif ne couvre plus le fournisseur. */
const THIN_MARGIN_POINTS = 0.3

/** Écart au taux d'échec médian, en points, à partir duquel on le signale. */
const FAILURE_GAP_POINTS = 15

/** Recul des commissions, en proportion, à partir duquel on parle de déclin. */
const DECLINE_RATIO = 0.3

/** Jours sans transaction au-delà desquels un compte est dit dormant. */
const DORMANT_DAYS = 14

/** Part de la marge brute absorbée par le support au-delà de laquelle on alerte. */
const SUPPORT_HEAVY_RATIO = 0.5

/** Commissions minimales sur la période précédente pour qu'une tendance ait un sens. */
const TREND_FLOOR = 1_000

// --------------------------------------------------------------- Marchand noté

export type MerchantScore = {
  merchantId: number
  name: string
  country: string | null
  frozen: boolean
  serviceActive: boolean
  callbackUrl: string | null
  lastTransactionAt: string | null

  transactions: number
  successes: number
  failures: number
  pending: number

  volume: number
  /** Commissions prélevées sur les transactions abouties. */
  commission: number
  /** Ce que BPay a reversé à ses agrégateurs. */
  providerCost: number
  /** Commissions moins coût agrégateur. */
  grossMargin: number
  supportUnits: number
  supportCost: number
  /** Marge brute moins coût de support : le classement se fait là-dessus. */
  netMargin: number

  /** Taux facturé au marchand, en points. */
  effectiveRate: number
  /** Taux reversé au fournisseur, en points. */
  providerRate: number
  /** Écart entre les deux, en points : la marge unitaire. */
  marginPoints: number
  successRate: number
  avgTicket: number
  /** Commission perdue sur les transactions échouées. */
  commissionLost: number
  /** Marge perdue sur les transactions échouées. */
  marginLost: number
  /** Variation des commissions face à la période précédente, en proportion. */
  trend: number | null
  /** Commissions de la période précédente — sert les colonnes de comparaison. */
  previousCommission: number
  /** Marge brute de la période précédente, aux mêmes hypothèses de coût. */
  previousGrossMargin: number
  /** Part du volume dont le taux fournisseur est réellement relevé. */
  costCoverage: number
  /** Part des commissions du portefeuille. */
  share: number
  /** Transactions abouties facturées à un taux nul. */
  zeroRateSuccesses: number

  daily: MerchantFinancials['daily']
  mix: MerchantFinancials['mix']
  support: SupportLoad | null
  causes: Cause[]
  /** 1 = le plus rentable. */
  rank: number
}

export type Portfolio = {
  /** Intitulé de la période observée, tel qu'il s'affiche en tête de balance. */
  periodLabel: string
  assumptions: CostAssumptions
  merchants: MerchantScore[]
  totals: {
    volume: number
    commission: number
    providerCost: number
    grossMargin: number
    supportCost: number
    netMargin: number
    transactions: number
    successes: number
    failures: number
    commissionLost: number
    marginLost: number
  }
  medians: {
    effectiveRate: number
    marginPoints: number
    successRate: number
    avgTicket: number
  }
  /** Part des commissions concentrée sur les trois premiers marchands. */
  top3Share: number
  /** Part du volume dont le taux fournisseur est relevé, tout le portefeuille. */
  costCoverage: number
  /** Nombre de marchands dont la marge nette est négative. */
  lossMakers: number
  /** Marchands ayant produit au moins une transaction sur la période. */
  activeCount: number
}

// ------------------------------------------------------------------ Utilitaires

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[middle - 1]! + sorted[middle]!) / 2
    : sorted[middle]!
}

function ratio(numerator: number, denominator: number): number {
  return denominator > 0 ? numerator / denominator : 0
}

function points(numerator: number, denominator: number): number {
  return Math.round(ratio(numerator, denominator) * 1000) / 10
}

function daysSince(date: string | null, now: number): number | null {
  if (!date) return null
  return Math.floor((now - new Date(date).getTime()) / 86_400_000)
}

// -------------------------------------------------------------------- Calcul

type Intermediate = Omit<MerchantScore, 'causes' | 'rank' | 'share'>

function measure(
  merchant: MerchantFinancials,
  load: SupportLoad | null,
  assumptions: CostAssumptions,
): Intermediate {
  const { current, previous } = merchant

  const providerCost =
    current.providerCostKnown +
    (current.volumeUnknownCost * assumptions.defaultProviderRate) / 100

  const grossMargin = current.commission - providerCost
  const units = supportUnits(load)
  const supportCost = units * assumptions.supportUnitCost

  const effectiveRate = points(current.commission, current.volume)
  const providerRate = points(providerCost, current.volume)

  return {
    merchantId: merchant.merchantId,
    name: merchant.name,
    country: merchant.country,
    frozen: merchant.frozen,
    serviceActive: merchant.serviceActive,
    callbackUrl: merchant.callbackUrl,
    lastTransactionAt: merchant.lastTransactionAt
      ? new Date(merchant.lastTransactionAt).toISOString()
      : null,

    transactions: current.transactions,
    successes: current.successes,
    failures: current.failures,
    pending: current.pending,

    volume: current.volume,
    commission: current.commission,
    providerCost: Math.round(providerCost),
    grossMargin: Math.round(grossMargin),
    supportUnits: units,
    supportCost,
    netMargin: Math.round(grossMargin - supportCost),

    effectiveRate,
    providerRate,
    marginPoints: Math.round((effectiveRate - providerRate) * 10) / 10,
    successRate: points(
      current.successes,
      current.successes + current.failures,
    ),
    avgTicket: Math.round(ratio(current.volume, current.successes)),
    commissionLost: current.commissionLost,
    marginLost: Math.round(
      current.commissionLost * ratio(grossMargin, current.commission),
    ),
    // Une tendance a besoin d'une base comparable. Sans plancher, un marchand
    // passé de six francs à cent mille afficherait « +2 670 850 % » — un
    // nombre exact, et une information nulle.
    trend:
      previous.commission >= TREND_FLOOR
        ? (current.commission - previous.commission) / previous.commission
        : null,
    previousCommission: previous.commission,
    // La période précédente est valorisée avec les mêmes hypothèses que la
    // courante : comparer deux marges calculées à des taux différents ne
    // dirait rien de l'activité, seulement du réglage.
    previousGrossMargin: Math.round(
      previous.commission -
        (previous.providerCostKnown +
          (previous.volumeUnknownCost * assumptions.defaultProviderRate) / 100),
    ),
    costCoverage:
      current.volume > 0
        ? (current.volume - current.volumeUnknownCost) / current.volume
        : 1,

    daily: merchant.daily,
    mix: merchant.mix,
    support: load,
    zeroRateSuccesses: merchant.zeroRateSuccesses,
  }
}

/**
 * Diagnostic d'un marchand, comparé au reste du portefeuille.
 *
 * Les causes sont cumulables et ordonnées par ce qu'elles coûtent, pas par
 * leur gravité nominale : un taux d'échec de 60 % sur un marchand qui fait
 * trois transactions par jour n'est pas le premier chantier de la semaine.
 */
export function diagnose(
  m: Intermediate,
  medians: Portfolio['medians'],
  now: number,
): Cause[] {
  const causes: Cause[] = []
  const significant = m.successes >= MIN_SIGNIFICANT_SUCCESSES
  const idle = daysSince(m.lastTransactionAt, now)

  // Seul `freezes` est retenu comme signe de gel. `service_status` en a l'air
  // mais ne l'est pas : sur la base réelle, les vingt-cinq marchands qui
  // produisent du trafic sont tous à 0, et aucun compte à 1 n'a la moindre
  // transaction. S'y fier signalait tout le portefeuille comme coupé.
  if (m.frozen) {
    causes.push({
      code: 'GELE',
      label: CAUSE_LABELS.GELE,
      severity: m.transactions > 0 ? 'HIGH' : 'MEDIUM',
      detail:
        m.transactions > 0
          ? `Compte gelé, et pourtant ${m.transactions.toLocaleString('fr-FR')} transactions sur la période.`
          : 'Compte gelé dans la base métier.',
      impact: null,
      action:
        'Confirmer que le gel est voulu ; sinon le lever, aucune commission ne rentre pendant ce temps.',
    })
  }

  if (m.transactions === 0) {
    causes.push({
      code: 'DORMANT',
      label: CAUSE_LABELS.DORMANT,
      severity: 'MEDIUM',
      detail: 'Aucune transaction sur la période.',
      impact: null,
      action:
        'Vérifier si l’intégration a été abandonnée ou si le compte a été remplacé par un autre.',
    })
    return causes
  }

  if (idle !== null && idle >= DORMANT_DAYS) {
    causes.push({
      code: 'DORMANT',
      label: CAUSE_LABELS.DORMANT,
      severity: idle >= DORMANT_DAYS * 2 ? 'HIGH' : 'MEDIUM',
      detail: `Dernière transaction il y a ${idle} jours.`,
      impact: null,
      action: 'Reprendre contact avant que le compte ne soit définitivement inactif.',
    })
  }

  if (m.grossMargin < 0) {
    causes.push({
      code: 'MARGE_NEGATIVE',
      label: CAUSE_LABELS.MARGE_NEGATIVE,
      severity: 'CRITICAL',
      detail: `Le fournisseur coûte plus cher que ce qui est facturé : ${m.effectiveRate} % encaissés contre ${m.providerRate} % reversés.`,
      impact: Math.abs(m.grossMargin),
      action:
        'Renégocier le tarif du marchand ou router son trafic vers un agrégateur moins cher. Chaque transaction supplémentaire creuse la perte.',
    })
  } else if (m.volume > 0 && m.marginPoints <= THIN_MARGIN_POINTS) {
    // Ce qu'un alignement sur la marge unitaire médiane rapporterait.
    const gain = Math.round(
      (m.volume * (medians.marginPoints - m.marginPoints)) / 100,
    )
    causes.push({
      code: 'MARGE_ECRASEE',
      label: CAUSE_LABELS.MARGE_ECRASEE,
      severity: 'HIGH',
      detail: `${m.marginPoints} point de marge seulement : ${m.effectiveRate} % facturés, ${m.providerRate} % reversés au fournisseur.`,
      impact: gain > 0 ? gain : null,
      action:
        'Le volume ne compensera pas : c’est le tarif ou le fournisseur qu’il faut changer.',
    })
  }

  // Comparaison au portefeuille, pas à un absolu : sur du mobile money, un
  // taux d'échec élevé peut être la normale d'un pays ou d'un opérateur.
  const successGap = Math.round((medians.successRate - m.successRate) * 10) / 10
  if (significant && successGap >= FAILURE_GAP_POINTS) {
    causes.push({
      code: 'ECHECS',
      label: CAUSE_LABELS.ECHECS,
      severity: successGap >= 30 ? 'CRITICAL' : 'HIGH',
      // Le montant est un plafond, pas une prévision : il suppose que toutes
      // les transactions échouées auraient abouti. Le dire évite de le lire
      // comme une somme à récupérer.
      detail: `${m.successRate} % de réussite contre ${medians.successRate} % pour le portefeuille — ${m.failures.toLocaleString('fr-FR')} transactions perdues, au plus ${m.marginLost.toLocaleString('fr-FR')} FCFA de marge si toutes aboutissaient.`,
      impact: m.marginLost > 0 ? m.marginLost : null,
      action:
        'Identifier le mode de paiement en cause dans la répartition par fournisseur, puis traiter avec l’opérateur concerné.',
    })
  }

  if (significant && m.effectiveRate > 0 && medians.effectiveRate - m.effectiveRate >= 0.5) {
    const gain = Math.round(
      (m.volume * (medians.effectiveRate - m.effectiveRate)) / 100,
    )
    causes.push({
      code: 'TARIF_SOUS_MEDIANE',
      label: CAUSE_LABELS.TARIF_SOUS_MEDIANE,
      severity: 'MEDIUM',
      detail: `Facturé ${m.effectiveRate} % quand la médiane du portefeuille est à ${medians.effectiveRate} %.`,
      impact: gain > 0 ? gain : null,
      action:
        'Vérifier que ce tarif reste justifié : volume promis tenu, engagement de départ toujours d’actualité.',
    })
  }

  // Une transaction facturée à 0 % coûte pourtant son taux fournisseur : elle
  // ne fait pas que ne rien rapporter, elle retire de la marge.
  const freeShare = ratio(m.zeroRateSuccesses, m.successes)
  if (m.zeroRateSuccesses > 0 && freeShare >= 0.05) {
    const lost = Math.round(
      m.zeroRateSuccesses * m.avgTicket * (medians.effectiveRate / 100),
    )
    causes.push({
      code: 'GRATUITE',
      label: CAUSE_LABELS.GRATUITE,
      severity: freeShare >= 0.3 ? 'HIGH' : 'MEDIUM',
      detail: `${m.zeroRateSuccesses.toLocaleString('fr-FR')} transactions abouties facturées à 0 %, soit ${Math.round(freeShare * 100)} % des encaissements.`,
      impact: lost > 0 ? lost : null,
      action:
        'Vérifier la grille tarifaire du compte : une exonération à durée limitée qui n’a jamais été refermée est le cas le plus fréquent.',
    })
  }

  if (significant && medians.avgTicket > 0 && m.avgTicket < medians.avgTicket / 3) {
    causes.push({
      code: 'PANIER_FAIBLE',
      label: CAUSE_LABELS.PANIER_FAIBLE,
      severity: 'LOW',
      detail: `Panier moyen de ${m.avgTicket.toLocaleString('fr-FR')} FCFA contre ${medians.avgTicket.toLocaleString('fr-FR')} au milieu du portefeuille.`,
      impact: null,
      action:
        'Chaque transaction coûte autant à traiter quel que soit son montant : la commission au pourcentage suit mal ce profil.',
    })
  }

  if (m.transactions > 0 && m.successes < MIN_SIGNIFICANT_SUCCESSES) {
    causes.push({
      code: 'VOLUME_INSUFFISANT',
      label: CAUSE_LABELS.VOLUME_INSUFFISANT,
      severity: 'MEDIUM',
      detail: `${m.successes} transaction${m.successes > 1 ? 's' : ''} aboutie${m.successes > 1 ? 's' : ''} sur la période — trop peu pour couvrir le moindre suivi.`,
      impact: null,
      action:
        'Décider : relancer l’intégration pour faire venir le volume, ou cesser d’y consacrer du support.',
    })
  }

  if (m.trend !== null && m.trend <= -DECLINE_RATIO) {
    causes.push({
      code: 'DECLIN',
      label: CAUSE_LABELS.DECLIN,
      severity: m.trend <= -0.6 ? 'HIGH' : 'MEDIUM',
      detail: `Commissions en recul de ${Math.abs(Math.round(m.trend * 100))} % face à la période précédente.`,
      impact: null,
      action:
        'Comprendre le recul pendant qu’il est réversible : concurrent, saisonnalité, ou incident non remonté.',
    })
  }

  if (m.supportCost > 0 && m.supportCost > m.grossMargin * SUPPORT_HEAVY_RATIO) {
    const load = m.support
    causes.push({
      code: 'SUPPORT_LOURD',
      label: CAUSE_LABELS.SUPPORT_LOURD,
      severity: m.supportCost > m.grossMargin ? 'HIGH' : 'MEDIUM',
      detail: load
        ? `${load.contacts} échange${load.contacts > 1 ? 's' : ''}, ${load.blockers} blocage${load.blockers > 1 ? 's' : ''}, ${load.tasks} relance${load.tasks > 1 ? 's' : ''} — soit ${Math.round(m.supportUnits)} unités d’effort pour ${m.grossMargin.toLocaleString('fr-FR')} FCFA de marge.`
        : `${Math.round(m.supportUnits)} unités d’effort consommées.`,
      impact: m.supportCost,
      action:
        'Traiter la cause récurrente des sollicitations plutôt que de les absorber une par une.',
    })
  }

  if (m.support && m.support.stage !== 'PRODUCTION' && m.transactions > 0) {
    causes.push({
      code: 'INTEGRATION_INACHEVEE',
      label: CAUSE_LABELS.INTEGRATION_INACHEVEE,
      severity: 'LOW',
      detail: `Le dossier est encore à l’étape « ${m.support.stage} » alors que des transactions passent déjà.`,
      impact: null,
      action:
        'Remettre le dossier à jour : une étape fausse fausse aussi les délais de relance.',
    })
  }

  if (!m.callbackUrl && m.transactions > 0) {
    causes.push({
      code: 'CALLBACK_ABSENT',
      label: CAUSE_LABELS.CALLBACK_ABSENT,
      severity: 'MEDIUM',
      detail: 'Aucune URL de callback alors que des transactions arrivent.',
      impact: null,
      action:
        'Sans notification, le marchand ne voit pas ses encaissements — c’est la première source de réclamations.',
    })
  }

  // Gravité d'abord, montant ensuite. Une marge négative se corrige avant une
  // tarification basse même quand la seconde chiffre plus haut : l'une saigne
  // à chaque transaction, l'autre est un manque à gagner. Le volume, lui, est
  // déjà filtré en amont par le seuil de significativité.
  return causes.sort(
    (a, b) =>
      SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
      (b.impact ?? 0) - (a.impact ?? 0),
  )
}

/**
 * Assemble le portefeuille : mesure chaque marchand, en tire les médianes,
 * puis diagnostique chacun face à ces médianes. Les médianes se calculent sur
 * les seuls marchands significatifs, sinon une dizaine de comptes de test
 * tireraient toutes les références vers le bas.
 */
export function buildPortfolio(
  financials: MerchantFinancials[],
  loads: SupportLoad[],
  periodLabel: string,
  assumptions: CostAssumptions = DEFAULT_ASSUMPTIONS,
  now: number = Date.now(),
): Portfolio {
  const loadByMerchant = new Map(loads.map((load) => [load.merchantId, load]))

  const measured = financials.map((merchant) =>
    measure(merchant, loadByMerchant.get(merchant.merchantId) ?? null, assumptions),
  )

  const significant = measured.filter(
    (m) => m.successes >= MIN_SIGNIFICANT_SUCCESSES,
  )
  const reference = significant.length >= 3 ? significant : measured.filter((m) => m.successes > 0)

  const medians: Portfolio['medians'] = {
    effectiveRate: Math.round(median(reference.map((m) => m.effectiveRate)) * 10) / 10,
    marginPoints: Math.round(median(reference.map((m) => m.marginPoints)) * 10) / 10,
    successRate: Math.round(median(reference.map((m) => m.successRate)) * 10) / 10,
    avgTicket: Math.round(median(reference.map((m) => m.avgTicket))),
  }

  const totalCommission = measured.reduce((sum, m) => sum + m.commission, 0)

  const scored: MerchantScore[] = measured
    .map((m) => ({
      ...m,
      share: totalCommission > 0 ? m.commission / totalCommission : 0,
      causes: diagnose(m, medians, now),
      rank: 0,
    }))
    // Le classement se fait sur la marge nette : c'est la seule grandeur qui
    // répond à « ce dossier vaut-il ce qu'il coûte ».
    .sort((a, b) => b.netMargin - a.netMargin || b.commission - a.commission)
    .map((m, index) => ({ ...m, rank: index + 1 }))

  const totals = measured.reduce(
    (acc, m) => ({
      volume: acc.volume + m.volume,
      commission: acc.commission + m.commission,
      providerCost: acc.providerCost + m.providerCost,
      grossMargin: acc.grossMargin + m.grossMargin,
      supportCost: acc.supportCost + m.supportCost,
      netMargin: acc.netMargin + m.netMargin,
      transactions: acc.transactions + m.transactions,
      successes: acc.successes + m.successes,
      failures: acc.failures + m.failures,
      commissionLost: acc.commissionLost + m.commissionLost,
      marginLost: acc.marginLost + m.marginLost,
    }),
    {
      volume: 0,
      commission: 0,
      providerCost: 0,
      grossMargin: 0,
      supportCost: 0,
      netMargin: 0,
      transactions: 0,
      successes: 0,
      failures: 0,
      commissionLost: 0,
      marginLost: 0,
    },
  )

  const top3 = scored
    .map((m) => m.commission)
    .sort((a, b) => b - a)
    .slice(0, 3)
    .reduce((sum, value) => sum + value, 0)

  const knownVolume = measured.reduce(
    (sum, m) => sum + m.volume * m.costCoverage,
    0,
  )

  return {
    periodLabel,
    assumptions,
    merchants: scored,
    totals,
    medians,
    top3Share: totals.commission > 0 ? top3 / totals.commission : 0,
    costCoverage: totals.volume > 0 ? knownVolume / totals.volume : 1,
    lossMakers: scored.filter((m) => m.netMargin < 0 && m.transactions > 0).length,
    activeCount: scored.filter((m) => m.transactions > 0).length,
  }
}
