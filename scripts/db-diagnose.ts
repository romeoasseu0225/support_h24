/**
 * Diagnostic de saturation des connexions, avec une connexion directe et
 * éphémère — donc indépendante des pools de l'application.
 * Passe par DIRECT_URL quand elle existe : le pooler en mode transaction
 * masquerait l'état réel du serveur.
 * Usage : npx tsx scripts/db-diagnose.ts
 */
import 'dotenv/config'

import { Client } from 'pg'

async function main() {
  const started = Date.now()
  const client = new Client({
    connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL,
    connectionTimeoutMillis: 25_000,
  })
  await client.connect()
  console.log(`Connexion directe établie en ${Date.now() - started} ms\n`)

  const { rows: settings } = await client.query<{ name: string; setting: string }>(
    `SELECT name, setting FROM pg_settings
     WHERE name IN ('max_connections', 'idle_in_transaction_session_timeout', 'statement_timeout')
     ORDER BY name`,
  )
  for (const row of settings) {
    console.log(`  ${row.name.padEnd(38)} ${row.setting}`)
  }

  const { rows: byState } = await client.query<{
    state: string | null
    n: number
    oldest: number | null
  }>(
    `SELECT state, COUNT(*)::int AS n,
            EXTRACT(EPOCH FROM MAX(now() - state_change))::int AS oldest
     FROM pg_stat_activity
     WHERE backend_type = 'client backend'
     GROUP BY state ORDER BY n DESC`,
  )
  console.log('\nConnexions par état :')
  for (const row of byState) {
    console.log(
      `  ${String(row.state ?? '(inconnu)').padEnd(28)} ${String(row.n).padStart(4)}  (plus ancienne : ${row.oldest ?? 0}s)`,
    )
  }

  const { rows: byApp } = await client.query<{ app: string; user: string; n: number }>(
    `SELECT COALESCE(NULLIF(application_name, ''), '(sans nom)') AS app,
            usename AS user, COUNT(*)::int AS n
     FROM pg_stat_activity
     WHERE backend_type = 'client backend'
     GROUP BY 1, 2 ORDER BY n DESC`,
  )
  console.log('\nConnexions par application :')
  for (const row of byApp) {
    console.log(`  ${row.app.padEnd(28)} ${row.user.padEnd(20)} ${row.n}`)
  }

  await client.end()
}

main().catch((error) => {
  console.error(error.message ?? error)
  process.exit(1)
})
