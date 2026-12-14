/**
 * Exploration en LECTURE SEULE de la base métier bpay_bd.
 * N'écrit rien : on découvre le schéma avant de concevoir quoi que ce soit.
 * Usage : npx tsx scripts/inspect-bpay-db.ts [table...]
 */
import 'dotenv/config'

import mariadb from 'mariadb'

const url = new URL(process.env.BPAY_DATABASE_URL!)

const pool = mariadb.createPool({
  host: url.hostname,
  port: Number(url.port) || 3306,
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  ssl: { rejectUnauthorized: true },
  connectionLimit: 2,
  connectTimeout: 20_000,
  acquireTimeout: 30_000,
})

const TARGET = process.env.BPAY_DB_NAME ?? 'bpay_bd'

async function main() {
  const conn = await pool.getConnection()

  try {
    const databases: { Database: string }[] = await conn.query('SHOW DATABASES')
    console.log('Bases visibles par cet utilisateur :')
    for (const row of databases) console.log(`  - ${row.Database}`)

    const exists = databases.some((row) => row.Database === TARGET)
    if (!exists) {
      console.log(
        `\n⚠ La base « ${TARGET} » n'est pas visible avec ces identifiants.`,
      )
      return
    }

    const tables: Record<string, string>[] = await conn.query(
      `SELECT TABLE_NAME AS name, TABLE_ROWS AS approxRows
       FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'
       ORDER BY TABLE_NAME`,
      [TARGET],
    )

    console.log(`\n${tables.length} tables dans ${TARGET} :`)
    for (const table of tables) {
      console.log(`  ${table.name.padEnd(34)} ~${table.approxRows ?? 0} lignes`)
    }

    // Colonnes des tables demandées (par défaut celles qui nous intéressent).
    const wanted =
      process.argv.slice(2).length > 0
        ? process.argv.slice(2)
        : ['transactions', 'api_log']

    for (const name of wanted) {
      const columns: Record<string, unknown>[] = await conn.query(
        `SELECT COLUMN_NAME AS col, COLUMN_TYPE AS type, IS_NULLABLE AS nullable,
                COLUMN_KEY AS keyType, COLUMN_COMMENT AS comment
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
         ORDER BY ORDINAL_POSITION`,
        [TARGET, name],
      )

      if (columns.length === 0) {
        console.log(`\n⚠ Table « ${name} » absente de ${TARGET}.`)
        continue
      }

      console.log(`\n── ${name} (${columns.length} colonnes) ──`)
      for (const column of columns) {
        const key = column.keyType ? ` [${column.keyType}]` : ''
        const comment = column.comment ? `  // ${column.comment}` : ''
        console.log(
          `  ${String(column.col).padEnd(28)} ${String(column.type).padEnd(24)}${key}${comment}`,
        )
      }

      const indexes: Record<string, unknown>[] = await conn.query(
        `SELECT INDEX_NAME AS name, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols
         FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
         GROUP BY INDEX_NAME`,
        [TARGET, name],
      )
      console.log(`  Index : ${indexes.map((i) => `${i.name}(${i.cols})`).join(', ')}`)
    }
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
