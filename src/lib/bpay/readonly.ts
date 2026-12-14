import mariadb from 'mariadb'
import { getBpayConnection, sslOption } from './settings'

/**
 * Accès à la base métier `bpay_bd`, qui appartient à l'application de paiement
 * et non à cet outil. Deux garde-fous délibérés :
 *  - la session MySQL est ouverte en lecture seule, donc toute écriture est
 *    refusée par le serveur lui-même et non par une convention de code ;
 *  - aucun schéma Prisma ne décrit cette base : elle ne peut pas être migrée
 *    par erreur depuis ce projet.
 */

/** Message unique, pour que tous les écrans expliquent la même chose. */
export const BPAY_NOT_CONFIGURED =
  "La connexion à la base métier n'est pas configurée (Réglages → Base métier BPay) — la détection proactive est désactivée."

let pool: mariadb.Pool | null = null
/** Identifie la connexion du pool courant : s'il change, le pool est refait. */
let poolSignature: string | null = null

/** La connexion à `bpay_bd` est-elle configurée dans Réglages ? */
export async function proactiveDetectionAvailable(): Promise<boolean> {
  return (await getBpayConnection().catch(() => null)) !== null
}

async function getPool(): Promise<mariadb.Pool> {
  const connection = await getBpayConnection()
  if (!connection) throw new Error(BPAY_NOT_CONFIGURED)

  // La connexion se règle depuis l'interface : une modification doit prendre
  // effet sans redémarrer le serveur. L'ancien pool est fermé en arrière-plan.
  const signature = JSON.stringify(connection)
  if (pool && poolSignature === signature) return pool
  if (pool) void pool.end().catch(() => undefined)

  poolSignature = signature
  pool = mariadb.createPool({
    host: connection.host,
    port: connection.port,
    user: connection.user,
    password: connection.password,
    database: connection.database,
    ssl: sslOption(connection.ssl),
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
  const conn = await (await getPool()).getConnection()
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
    poolSignature = null
  }
}
