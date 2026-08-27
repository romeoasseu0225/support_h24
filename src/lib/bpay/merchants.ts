import { readQuery } from './readonly'

/**
 * Ce que SupportH24 appelle « client » s'appelle « marchand » dans la base
 * métier. Ce module lit les marchands et leur activité récente pour alimenter
 * le suivi, sans jamais écrire dans `bpay_bd`.
 */

export type MerchantRow = {
  id: number
  nom: string | null
  contact: string | null
  country: string | null
  callbackUrl: string | null
  serviceActive: number | null
  frozen: number | null
  createdAt: Date | null
  /** Volume sur 30 jours — sert à situer le marchand dans le tunnel. */
  transactions30d: number
  successes30d: number
  lastTransactionAt: Date | null
}

/**
 * Fenêtre d'activité. Trente jours suffisent à situer un marchand, et
 * l'agrégat reste tenable : sur quatre-vingt-dix jours, la jointure dépasse
 * le plafond d'exécution de la base.
 */
const ACTIVITY_DAYS = 30

type ActivityRow = {
  marchand_id: number
  total: number
  reussies: number
  derniere: Date | null
}

/**
 * Deux requêtes plutôt qu'une jointure : la table des marchands tient en
 * quelques centaines de lignes, l'agrégat des transactions en manipule des
 * centaines de milliers. Les joindre côté MySQL revenait à faire porter à
 * chaque marchand le coût du parcours complet.
 */
export async function listMerchants(): Promise<MerchantRow[]> {
  const [merchants, activity] = await Promise.all([
    readQuery<Omit<MerchantRow, 'transactions30d' | 'successes30d' | 'lastTransactionAt'>>(
      `SELECT id, nom, contact, country,
              callback_url AS callbackUrl,
              service_status AS serviceActive,
              freezes AS frozen,
              created_at AS createdAt
       FROM marchands
       ORDER BY nom ASC`,
    ),
    readQuery<ActivityRow>(
      `SELECT marchand_id,
              COUNT(*) AS total,
              SUM(statut = 'SUCCESS') AS reussies,
              MAX(created_at) AS derniere
       FROM transactions
       WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
       GROUP BY marchand_id`,
      [ACTIVITY_DAYS],
    ),
  ])

  const byMerchant = new Map(activity.map((row) => [row.marchand_id, row]))

  return merchants
    .map((merchant) => {
      const stats = byMerchant.get(merchant.id)
      return {
        ...merchant,
        transactions30d: Number(stats?.total ?? 0),
        successes30d: Number(stats?.reussies ?? 0),
        lastTransactionAt: stats?.derniere ?? null,
      }
    })
    .sort(
      (a, b) =>
        b.transactions30d - a.transactions30d ||
        (a.nom ?? '').localeCompare(b.nom ?? ''),
    )
}

export type InferredStage =
  | 'PRODUCTION'
  | 'INTEGRATION'
  | 'CONTACT'
  | 'SUSPENDED'

/**
 * Devine l'étape d'intégration d'après l'activité observée.
 *
 * C'est une estimation de départ, pas une vérité : un marchand peut être en
 * recette tout en produisant du trafic. Elle ne sert qu'à éviter de créer
 * cent dossiers tous à « Prise de contact », et n'écrase jamais une étape
 * qu'un humain a fixée.
 */
export function inferStage(merchant: MerchantRow): InferredStage {
  if (merchant.frozen === 1) return 'SUSPENDED'
  if (merchant.successes30d > 0) return 'PRODUCTION'
  if (merchant.transactions30d > 0) return 'INTEGRATION'
  return 'CONTACT'
}
