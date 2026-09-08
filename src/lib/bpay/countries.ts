import { readQuery } from './readonly'

/**
 * Répartition des transactions du jour par pays.
 *
 * Le pays vient de `marchands.country`, joint par `transactions.marchand_id`.
 * Ce n'est pas un choix par défaut : `transactions.country` existe bien, mais
 * elle est NULLE sur la totalité des lignes observées. S'y fier donnerait un
 * tableau vide sans lever la moindre erreur — le pire des résultats.
 *
 * Les codes stockés sont hétérogènes : la plupart suivent l'ISO à deux lettres
 * (`ci`, `sn`, `bf`), quelques-uns celui à trois (`ken`, `gha`, `tza`), et il
 * s'en trouve d'inconnus. Aucun n'est écarté : un pays absent du tableau
 * passerait pour une absence de trafic, alors qu'il s'agirait d'une saisie
 * inhabituelle. Un code non reconnu est donc affiché tel quel, en majuscules.
 */

export type CountryStat = {
  /** Code brut de la base, en minuscules. `null` devient la chaîne vide. */
  code: string
  /** Nom du pays, ou le code en majuscules quand il n'est pas reconnu. */
  label: string
  total: number
  successes: number
  failures: number
  /** PROCESSING, PENDING et PENDING1 confondus. */
  pending: number
  /** Marchands distincts ayant produit du trafic aujourd'hui. */
  merchants: number
  /** Montant encaissé, transactions abouties uniquement. */
  volume: number
  /** Part d'échecs sur le total, entre 0 et 1. */
  failureRate: number
  /** Part en attente sur le total, entre 0 et 1. */
  pendingRate: number
}

/**
 * Noms des pays effectivement rencontrés dans la base, plus leurs voisins
 * probables. La table est volontairement courte : elle sert à rendre un
 * tableau lisible, pas à valider des codes ISO.
 */
const NOMS: Record<string, string> = {
  ci: 'Côte d’Ivoire',
  sn: 'Sénégal',
  ml: 'Mali',
  bf: 'Burkina Faso',
  bn: 'Bénin',
  bj: 'Bénin',
  tg: 'Togo',
  gn: 'Guinée',
  ne: 'Niger',
  cm: 'Cameroun',
  cg: 'Congo',
  cd: 'Congo (RDC)',
  ga: 'Gabon',
  ci3: 'Côte d’Ivoire',
  // Codes à trois lettres rencontrés tels quels dans la base.
  civ: 'Côte d’Ivoire',
  sen: 'Sénégal',
  ken: 'Kenya',
  gha: 'Ghana',
  tza: 'Tanzanie',
  nga: 'Nigéria',
  ng: 'Nigéria',
}

export function nomDuPays(code: string): string {
  if (!code) return 'Pays non renseigné'
  return NOMS[code] ?? code.toUpperCase()
}

type Ligne = {
  pays: string | null
  total: number
  reussies: number
  echouees: number
  attente: number
  marchands: number
  volume: string | number | null
}

/**
 * Une seule requête, agrégée côté MySQL.
 *
 * La table des marchands tient en quelques centaines de lignes : la jointure
 * ne coûte donc rien de plus que le parcours des transactions du jour, déjà
 * servi par `idx_created_at`. C'est l'inverse du compromis retenu dans
 * `merchants.ts`, où l'agrégat portait sur trente jours.
 */
export async function readCountryBreakdown(): Promise<CountryStat[]> {
  const lignes = await readQuery<Ligne>(
    `SELECT m.country AS pays,
            COUNT(*) AS total,
            SUM(t.statut = 'SUCCESS') AS reussies,
            SUM(t.statut = 'FAILED') AS echouees,
            SUM(t.statut IN ('PROCESSING','PENDING','PENDING1')) AS attente,
            COUNT(DISTINCT t.marchand_id) AS marchands,
            SUM(CASE WHEN t.statut = 'SUCCESS'
                     THEN CAST(t.transacmontant AS DECIMAL(20,2)) ELSE 0 END) AS volume
     FROM transactions t
     LEFT JOIN marchands m ON m.id = t.marchand_id
     WHERE t.created_at >= CURDATE()
     GROUP BY m.country
     ORDER BY total DESC`,
  )

  return lignes.map((l) => {
    const code = (l.pays ?? '').trim().toLowerCase()
    const total = Number(l.total ?? 0)
    const failures = Number(l.echouees ?? 0)
    const pending = Number(l.attente ?? 0)
    return {
      code,
      label: nomDuPays(code),
      total,
      successes: Number(l.reussies ?? 0),
      failures,
      pending,
      merchants: Number(l.marchands ?? 0),
      volume: Number(l.volume ?? 0),
      // La division est gardée : un pays sans transaction ne doit pas produire
      // un taux `NaN`, qui traverserait le rendu sans erreur et s'afficherait tel quel.
      failureRate: total > 0 ? failures / total : 0,
      pendingRate: total > 0 ? pending / total : 0,
    }
  })
}
