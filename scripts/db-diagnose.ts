/**
 * Diagnostic de saturation des connexions, avec une connexion directe et
 * éphémère — donc indépendante des pools de l'application.
 * Usage : npx tsx scripts/db-diagnose.ts
 */
import 'dotenv/config'

import mariadb from 'mariadb'

const url = new URL(process.env.DATABASE_URL!)

async function main() {
  const started = Date.now()
  const conn = await mariadb.createConnection({
    host: url.hostname,
    port: Number(url.port) || 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    ssl: { rejectUnauthorized: true },
    connectTimeout: 25_000,
  })
  console.log(`Connexion directe établie en ${Date.now() - started} ms\n`)

  const vars: { Variable_name: string; Value: string }[] = await conn.query(
    `SHOW VARIABLES WHERE Variable_name IN
     ('max_connections','max_user_connections','wait_timeout','interactive_timeout')`,
  )
  for (const row of vars) {
    console.log(`  ${row.Variable_name.padEnd(22)} ${row.Value}`)
  }

  const status: { Variable_name: string; Value: string }[] = await conn.query(
    `SHOW STATUS WHERE Variable_name IN
     ('Threads_connected','Threads_running','Connection_errors_max_connections','Aborted_connects')`,
  )
  console.log()
  for (const row of status) {
    console.log(`  ${row.Variable_name.padEnd(34)} ${row.Value}`)
  }

  const byState: { command: string; n: number; oldest: number }[] =
    await conn.query(
      `SELECT COMMAND AS command, COUNT(*) AS n, MAX(TIME) AS oldest
       FROM information_schema.PROCESSLIST
       GROUP BY COMMAND ORDER BY n DESC`,
    )
  console.log('\nConnexions par état :')
  for (const row of byState) {
    console.log(
      `  ${String(row.command).padEnd(12)} ${String(row.n).padStart(4)}  (plus ancienne : ${row.oldest}s)`,
    )
  }

  const byDb: { db: string | null; n: number }[] = await conn.query(
    `SELECT DB AS db, COUNT(*) AS n
     FROM information_schema.PROCESSLIST
     GROUP BY DB ORDER BY n DESC`,
  )
  console.log('\nConnexions par base :')
  for (const row of byDb) {
    console.log(`  ${String(row.db ?? '(aucune)').padEnd(24)} ${row.n}`)
  }

  await conn.end()
}

main().catch((error) => {
  console.error(error.message ?? error)
  process.exit(1)
})
