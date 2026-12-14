/**
 * Cherche les signaux exploitables pour la détection proactive.
 * LECTURE SEULE, fenêtres courtes, requêtes appuyées sur les index existants.
 * Usage : npx tsx scripts/profile-anomalies.ts
 */
import 'dotenv/config'

import mariadb from 'mariadb'

const url = new URL(process.env.BPAY_DATABASE_URL!)

const pool = mariadb.createPool({
  host: url.hostname,
  port: Number(url.port) || 3306,
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  database: process.env.BPAY_DB_NAME ?? 'bpay_bd',
  ssl: { rejectUnauthorized: true },
  connectionLimit: 2,
  connectTimeout: 20_000,
  acquireTimeout: 30_000,
})

function show(title: string, rows: Record<string, unknown>[]) {
  console.log(`\n── ${title} ──`)
  if (rows.length === 0) return console.log('  (rien)')
  for (const row of rows) {
    console.log(
      '  ' +
        Object.entries(row)
          .map(([k, v]) => `${k}=${v === null ? 'null' : String(v)}`)
          .join('  '),
    )
  }
}

async function main() {
  const conn = await pool.getConnection()

  try {
    // 1. Le callback est-il bien lié au statut ? C'est la question qui décide
    //    si « callback_status null » est un signal ou du bruit.
    show(
      'Croisement statut × callback_status (7 j)',
      await conn.query(
        `SELECT statut, callback_status, COUNT(*) AS n
         FROM transactions
         WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
         GROUP BY statut, callback_status ORDER BY n DESC LIMIT 12`,
      ),
    )

    // 2. Transactions figées : ni abouties ni échouées, et anciennes.
    show(
      'Transactions bloquées par tranche d’âge',
      await conn.query(
        `SELECT statut,
                CASE
                  WHEN TIMESTAMPDIFF(MINUTE, created_at, NOW()) < 15 THEN 'moins de 15 min'
                  WHEN TIMESTAMPDIFF(MINUTE, created_at, NOW()) < 60 THEN '15 à 60 min'
                  WHEN TIMESTAMPDIFF(HOUR, created_at, NOW()) < 24 THEN '1 à 24 h'
                  ELSE 'plus de 24 h'
                END AS tranche,
                COUNT(*) AS n
         FROM transactions
         WHERE statut IN ('PROCESSING','PENDING','PENDING1')
           AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
         GROUP BY statut, tranche ORDER BY n DESC`,
      ),
    )

    // 3. Taux d'échec par marchand, 24 h contre les 7 jours précédents.
    //    C'est l'écart à sa propre habitude qui compte, pas le taux absolu.
    show(
      'Marchands dont le taux d’échec dérive (24 h vs 7 j)',
      await conn.query(
        `SELECT r.marchand_id, m.nom,
                r.total24, r.failed24,
                ROUND(100 * r.failed24 / r.total24, 1) AS taux24,
                ROUND(100 * b.failedRef / b.totalRef, 1) AS tauxRef
         FROM (
           SELECT marchand_id, COUNT(*) AS total24,
                  SUM(statut = 'FAILED') AS failed24
           FROM transactions
           WHERE created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
           GROUP BY marchand_id HAVING total24 >= 20
         ) r
         JOIN (
           SELECT marchand_id, COUNT(*) AS totalRef,
                  SUM(statut = 'FAILED') AS failedRef
           FROM transactions
           WHERE created_at >= DATE_SUB(NOW(), INTERVAL 8 DAY)
             AND created_at <  DATE_SUB(NOW(), INTERVAL 24 HOUR)
           GROUP BY marchand_id HAVING totalRef >= 50
         ) b ON b.marchand_id = r.marchand_id
         LEFT JOIN marchands m ON m.id = r.marchand_id
         WHERE (100 * r.failed24 / r.total24) - (100 * b.failedRef / b.totalRef) >= 15
         ORDER BY taux24 DESC LIMIT 15`,
      ),
    )

    // 4. Marchands silencieux : actifs avant, plus rien depuis 48 h.
    show(
      'Marchands actifs devenus silencieux',
      await conn.query(
        `SELECT t.marchand_id, m.nom, COUNT(*) AS volume7j,
                MAX(t.created_at) AS derniereTransaction,
                TIMESTAMPDIFF(HOUR, MAX(t.created_at), NOW()) AS heuresSansTrafic
         FROM transactions t
         LEFT JOIN marchands m ON m.id = t.marchand_id
         WHERE t.created_at >= DATE_SUB(NOW(), INTERVAL 9 DAY)
         GROUP BY t.marchand_id, m.nom
         HAVING volume7j >= 100 AND heuresSansTrafic >= 48
         ORDER BY volume7j DESC LIMIT 15`,
      ),
    )

    // 5. Échecs concentrés sur un opérateur : signal fournisseur, pas client.
    show(
      'Taux d’échec par mode de paiement (24 h)',
      await conn.query(
        `SELECT modepaiement, provider, COUNT(*) AS n,
                ROUND(100 * SUM(statut = 'FAILED') / COUNT(*), 1) AS tauxEchec
         FROM transactions
         WHERE created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)
         GROUP BY modepaiement, provider HAVING n >= 30
         ORDER BY tauxEchec DESC LIMIT 12`,
      ),
    )

    // 6. Marchands sans URL de callback : ils ne peuvent rien recevoir.
    show(
      'Marchands actifs sans URL de callback',
      await conn.query(
        `SELECT m.id, m.nom, COUNT(t.id) AS volume7j
         FROM marchands m
         JOIN transactions t ON t.marchand_id = m.id
          AND t.created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
         WHERE m.callback_url IS NULL OR m.callback_url = ''
         GROUP BY m.id, m.nom ORDER BY volume7j DESC LIMIT 10`,
      ),
    )
  } finally {
    conn.release()
    await pool.end()
  }
}

main().catch(async (error) => {
  console.error(error.message ?? error)
  await pool.end().catch(() => {})
  process.exit(1)
})
