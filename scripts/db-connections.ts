/**
 * État des connexions côté serveur PostgreSQL. Utile quand l'application
 * signale un délai d'attente de connexion : on distingue alors un pool trop
 * petit d'un serveur saturé.
 * Usage : npx tsx scripts/db-connections.ts
 */
import 'dotenv/config'

import { db } from '../src/lib/db'

async function main() {
  const [limit] = await db.$queryRaw<{ max: number }[]>`
    SELECT current_setting('max_connections')::int AS max
  `
  const [usage] = await db.$queryRaw<{ open: number; active: number }[]>`
    SELECT COUNT(*)::int AS open,
           COUNT(*) FILTER (WHERE state = 'active')::int AS active
    FROM pg_stat_activity
    WHERE backend_type = 'client backend'
  `

  const max = limit?.max ?? 0
  const open = usage?.open ?? 0

  console.log(`max_connections    : ${max}`)
  console.log(`Connexions ouvertes: ${open}`)
  console.log(`Dont actives       : ${usage?.active ?? 0}`)
  console.log(
    `Occupation         : ${max > 0 ? Math.round((open / max) * 100) : 0} %`,
  )

  const sessions = await db.$queryRaw<
    { pid: number; user: string; state: string | null; time: number }[]
  >`
    SELECT pid, usename AS user, state,
           EXTRACT(EPOCH FROM now() - backend_start)::int AS time
    FROM pg_stat_activity
    WHERE backend_type = 'client backend'
    ORDER BY backend_start
  `

  console.log(`\nSessions ouvertes : ${sessions.length}`)
  for (const row of sessions.slice(0, 15)) {
    console.log(
      `  #${row.pid} ${row.user.padEnd(20)} ${String(row.state ?? '?').padEnd(20)} ${row.time}s`,
    )
  }
}

main()
  .then(() => db.$disconnect())
  .catch(async (error) => {
    console.error(error)
    await db.$disconnect()
    process.exit(1)
  })
