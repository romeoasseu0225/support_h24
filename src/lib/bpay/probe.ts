import { readQuery } from './readonly'

/**
 * Sonde légère sur la base métier.
 *
 * Le balayage complet coûte cinq agrégats sur une table de plusieurs millions
 * de lignes. Le lancer toutes les 30 secondes serait une charge inutile alors
 * que, la plupart du temps, rien n'a bougé. Cette sonde répond en quelques
 * millisecondes à une seule question : « l'état a-t-il changé ? »
 */
export type Pulse = {
  /** Dernier identifiant de transaction du jour. Avance à chaque nouvelle. */
  lastId: number
  /** Transactions figées au-delà du seuil — le signal le plus actionnable. */
  stuck: number
  /** Échecs du jour. Une accélération soudaine mérite un balayage. */
  failed: number
  /** Total du jour, pour situer les deux compteurs précédents. */
  total: number
}

const STUCK_MINUTES = 30

export async function readPulse(): Promise<Pulse> {
  // Une seule requête, entièrement servie par idx_statut_created et idx_created_at.
  const [row] = await readQuery<{
    lastId: number | null
    stuck: number
    failed: number
    total: number
  }>(
    `SELECT
       MAX(id) AS lastId,
       SUM(statut IN ('PROCESSING','PENDING','PENDING1')
           AND created_at <= DATE_SUB(NOW(), INTERVAL ? MINUTE)) AS stuck,
       SUM(statut = 'FAILED') AS failed,
       COUNT(*) AS total
     FROM transactions
     WHERE created_at >= CURDATE()`,
    [STUCK_MINUTES],
  )

  return {
    lastId: Number(row?.lastId ?? 0),
    stuck: Number(row?.stuck ?? 0),
    failed: Number(row?.failed ?? 0),
    total: Number(row?.total ?? 0),
  }
}

export type PulseVerdict = {
  changed: boolean
  reason: string | null
  pulse: Pulse
}

/**
 * Décide s'il faut déclencher un balayage complet.
 *
 * Le nombre de transactions figées est le seul compteur qui déclenche à la
 * moindre variation : une transaction bloquée de plus est déjà un client
 * potentiellement lésé. Les échecs, eux, montent en permanence sur du mobile
 * money — il faut un saut pour que ce soit un signal.
 */
const FAILURE_JUMP = 25

export function comparePulse(
  previous: Pulse | null,
  current: Pulse,
): PulseVerdict {
  if (!previous) {
    return { changed: true, reason: 'premier relevé', pulse: current }
  }

  if (current.lastId < previous.lastId) {
    // Le compteur a reculé : changement de journée, ou table repartie de zéro.
    return { changed: true, reason: 'journée réinitialisée', pulse: current }
  }

  if (current.stuck > previous.stuck) {
    return {
      changed: true,
      reason: `${current.stuck - previous.stuck} transaction(s) figée(s) de plus`,
      pulse: current,
    }
  }

  const newFailures = current.failed - previous.failed
  if (newFailures >= FAILURE_JUMP) {
    return {
      changed: true,
      reason: `${newFailures} nouveaux échecs`,
      pulse: current,
    }
  }

  return { changed: false, reason: null, pulse: current }
}
