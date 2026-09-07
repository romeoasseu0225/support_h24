import { db } from '@/lib/db'
import {
  emptyTotals,
  listMerchantRows,
  loadProviderRates,
  rateFor,
  type MerchantFinancials,
  type MixRow,
  type PeriodTotals,
  type ProviderRate,
} from '@/lib/bpay/revenue'
import { dailyCoverage, refreshRecentDays } from '@/lib/bpay/aggregate'
import { buckets, previousTo, type Period } from './periods'
import type { SupportLoad } from './model'

/**
 * Assemble les deux moitiés de la rentabilité.
 *
 * Le produit vient de l'agrégat quotidien recopié de `bpay_bd` : ce que chaque
 * marchand rapporte. Le coût vient de cette application : ce que chaque dossier
 * consomme en support. Aucune des deux bases ne connaît l'autre — c'est le
 * rapprochement qui donne la réponse, et c'est la seule chose que ni un tableau
 * SQL ni la console métier ne produisent seuls.
 */

export type RentabiliteData = {
  period: Period
  merchants: MerchantFinancials[]
  loads: SupportLoad[]
  providerRates: ProviderRate[]
  unpricedProviders: string[]
  /** Jour le plus ancien repris dans l'agrégat local. */
  coverageFrom: Date | null
  coverageTo: Date | null
  computedAt: Date
  /** Vrai quand les derniers jours viennent d'être resynchronisés. */
  refreshed: boolean
  ms: number
}

// ------------------------------------------------------- Charge de support

type Counts = Map<string, number>

function toCounts(
  rows: { clientId: string | null; _count: { _all: number } }[],
): Counts {
  const counts: Counts = new Map()
  for (const row of rows) {
    if (row.clientId) counts.set(row.clientId, row._count._all)
  }
  return counts
}

/**
 * Charge de support par compte marchand, sur la période observée.
 *
 * Une entreprise a souvent plusieurs comptes marchands — un par pays — pour un
 * seul dossier de suivi. Compter la charge entière du dossier sur chacun la
 * multiplierait par le nombre de comptes. Elle est donc répartie au prorata des
 * transactions : le compte qui produit le trafic produit aussi les
 * sollicitations.
 */
async function readSupportLoads(
  from: Date,
  to: Date,
  transactionsByMerchant: Map<number, number>,
): Promise<SupportLoad[]> {
  const links = await db.clientMerchant.findMany({
    select: {
      merchantId: true,
      client: {
        select: {
          id: true,
          name: true,
          stage: true,
          satisfaction: true,
          lastContactAt: true,
          owner: { select: { name: true } },
        },
      },
    },
  })

  if (links.length === 0) return []

  const clientIds = [...new Set(links.map((link) => link.client.id))]
  const scope = { clientId: { in: clientIds } }
  const window = { gte: from, lt: to }

  const [contacts, blockers, openBlockers, tasks, alerts] = await Promise.all([
    db.contact.groupBy({
      by: ['clientId'],
      where: { ...scope, occurredAt: window },
      _count: { _all: true },
    }),
    db.blocker.groupBy({
      by: ['clientId'],
      where: { ...scope, openedAt: window },
      _count: { _all: true },
    }),
    db.blocker.groupBy({
      by: ['clientId'],
      where: { ...scope, status: { not: 'RESOLVED' } },
      _count: { _all: true },
    }),
    db.followUpTask.groupBy({
      by: ['clientId'],
      where: { ...scope, createdAt: window },
      _count: { _all: true },
    }),
    db.proactiveAlert.groupBy({
      by: ['clientId'],
      where: { ...scope, detectedOn: window },
      _count: { _all: true },
    }),
  ])

  const byClient = {
    contacts: toCounts(contacts),
    blockers: toCounts(blockers),
    openBlockers: toCounts(openBlockers),
    tasks: toCounts(tasks),
    alerts: toCounts(alerts),
  }

  const totalByClient = new Map<string, number>()
  const accountsByClient = new Map<string, number>()
  for (const link of links) {
    const volume = transactionsByMerchant.get(link.merchantId) ?? 0
    const id = link.client.id
    totalByClient.set(id, (totalByClient.get(id) ?? 0) + volume)
    accountsByClient.set(id, (accountsByClient.get(id) ?? 0) + 1)
  }

  return links.map((link) => {
    const clientId = link.client.id
    const clientTotal = totalByClient.get(clientId) ?? 0
    // Sans trafic sur le dossier, aucun prorata n'est possible : on partage à
    // parts égales plutôt que d'attribuer la charge au premier compte venu.
    const weight =
      clientTotal > 0
        ? (transactionsByMerchant.get(link.merchantId) ?? 0) / clientTotal
        : 1 / (accountsByClient.get(clientId) ?? 1)

    const spread = (counts: Counts) =>
      Math.round((counts.get(clientId) ?? 0) * weight * 100) / 100

    return {
      merchantId: link.merchantId,
      clientId,
      clientName: link.client.name,
      stage: link.client.stage,
      ownerName: link.client.owner?.name ?? null,
      satisfaction: link.client.satisfaction,
      contacts: spread(byClient.contacts),
      blockers: spread(byClient.blockers),
      openBlockers: spread(byClient.openBlockers),
      tasks: spread(byClient.tasks),
      alerts: spread(byClient.alerts),
      lastContactAt: link.client.lastContactAt?.toISOString() ?? null,
    }
  })
}

