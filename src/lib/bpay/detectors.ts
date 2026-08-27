import { readQuery } from './readonly'

/**
 * Détecteurs d'anomalies sur les transactions **du jour**.
 *
 * La fenêtre de détection est toujours `created_at >= CURDATE()`. Certains
 * détecteurs consultent l'historique, mais uniquement pour établir ce qui est
 * normal : l'anomalie signalée porte toujours sur la journée en cours.
 */

export type AnomalyKind =
  | 'STUCK_TRANSACTIONS'
  | 'FAILURE_RATE_SPIKE'
  | 'PROVIDER_OUTAGE'
  | 'MISSING_CALLBACK_URL'
  | 'CALLBACK_NOT_DELIVERED'

export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

export type Anomaly = {
  kind: AnomalyKind
  severity: Severity
  /** Identité stable de l'anomalie du jour : sert à ne pas alerter deux fois. */
  signature: string
  merchantId: number | null
  merchantName: string | null
  title: string
  /** Chiffres bruts, transmis tels quels au modèle qui rédige le message. */
  facts: Record<string, string | number>
}

/** Une transaction figée au-delà de ce délai n'aboutira probablement plus. */
const STUCK_MINUTES = 30

/** En deçà, un taux d'échec n'est pas statistiquement parlant. */
const MIN_VOLUME_TODAY = 20
const MIN_VOLUME_BASELINE = 50

/** Écart en points au-dessus de l'habitude à partir duquel on alerte. */
const FAILURE_SPIKE_POINTS = 15

function severityFromCount(count: number): Severity {
  if (count >= 50) return 'CRITICAL'
  if (count >= 20) return 'HIGH'
  if (count >= 5) return 'MEDIUM'
  return 'LOW'
}

// ------------------------------------------------- Transactions bloquées

type StuckRow = {
  marchand_id: number
  nom: string | null
  bloquees: number
  plusAncienneMinutes: number
  modes: string
}

export async function detectStuckTransactions(): Promise<Anomaly[]> {
  const rows = await readQuery<StuckRow>(
    `SELECT t.marchand_id, m.nom,
            COUNT(*) AS bloquees,
            MAX(TIMESTAMPDIFF(MINUTE, t.created_at, NOW())) AS plusAncienneMinutes,
            GROUP_CONCAT(DISTINCT t.modepaiement ORDER BY t.modepaiement SEPARATOR ', ') AS modes
     FROM transactions t
     LEFT JOIN marchands m ON m.id = t.marchand_id
     WHERE t.created_at >= CURDATE()
       AND t.statut IN ('PROCESSING', 'PENDING', 'PENDING1')
       AND t.created_at <= DATE_SUB(NOW(), INTERVAL ? MINUTE)
     GROUP BY t.marchand_id, m.nom
     ORDER BY bloquees DESC
     LIMIT 30`,
    [STUCK_MINUTES],
  )

  return rows.map((row) => ({
    kind: 'STUCK_TRANSACTIONS' as const,
    severity: severityFromCount(row.bloquees),
    signature: `stuck:${row.marchand_id}`,
    merchantId: row.marchand_id,
    merchantName: row.nom,
    title: `${row.bloquees} transaction${row.bloquees > 1 ? 's' : ''} figée${row.bloquees > 1 ? 's' : ''} depuis plus de ${STUCK_MINUTES} min`,
    facts: {
      transactionsBloquees: row.bloquees,
      plusAncienneMinutes: row.plusAncienneMinutes,
      modesDePaiement: row.modes ?? 'inconnu',
      seuilMinutes: STUCK_MINUTES,
    },
  }))
}

// ------------------------------------------ Dérive du taux d'échec marchand

type SpikeRow = {
  marchand_id: number
  nom: string | null
  totalJour: number
  echecsJour: number
  tauxJour: number
  tauxHabituel: number
}

/**
 * Compare la journée en cours à l'habitude du marchand sur les 7 jours
 * précédents. Le taux absolu ne dit rien : sur du mobile money, 40 % d'échecs
 * peut être la normale d'un marchand et une catastrophe pour un autre.
 */
