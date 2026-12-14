import mariadb from 'mariadb'

/**
 * Accès à la base métier `bpay_bd`, qui appartient à l'application de paiement
 * et non à cet outil. Deux garde-fous délibérés :
 *  - la session MySQL est ouverte en lecture seule, donc toute écriture est
 *    refusée par le serveur lui-même et non par une convention de code ;
 *  - aucun schéma Prisma ne décrit cette base : elle ne peut pas être migrée
 *    par erreur depuis ce projet.
 */

let pool: mariadb.Pool | null = null

export function proactiveDetectionAvailable(): boolean {
  return Boolean(process.env.BPAY_DB_NAME && process.env.BPAY_DATABASE_URL)
}

function getPool(): mariadb.Pool {
  if (pool) return pool

  const raw = process.env.BPAY_DATABASE_URL
  const database = process.env.BPAY_DB_NAME
  if (!raw || !database) {
    throw new Error(
      'BPAY_DATABASE_URL ou BPAY_DB_NAME absente — la détection proactive est désactivée.',
    )
  }

  const url = new URL(raw)
  pool = mariadb.createPool({
    host: url.hostname,
    port: Number(url.port) || 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database,
    ssl: { rejectUnauthorized: true },
    // Base de production partagée : on reste discret et on rend vite la main.
    connectionLimit: 3,
    connectTimeout: 20_000,
    acquireTimeout: 30_000,
    idleTimeout: 60,
    // Exécuté à l'ouverture de chaque connexion du pool.
    initSql: 'SET SESSION TRANSACTION READ ONLY',
  })

  return pool
}

/**
 * Les requêtes de détection tournent sur des tables de plusieurs millions de
 * lignes : un plafond de temps évite qu'une requête mal cadrée pèse sur la
 * production. MySQL interrompt alors la requête, pas la connexion.
 */
const STATEMENT_TIMEOUT_MS = 15_000

export async function readQuery<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const conn = await getPool().getConnection()
  try {
    await conn.query(`SET SESSION MAX_EXECUTION_TIME = ${STATEMENT_TIMEOUT_MS}`)
    // `bigIntAsNumber` : les COUNT() reviennent en BigInt sinon, ce qui casse
    // les comparaisons arithmétiques plus haut sans erreur visible.
    return (await conn.query(
      { sql, bigIntAsNumber: true },
      params,
    )) as T[]
  } finally {
    conn.release()
  }
}

export async function closeBpayPool(): Promise<void> {
  if (pool) {
    await pool.end()
    pool = null
  }
}
