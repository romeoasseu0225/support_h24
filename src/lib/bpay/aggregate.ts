import { db } from '@/lib/db'
import { readQuery } from './readonly'

/**
 * Recopie l'activité quotidienne de `bpay_bd` dans notre propre base.
 *
 * Sans cet agrégat, aucune vue par mois ou par année n'est possible : mesuré
 * sur la base réelle, un agrégat direct coûte ~3 s sur trente jours, ~7 s sur
 * soixante, et se fait interrompre par le serveur au-delà de quatre-vingt-dix.
 * Une année représenterait douze fois ce plafond.
 *
 * Le principe qui rend la chose tenable : **une journée close ne change plus**.
 * Elle se calcule une fois, se relit ensuite en quelques millisecondes, et
 * seuls les jours récents sont rafraîchis.
 */

/**
 * Taille d'une passe, en jours. Trente tient largement sous le plafond de
 * quinze secondes tout en limitant le nombre d'allers-retours au rattrapage.
 */
const CHUNK_DAYS = 30

/**
 * Jours réécrits à chaque rafraîchissement. Deux, et non un : une transaction
 * de fin de journée peut être enregistrée après minuit, et la veille doit
 * pouvoir se corriger.
 */
const REFRESH_DAYS = 2

/** Statut comptant comme encaissé. */
const SETTLED = 'SUCCESS'

/** Statuts encore en vol : ni perdus, ni acquis. */
const IN_FLIGHT = new Set(['PROCESSING', 'PENDING', 'PENDING1'])

const DAY_MS = 86_400_000

export type SyncResult = {
  from: Date
  to: Date
  days: number
  chunks: number
  rows: number
  ms: number
}

type GridRow = {
  m: number
  j: string
  s: string
  ty: string | null
  p: string | null
  n: number
  montant: string | number | null
  commission: string | number | null
  sansCommission: string | number | null
}

type Accumulated = {
  merchantId: number
  day: Date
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

/** Minuit UTC du jour donné : la clé de l'agrégat, stable quel que soit le fuseau. */
export function utcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  )
}

function isoToUtcDay(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`)
}

function toIso(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/**
 * Agrège une tranche de journées depuis la base métier.
 *
 * Le regroupement inclut le statut pour distinguer encaissé, échoué et en vol ;
 * les trois sont ensuite repliés en colonnes sur une même ligne, car c'est
 * ainsi qu'on les relit toujours.
 */
async function readChunk(from: Date, to: Date): Promise<Accumulated[]> {
  const rows = await readQuery<GridRow>(
    `SELECT marchand_id AS m,
            DATE_FORMAT(created_at, '%Y-%m-%d') AS j,
            statut AS s,
            type AS ty,
            provider AS p,
            COUNT(*) AS n,
            SUM(CAST(transacmontant AS DECIMAL(20,2))) AS montant,
            SUM(CAST(transacmontant AS DECIMAL(20,2))
                * CAST(fraistransaction AS DECIMAL(10,4)) / 100) AS commission,
            SUM(CAST(fraistransaction AS DECIMAL(10,4)) = 0) AS sansCommission
     FROM transactions
     WHERE created_at >= ? AND created_at < ?
     GROUP BY marchand_id, DATE_FORMAT(created_at, '%Y-%m-%d'), statut, type, provider`,
    [toIso(from), toIso(to)],
  )

  const byKey = new Map<string, Accumulated>()

  for (const row of rows) {
    if (row.m === null || row.m === undefined) continue

    const provider = (row.p ?? 'inconnu').toLowerCase().slice(0, 60)
    const type = (row.ty ?? 'depot').slice(0, 20)
    const key = `${row.m}|${row.j}|${provider}|${type}`

    let entry = byKey.get(key)
    if (!entry) {
      entry = {
        merchantId: row.m,
        day: isoToUtcDay(row.j),
        provider,
        type,
        transactions: 0,
        successes: 0,
        failures: 0,
        pending: 0,
        volume: 0,
        commission: 0,
        commissionLost: 0,
        zeroRateSuccesses: 0,
      }
      byKey.set(key, entry)
    }

    const count = Number(row.n)
    const montant = Number(row.montant ?? 0)
    const commission = Number(row.commission ?? 0)

    entry.transactions += count

    if (row.s === SETTLED) {
      entry.successes += count
      entry.volume += montant
      entry.commission += commission
      entry.zeroRateSuccesses += Number(row.sansCommission ?? 0)
    } else if (IN_FLIGHT.has(row.s)) {
      entry.pending += count
    } else {
      // FAILED, et les statuts résiduels (404, ECHOUE, ANNULEE) : même
      // conséquence, aucune commission encaissée.
      entry.failures += count
      entry.commissionLost += commission
    }
  }

  return [...byKey.values()]
}

/** Insertion par paquets : un `createMany` de plusieurs milliers de lignes
 *  dépasse la taille de requête acceptée par le serveur. */
const INSERT_BATCH = 500

/**
 * Synchronise l'intervalle [from, to[ — bornes en jours UTC.
 *
 * Chaque tranche est réécrite entièrement : on efface puis on réinsère. C'est
 * ce qui rend l'opération rejouable sans précaution, y compris sur une journée
 * déjà synchronisée dont des transactions seraient arrivées depuis.
 */
export async function syncDailyRange(
  from: Date,
  to: Date,
): Promise<SyncResult> {
  const started = Date.now()
  const start = utcDay(from)
  const end = utcDay(to)

  let chunks = 0
  let rows = 0

  for (
    let cursor = start;
    cursor < end;
    cursor = new Date(cursor.getTime() + CHUNK_DAYS * DAY_MS)
  ) {
    const chunkEnd = new Date(
      Math.min(cursor.getTime() + CHUNK_DAYS * DAY_MS, end.getTime()),
    )

    const entries = await readChunk(cursor, chunkEnd)
    chunks += 1

    await db.merchantDaily.deleteMany({
      where: { day: { gte: cursor, lt: chunkEnd } },
    })

    for (let index = 0; index < entries.length; index += INSERT_BATCH) {
      await db.merchantDaily.createMany({
        data: entries.slice(index, index + INSERT_BATCH),
      })
    }

    rows += entries.length
  }

  return {
    from: start,
    to: end,
    days: Math.round((end.getTime() - start.getTime()) / DAY_MS),
    chunks,
    rows,
    ms: Date.now() - started,
  }
}

/** Jour le plus ancien et le plus récent présents dans l'agrégat local. */
export async function dailyCoverage(): Promise<{
  from: Date | null
  to: Date | null
  rows: number
}> {
  const [range, rows] = await Promise.all([
    db.merchantDaily.aggregate({ _min: { day: true }, _max: { day: true } }),
    db.merchantDaily.count(),
  ])

  return { from: range._min.day, to: range._max.day, rows }
}

/**
 * Rafraîchit les derniers jours. Appelé avant chaque lecture d'écran : deux
 * journées coûtent quelques centaines de millisecondes, ce qui reste invisible,
 * là où un agrégat complet en coûterait des milliers.
 */
export async function refreshRecentDays(
  days: number = REFRESH_DAYS,
): Promise<SyncResult> {
  const today = utcDay(new Date())
  const from = new Date(today.getTime() - (days - 1) * DAY_MS)
  const to = new Date(today.getTime() + DAY_MS)
  return syncDailyRange(from, to)
}