// ------------------------------------------------------------ Agrégat local

type Grouped = {
  merchantId: number
  provider: string
  type: string
  transactions: number
  successes: number
  failures: number
  pending: number
  volume: number
  commission: number
  commissionLost: number
  zeroRateSuccesses: number
}

async function readGrouped(from: Date, to: Date): Promise<Grouped[]> {
  const rows = await db.merchantDaily.groupBy({
    by: ['merchantId', 'provider', 'type'],
    where: { day: { gte: from, lt: to } },
    _sum: {
      transactions: true,
      successes: true,
      failures: true,
      pending: true,
      volume: true,
      commission: true,
      commissionLost: true,
      zeroRateSuccesses: true,
    },
  })

  return rows.map((row) => ({
    merchantId: row.merchantId,
    provider: row.provider,
    type: row.type,
    transactions: row._sum.transactions ?? 0,
    successes: row._sum.successes ?? 0,
    failures: row._sum.failures ?? 0,
    pending: row._sum.pending ?? 0,
    volume: row._sum.volume ?? 0,
    commission: row._sum.commission ?? 0,
    commissionLost: row._sum.commissionLost ?? 0,
    zeroRateSuccesses: row._sum.zeroRateSuccesses ?? 0,
  }))
}

/** Applique les taux fournisseurs et replie les lignes en totaux de période. */
function fold(
  rows: Grouped[],
  rateByProvider: Map<string, ProviderRate>,
  unpriced: Set<string>,
): Map<number, PeriodTotals> {
  const totals = new Map<number, PeriodTotals>()

  for (const row of rows) {
    let entry = totals.get(row.merchantId)
    if (!entry) {
      entry = emptyTotals()
      totals.set(row.merchantId, entry)
    }

    entry.transactions += row.transactions
    entry.successes += row.successes
    entry.failures += row.failures
    entry.pending += row.pending
    entry.volume += row.volume
    entry.commission += row.commission
    entry.commissionLost += row.commissionLost

    const rate = rateByProvider.get(row.provider)
    if (rate) {
      entry.providerCostKnown += (row.volume * rateFor(rate, row.type)) / 100
    } else {
      entry.volumeUnknownCost += row.volume
      if (row.volume > 0) unpriced.add(row.provider)
    }
  }

  return totals
}

function round(value: number): number {
  return Math.round(value)
}

function roundTotals(totals: PeriodTotals): PeriodTotals {
  return {
    ...totals,
    volume: round(totals.volume),
    commission: round(totals.commission),
    providerCostKnown: round(totals.providerCostKnown),
    volumeUnknownCost: round(totals.volumeUnknownCost),
    commissionLost: round(totals.commissionLost),
  }
}

// --------------------------------------------------------------- Chargement

/**
 * Charge la balance d'une période.
 *
 * Les journées closes sont relues depuis l'agrégat local, en quelques
 * millisecondes. Seuls les deux derniers jours sont resynchronisés depuis la
 * base métier, et uniquement quand la période observée les contient — feuilleter
 * un mois de l'an dernier ne déclenche aucune lecture de la production.
 */