export async function detectFailureRateSpikes(): Promise<Anomaly[]> {
  const rows = await readQuery<SpikeRow>(
    `SELECT jour.marchand_id, m.nom,
            jour.totalJour, jour.echecsJour,
            ROUND(100 * jour.echecsJour / jour.totalJour, 1) AS tauxJour,
            ROUND(100 * ref.echecsRef / ref.totalRef, 1) AS tauxHabituel
     FROM (
       SELECT marchand_id, COUNT(*) AS totalJour,
              SUM(statut = 'FAILED') AS echecsJour
       FROM transactions
       WHERE created_at >= CURDATE()
       GROUP BY marchand_id
       HAVING totalJour >= ?
     ) jour
     JOIN (
       SELECT marchand_id, COUNT(*) AS totalRef,
              SUM(statut = 'FAILED') AS echecsRef
       FROM transactions
       WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
         AND created_at <  CURDATE()
       GROUP BY marchand_id
       HAVING totalRef >= ?
     ) ref ON ref.marchand_id = jour.marchand_id
     LEFT JOIN marchands m ON m.id = jour.marchand_id
     WHERE (100 * jour.echecsJour / jour.totalJour)
         - (100 * ref.echecsRef / ref.totalRef) >= ?
     ORDER BY tauxJour DESC
     LIMIT 20`,
    [MIN_VOLUME_TODAY, MIN_VOLUME_BASELINE, FAILURE_SPIKE_POINTS],
  )

  return rows.map((row) => {
    const ecart = Math.round((row.tauxJour - row.tauxHabituel) * 10) / 10
    return {
      kind: 'FAILURE_RATE_SPIKE' as const,
      severity:
        row.tauxJour >= 90 ? 'CRITICAL' : ecart >= 30 ? 'HIGH' : 'MEDIUM',
      signature: `spike:${row.marchand_id}`,
      merchantId: row.marchand_id,
      merchantName: row.nom,
      title: `Taux d'échec à ${row.tauxJour} % aujourd'hui (habituellement ${row.tauxHabituel} %)`,
      facts: {
        transactionsAujourdhui: row.totalJour,
        echecsAujourdhui: row.echecsJour,
        tauxEchecJour: `${row.tauxJour} %`,
        tauxEchecHabituel: `${row.tauxHabituel} %`,
        ecartEnPoints: ecart,
      },
    }
  })
}

// ------------------------------------------------------ Panne opérateur

type OutageRow = {
  modepaiement: string
  provider: string | null
  total: number
  echecs: number
  taux: number
  tauxHabituel: number | null
  marchandsTouches: number
}

/**
 * Quand l'échec est concentré sur un opérateur, ce n'est pas l'intégration du
 * client qui est en cause. Le distinguer évite d'envoyer un message qui accuse
 * à tort le marchand — et permet de prévenir tous ceux qui sont touchés.
 */
export async function detectProviderOutages(): Promise<Anomaly[]> {
  const rows = await readQuery<OutageRow>(
    `SELECT jour.modepaiement, jour.provider, jour.total, jour.echecs,
            ROUND(100 * jour.echecs / jour.total, 1) AS taux,
            ROUND(100 * ref.echecsRef / NULLIF(ref.totalRef, 0), 1) AS tauxHabituel,
            jour.marchandsTouches
     FROM (
       SELECT modepaiement, provider, COUNT(*) AS total,
              SUM(statut = 'FAILED') AS echecs,
              COUNT(DISTINCT marchand_id) AS marchandsTouches
       FROM transactions
       WHERE created_at >= CURDATE()
       GROUP BY modepaiement, provider
       HAVING total >= 30
     ) jour
     LEFT JOIN (
       SELECT modepaiement, provider, COUNT(*) AS totalRef,
              SUM(statut = 'FAILED') AS echecsRef
       FROM transactions
       WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
         AND created_at <  CURDATE()
       GROUP BY modepaiement, provider
     ) ref ON ref.modepaiement = jour.modepaiement
          AND (ref.provider = jour.provider OR (ref.provider IS NULL AND jour.provider IS NULL))
     WHERE (100 * jour.echecs / jour.total) >= 40
       AND (
         ref.totalRef IS NULL
         OR (100 * jour.echecs / jour.total) - (100 * ref.echecsRef / ref.totalRef) >= 15
       )
     ORDER BY taux DESC
     LIMIT 10`,
  )

  return rows.map((row) => ({
    kind: 'PROVIDER_OUTAGE' as const,
    severity: row.marchandsTouches >= 5 ? 'CRITICAL' : 'HIGH',
    signature: `outage:${row.modepaiement}:${row.provider ?? 'null'}`,
    merchantId: null,
    merchantName: null,
    title: `${row.modepaiement} (${row.provider ?? 'sans fournisseur'}) : ${row.taux} % d'échec sur ${row.marchandsTouches} marchands`,
    facts: {
      modeDePaiement: row.modepaiement,
      fournisseur: row.provider ?? 'inconnu',
      transactionsAujourdhui: row.total,
      echecsAujourdhui: row.echecs,
      tauxEchecJour: `${row.taux} %`,
      tauxEchecHabituel:
        row.tauxHabituel === null ? 'sans historique' : `${row.tauxHabituel} %`,
      marchandsTouches: row.marchandsTouches,
    },
  }))
}

