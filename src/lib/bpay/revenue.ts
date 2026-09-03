import { readQuery } from './readonly'

/**
 * Vocabulaire financier partagé, et lecture des taux fournisseurs.
 *
 * Deux colonnes de `bpay_bd` portent tout le modèle, et leur sens n'est pas
 * celui que leur nom suggère :
 *  - `transacmontant` est le montant de la transaction ;
 *  - `fraistransaction` n'est PAS un montant mais un **taux en pourcentage**
 *    (1,6 · 1,9 · 3,2 …). La commission vaut donc `montant × taux / 100`.
 *
 * Les commissions perçues ne suffisent pas à dire qui est rentable : BPay reverse à son
 * agrégateur un taux qui lui est propre. Un marchand facturé 1,6 % dont les
 * transactions passent par un fournisseur payé 1,6 % ne rapporte rien. Ces
 * taux vivent dans `provider_balance_snapshots`, d'où leur lecture ici.
 *
 * L'activité elle-même n'est plus lue ici : elle passe par l'agrégat quotidien
 * (`bpay/aggregate.ts`), sans quoi aucune vue par mois ou par année ne tiendrait
 * sous le plafond d'exécution de la base.
 */

export type PeriodTotals = {
  transactions: number
  successes: number
  failures: number
  pending: number
  /** Montant encaissé (transactions abouties). */
  volume: number
  /** Commissions prélevées sur les transactions abouties. */
  commission: number
  /** Coût fournisseur, pour la part dont le taux est réellement relevé. */
  providerCostKnown: number
  /** Montant encaissé passé par un fournisseur sans taux connu. */
  volumeUnknownCost: number
  /** Commission qu'auraient rapportée les transactions échouées. */
  commissionLost: number
}

/** Un point de la courbe : un jour, ou un mois quand la période est une année. */
export type DailyPoint = {
  label: string
  commission: number
  successes: number
  failures: number
}

export type MixRow = {
  provider: string
  type: string
  transactions: number
  successes: number
  volume: number
  commission: number
  providerCostKnown: number
  volumeUnknownCost: number
  /** Taux fournisseur appliqué, ou null s'il n'est pas connu. */
  providerRate: number | null
  /** Taux marchand moyen pondéré par le montant, en points. */
  merchantRate: number
}

export type MerchantFinancials = {
  merchantId: number
  name: string
  country: string | null
  frozen: boolean
  serviceActive: boolean
  createdAt: Date | null
  callbackUrl: string | null
  current: PeriodTotals
  previous: PeriodTotals
  daily: DailyPoint[]
  mix: MixRow[]
  lastTransactionAt: Date | null
  /** Transactions abouties facturées à un taux nul. */
  zeroRateSuccesses: number
}

export type ProviderRate = {
  identifier: string
  depot: number
  retrait: number
  observedOn: Date
}

export function emptyTotals(): PeriodTotals {
  return {
    transactions: 0,
    successes: 0,
    failures: 0,
    pending: 0,
    volume: 0,
    commission: 0,
    providerCostKnown: 0,
    volumeUnknownCost: 0,
    commissionLost: 0,
  }
}

// ------------------------------------------------------------ Taux fournisseur

type SnapshotRow = {
  identifier: string | null
  snapshot_date: Date
  depot: string | number | null
  retrait: string | number | null
}

/**
 * Dernier taux connu par agrégateur.
 *
 * Les relevés sont saisis à la main et espacés dans le temps : on retient le
 * plus récent plutôt que celui du jour de la transaction. Approximation
 * assumée — un taux fournisseur bouge à la renégociation, pas au quotidien.
 */
export async function loadProviderRates(): Promise<ProviderRate[]> {
  const rows = await readQuery<SnapshotRow>(
    `SELECT a.identifier,
            s.snapshot_date,
            s.provider_fees_depot   AS depot,
            s.provider_fees_retrait AS retrait
     FROM provider_balance_snapshots s
     JOIN payment_aggregators a ON a.id = s.aggregator_id
     WHERE s.snapshot_date = (
       SELECT MAX(s2.snapshot_date)
       FROM provider_balance_snapshots s2
       WHERE s2.aggregator_id = s.aggregator_id
     )
     GROUP BY a.identifier, s.snapshot_date,
              s.provider_fees_depot, s.provider_fees_retrait`,
  )

  return rows
    .filter((row): row is SnapshotRow & { identifier: string } =>
      Boolean(row.identifier),
    )
    .map((row) => ({
      identifier: row.identifier.toLowerCase(),
      depot: Number(row.depot ?? 0),
      retrait: Number(row.retrait ?? 0),
      observedOn: new Date(row.snapshot_date),
    }))
}

/** `type` vaut « depot » ou « retrait » dans la base métier. */
export function rateFor(rate: ProviderRate, type: string): number {
  return type === 'retrait' ? rate.retrait : rate.depot
}

// ---------------------------------------------------------------- Marchands

export type MerchantRow = {
  id: number
  nom: string | null
  country: string | null
  callbackUrl: string | null
  serviceActive: number | null
  frozen: number | null
  createdAt: Date | null
}

/** La table des marchands tient en quelques centaines de lignes : on la lit
 *  entière plutôt que de la joindre à chaque agrégat. */
export async function listMerchantRows(): Promise<MerchantRow[]> {
  return readQuery<MerchantRow>(
    `SELECT id, nom, country,
            callback_url AS callbackUrl,
            service_status AS serviceActive,
            freezes AS frozen,
            created_at AS createdAt
     FROM marchands`,
  )
}