export async function loadRentabilite(
  period: Period,
): Promise<RentabiliteData> {
  const started = Date.now()
  const today = new Date()
  const touchesToday = period.to > today && period.from <= today

  let refreshed = false
  if (touchesToday) {
    try {
      await refreshRecentDays()
      refreshed = true
    } catch {
      // La base métier peut être indisponible ou saturée : la balance reste
      // lisible avec l'agrégat déjà en place, simplement un peu en retard.
    }
  }

  const prevTo = previousTo(period)

  const [merchantRows, providerRates, currentRows, previousRows, coverage] =
    await Promise.all([
      listMerchantRows().catch(() => []),
      loadProviderRates().catch(() => []),
      readGrouped(period.from, period.to),
      readGrouped(period.previousFrom, prevTo),
      dailyCoverage(),
    ])

  const rateByProvider = new Map(
    providerRates.map((rate) => [rate.identifier, rate]),
  )
  const unpriced = new Set<string>()

  const currentTotals = fold(currentRows, rateByProvider, unpriced)
  const previousTotals = fold(previousRows, rateByProvider, new Set())

  // --------------------------------------------------- Courbe par intervalle
  const slots = buckets(period)
  const seriesFrom = slots[0]!.from
  const seriesTo = slots.at(-1)!.to

  const daily = await db.merchantDaily.groupBy({
    by: ['merchantId', 'day'],
    where: { day: { gte: seriesFrom, lt: seriesTo } },
    _sum: { commission: true, successes: true, failures: true },
  })

  const points = new Map<number, Map<string, { c: number; s: number; f: number }>>()
  for (const row of daily) {
    const slot = slots.find(
      (bucket) => row.day >= bucket.from && row.day < bucket.to,
    )
    if (!slot) continue

    let byLabel = points.get(row.merchantId)
    if (!byLabel) {
      byLabel = new Map()
      points.set(row.merchantId, byLabel)
    }
    const cell = byLabel.get(slot.label) ?? { c: 0, s: 0, f: 0 }
    cell.c += row._sum.commission ?? 0
    cell.s += row._sum.successes ?? 0
    cell.f += row._sum.failures ?? 0
    byLabel.set(slot.label, cell)
  }

  // ---------------------------------------------------------- Répartition
  const mixByMerchant = new Map<number, MixRow[]>()
  for (const row of currentRows) {
    const rate = rateByProvider.get(row.provider)
    const providerRate = rate ? rateFor(rate, row.type) : null
    const entry: MixRow = {
      provider: row.provider,
      type: row.type,
      transactions: row.transactions,
      successes: row.successes,
      volume: round(row.volume),
      commission: round(row.commission),
      providerCostKnown: round(
        providerRate === null ? 0 : (row.volume * providerRate) / 100,
      ),
      volumeUnknownCost: round(providerRate === null ? row.volume : 0),
      providerRate,
      merchantRate:
        row.volume > 0 ? Math.round((row.commission / row.volume) * 1000) / 10 : 0,
    }
    mixByMerchant.set(row.merchantId, [
      ...(mixByMerchant.get(row.merchantId) ?? []),
      entry,
    ])
  }

  // ------------------------------------------------------------- Assemblage
  const lastSeen = await db.merchantDaily.groupBy({
    by: ['merchantId'],
    _max: { day: true },
  })
  const lastByMerchant = new Map(
    lastSeen.map((row) => [row.merchantId, row._max.day]),
  )

  const known = new Map(merchantRows.map((row) => [row.id, row]))
  const ids = new Set<number>([
    ...merchantRows.map((row) => row.id),
    ...currentTotals.keys(),
    ...previousTotals.keys(),
  ])

  const merchants: MerchantFinancials[] = [...ids].map((merchantId) => {
    const row = known.get(merchantId)
    const current = currentTotals.get(merchantId) ?? emptyTotals()
    const previous = previousTotals.get(merchantId) ?? emptyTotals()
    const byLabel = points.get(merchantId)

    return {
      merchantId,
      // Un compte peut avoir disparu de `marchands` en laissant ses
      // transactions : on le montre plutôt que de l'escamoter.
      name: row?.nom?.trim() || `Marchand #${merchantId}`,
      country: row?.country ?? null,
      frozen: row?.frozen === 1,
      serviceActive: row?.serviceActive === 1,
      createdAt: row?.createdAt ?? null,
      callbackUrl: row?.callbackUrl ?? null,
      current: roundTotals(current),
      previous: roundTotals(previous),
      daily: slots.map((slot) => {
        const cell = byLabel?.get(slot.label)
        return {
          label: slot.label,
          commission: round(cell?.c ?? 0),
          successes: cell?.s ?? 0,
          failures: cell?.f ?? 0,
        }
      }),
      mix: (mixByMerchant.get(merchantId) ?? []).sort(
        (a, b) => b.commission - a.commission,
      ),
      lastTransactionAt: lastByMerchant.get(merchantId) ?? null,
      zeroRateSuccesses: currentRows
        .filter((entry) => entry.merchantId === merchantId)
        .reduce((sum, entry) => sum + entry.zeroRateSuccesses, 0),
    }
  })

  const transactionsByMerchant = new Map(
    merchants.map((merchant) => [
      merchant.merchantId,
      merchant.current.transactions,
    ]),
  )

  const loads = await readSupportLoads(
    period.from,
    period.to,
    transactionsByMerchant,
  )

  return {
    period,
    merchants,
    loads,
    providerRates,
    unpricedProviders: [...unpriced].sort(),
    coverageFrom: coverage.from,
    coverageTo: coverage.to,
    computedAt: new Date(),
    refreshed,
    ms: Date.now() - started,
  }
}