// --------------------------------------------------- Callback non délivré

type CallbackRow = {
  marchand_id: number
  nom: string | null
  reussiesSansCallback: number
  total: number
}

/**
 * Une transaction réussie dont le callback n'est jamais parti laisse le
 * marchand dans l'ignorance : c'est la cause typique du « ma transaction
 * n'apparaît pas chez moi » alors que l'argent est bien passé.
 */
export async function detectUndeliveredCallbacks(): Promise<Anomaly[]> {
  const rows = await readQuery<CallbackRow>(
    `SELECT t.marchand_id, m.nom,
            SUM(t.statut = 'SUCCESS' AND t.callback_status IS NULL) AS reussiesSansCallback,
            COUNT(*) AS total
     FROM transactions t
     LEFT JOIN marchands m ON m.id = t.marchand_id
     WHERE t.created_at >= CURDATE()
     GROUP BY t.marchand_id, m.nom
     HAVING reussiesSansCallback >= 10
     ORDER BY reussiesSansCallback DESC
     LIMIT 20`,
  )

  return rows.map((row) => ({
    kind: 'CALLBACK_NOT_DELIVERED' as const,
    severity: severityFromCount(row.reussiesSansCallback),
    signature: `callback:${row.marchand_id}`,
    merchantId: row.marchand_id,
    merchantName: row.nom,
    title: `${row.reussiesSansCallback} paiements réussis sans notification envoyée`,
    facts: {
      paiementsReussisSansCallback: row.reussiesSansCallback,
      transactionsAujourdhui: row.total,
    },
  }))
}

// ------------------------------------------------ Absence d'URL de callback

type MissingUrlRow = {
  id: number
  nom: string | null
  volumeJour: number
}

export async function detectMissingCallbackUrls(): Promise<Anomaly[]> {
  const rows = await readQuery<MissingUrlRow>(
    `SELECT m.id, m.nom, COUNT(t.id) AS volumeJour
     FROM marchands m
     JOIN transactions t ON t.marchand_id = m.id AND t.created_at >= CURDATE()
     WHERE m.callback_url IS NULL OR m.callback_url = ''
     GROUP BY m.id, m.nom
     HAVING volumeJour >= 5
     ORDER BY volumeJour DESC
     LIMIT 20`,
  )

  return rows.map((row) => ({
    kind: 'MISSING_CALLBACK_URL' as const,
    // Configuration manquante, pas incident : élevé mais jamais critique.
    severity: row.volumeJour >= 100 ? 'HIGH' : 'MEDIUM',
    signature: `nourl:${row.id}`,
    merchantId: row.id,
    merchantName: row.nom,
    title: `Aucune URL de callback configurée, malgré ${row.volumeJour} transactions aujourd'hui`,
    facts: {
      transactionsAujourdhui: row.volumeJour,
      urlDeCallback: 'absente',
    },
  }))
}

export async function detectAll(): Promise<Anomaly[]> {
  // En séquence : la base est partagée avec la production, inutile d'y lancer
  // cinq agrégats lourds en parallèle.
  const results: Anomaly[] = []
  for (const detector of [
    detectStuckTransactions,
    detectFailureRateSpikes,
    detectProviderOutages,
    detectUndeliveredCallbacks,
    detectMissingCallbackUrls,
  ]) {
    results.push(...(await detector()))
  }
  return results
}
