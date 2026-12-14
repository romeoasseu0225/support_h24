import mariadb from 'mariadb'
import { db } from '../db'
import { decryptSecret, encryptSecret } from '../crypto'

/**
 * Connexion à la base métier `bpay_bd`, saisie dans Réglages par un super
 * administrateur — et non dans `.env` : elle change sans redéployer, et sans
 * que personne n'ait à toucher au serveur.
 *
 * Stockée dans `AppSetting`, mot de passe chiffré (ENCRYPTION_KEY) comme les
 * identifiants des canaux. Il n'est jamais renvoyé au navigateur.
 */

export const BPAY_SETTING_KEY = 'bpay.connection'

export type BpaySsl = 'strict' | 'accept_invalid' | 'off'

export type BpayConnection = {
  host: string
  port: number
  user: string
  password: string
  database: string
  ssl: BpaySsl
}

/** Ce que l'interface peut afficher : tout, sauf le mot de passe. */
export type BpayConnectionSummary = Omit<BpayConnection, 'password'> & {
  passwordSet: boolean
  updatedAt: Date
  updatedBy: string | null
}

type Stored = Omit<BpayConnection, 'password'> & { password: string }

/*
  Les détecteurs enchaînent des dizaines de requêtes par balayage : relire le
  réglage et le déchiffrer à chacune serait du gaspillage. Le cache est court
  pour qu'une modification faite depuis une autre instance soit vite prise en
  compte, et vidé tout de suite quand la modification passe par ce processus.
*/
const CACHE_MS = 30_000
let cache: { value: BpayConnection | null; at: number } | null = null

export function invalidateBpayConnectionCache(): void {
  cache = null
}

async function readStored() {
  return db.appSetting.findUnique({ where: { key: BPAY_SETTING_KEY } })
}

/** La connexion complète, mot de passe déchiffré. `null` si non configurée. */
export async function getBpayConnection(): Promise<BpayConnection | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value

  const setting = await readStored()
  let value: BpayConnection | null = null
  if (setting) {
    const stored = setting.value as Stored
    try {
      value = { ...stored, password: decryptSecret(stored.password) }
    } catch {
      // ENCRYPTION_KEY a changé : la connexion est inutilisable, on la traite
      // comme absente plutôt que de faire échouer chaque balayage.
      value = null
    }
  }

  cache = { value, at: Date.now() }
  return value
}

export async function getBpayConnectionSummary(): Promise<BpayConnectionSummary | null> {
  const setting = await readStored()
  if (!setting) return null
  const { password, ...rest } = setting.value as Stored
  return {
    ...rest,
    passwordSet: Boolean(password),
    updatedAt: setting.updatedAt,
    updatedBy: setting.updatedBy,
  }
}

/** Le mot de passe déjà enregistré, pour un formulaire laissé vide. */
export async function getStoredBpayPassword(): Promise<string | null> {
  const setting = await readStored()
  if (!setting) return null
  try {
    return decryptSecret((setting.value as Stored).password)
  } catch {
    return null
  }
}

export function sslOption(ssl: BpaySsl) {
  if (ssl === 'off') return false
  return { rejectUnauthorized: ssl === 'strict' }
}

/**
 * Ouvre une connexion éphémère, en lecture seule, et vérifie que la base
 * répond. On n'enregistre jamais une connexion sans l'avoir éprouvée.
 */
export async function testBpayConnection(
  connection: BpayConnection,
): Promise<{ ok: true; tables: number } | { ok: false; error: string }> {
  let conn: mariadb.Connection | null = null
  try {
    conn = await mariadb.createConnection({
      host: connection.host,
      port: connection.port,
      user: connection.user,
      password: connection.password,
      database: connection.database,
      ssl: sslOption(connection.ssl),
      connectTimeout: 15_000,
    })
    await conn.query('SET SESSION TRANSACTION READ ONLY')
    const [row] = (await conn.query(
      {
        sql: `SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?`,
        bigIntAsNumber: true,
      },
      [connection.database],
    )) as { n: number }[]
    return { ok: true, tables: row?.n ?? 0 }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Connexion impossible.',
    }
  } finally {
    await conn?.end().catch(() => undefined)
  }
}

export async function saveBpayConnection(
  connection: BpayConnection,
  updatedBy: string,
): Promise<void> {
  const value: Stored = { ...connection, password: encryptSecret(connection.password) }
  await db.appSetting.upsert({
    where: { key: BPAY_SETTING_KEY },
    update: { value, updatedBy },
    create: { key: BPAY_SETTING_KEY, value, updatedBy },
  })
  invalidateBpayConnectionCache()
}

export async function deleteBpayConnection(): Promise<void> {
  await db.appSetting.deleteMany({ where: { key: BPAY_SETTING_KEY } })
  invalidateBpayConnectionCache()
}

/**
 * Pool éphémère pour les scripts d'analyse lancés à la main, sur la connexion
 * enregistrée dans Réglages. Même garde-fou que l'application : lecture seule.
 */
export async function openBpayPool(
  connectionLimit = 2,
): Promise<{ pool: mariadb.Pool; database: string }> {
  const connection = await getBpayConnection()
  if (!connection) {
    throw new Error(
      "Base métier non configurée — renseignez-la dans Réglages → Base métier BPay.",
    )
  }
  const pool = mariadb.createPool({
    host: connection.host,
    port: connection.port,
    user: connection.user,
    password: connection.password,
    database: connection.database,
    ssl: sslOption(connection.ssl),
    connectionLimit,
    connectTimeout: 20_000,
    acquireTimeout: 30_000,
    initSql: 'SET SESSION TRANSACTION READ ONLY',
  })
  return { pool, database: connection.database }
}
