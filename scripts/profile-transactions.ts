/**
 * Profilage LECTURE SEULE des valeurs réelles de bpay_bd.
 * Toutes les requêtes sont bornées dans le temps et s'appuient sur les index
 * existants : la table transactions dépasse 6 millions de lignes.
 * Usage : npx tsx scripts/profile-transactions.ts [jours]
 */
import 'dotenv/config'

import mariadb from 'mariadb'

const url = new URL(process.env.BPAY_DATABASE_URL!)
const DAYS = Number(process.argv[2] ?? 30)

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

function table(title: string, rows: Record<string, unknown>[]) {
  console.log(`\n── ${title} ──`)
  if (rows.length === 0) {
    console.log('  (aucune ligne)')
    return
  }
  for (const row of rows) {
    const entries = Object.entries(row).map(
      ([key, value]) => `${key}=${String(value)}`,
    )
    console.log(`  ${entries.join('  ')}`)
  }
}

async function main() {
  const conn = await pool.getConnection()

  try {
    console.log(`Fenêtre d'analyse : ${DAYS} derniers jours`)

    table(
      'statut (via idx_statut_created)',
      await conn.query(
        `SELECT statut, COUNT(*) AS n
         FROM transactions
         WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
         GROUP BY statut ORDER BY n DESC LIMIT 20`,
        [DAYS],
      ),
    )

    table(
      'type',
      await conn.query(
        `SELECT type, COUNT(*) AS n
         FROM transactions
         WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
         GROUP BY type ORDER BY n DESC LIMIT 15`,
        [DAYS],
      ),
    )

    table(
      'modepaiement',
      await conn.query(
        `SELECT modepaiement, COUNT(*) AS n
         FROM transactions
         WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
         GROUP BY modepaiement ORDER BY n DESC LIMIT 15`,
        [DAYS],
      ),
    )

    table(
      'env',
      await conn.query(
        `SELECT env, COUNT(*) AS n
         FROM transactions
         WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
         GROUP BY env ORDER BY n DESC LIMIT 10`,
        [DAYS],
      ),
    )

    table(
      'callback_status',
      await conn.query(
        `SELECT callback_status, COUNT(*) AS n
         FROM transactions
         WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
         GROUP BY callback_status ORDER BY n DESC LIMIT 10`,
        [DAYS],
      ),
    )

    table(
      'provider',
      await conn.query(
        `SELECT provider, COUNT(*) AS n
         FROM transactions
         WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
         GROUP BY provider ORDER BY n DESC LIMIT 15`,
        [DAYS],
      ),
    )

    table(
      'Marchands les plus actifs',
      await conn.query(
        `SELECT t.marchand_id, m.nom, COUNT(*) AS n
         FROM transactions t
         LEFT JOIN marchands m ON m.id = t.marchand_id
         WHERE t.created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
         GROUP BY t.marchand_id, m.nom ORDER BY n DESC LIMIT 10`,
        [DAYS],
      ),
    )

    table(
      'api_log.logType',
      await conn.query(
        `SELECT logType, COUNT(*) AS n FROM api_log
         GROUP BY logType ORDER BY n DESC LIMIT 15`,
      ),
    )

    table(
      'api_log.status',
      await conn.query(
        `SELECT status, COUNT(*) AS n FROM api_log
         GROUP BY status ORDER BY n DESC LIMIT 15`,
      ),
    )

    // Un échantillon anonymisé : on veut la forme des données, pas les données.
    const sample: Record<string, unknown>[] = await conn.query(
      `SELECT statut, type, modepaiement, provider, env, callback_status,
              created_at, updated_at, next_check_at,
              TIMESTAMPDIFF(MINUTE, created_at, NOW()) AS ageMinutes
       FROM transactions
       WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
       ORDER BY created_at DESC LIMIT 5`,
      [DAYS],
    )
    table('Échantillon récent (sans montant ni téléphone)', sample)

    const logSample: Record<string, unknown>[] = await conn.query(
      `SELECT logType, status, provider, modepaiement, callbackStatus, executedAt, type
       FROM api_log ORDER BY id DESC LIMIT 5`,
    )
    table('Échantillon api_log', logSample)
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
