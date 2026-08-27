/**
 * État des connexions côté serveur MySQL. Utile quand l'application signale
 * « pool timeout » : on distingue alors un pool trop petit d'un serveur saturé.
 * Usage : npx tsx scripts/db-connections.ts
 */
import 'dotenv/config'

import { db } from '../src/lib/db'

async function main() {
  const [limit] = await db.$queryRaw<{ Variable_name: string; Value: string }[]>`
    SHOW VARIABLES LIKE 'max_connections'
  `
  const [used] = await db.$queryRaw<{ Variable_name: string; Value: string }[]>`
    SHOW STATUS LIKE 'Threads_connected'
  `
  const [running] = await db.$queryRaw<{ Variable_name: string; Value: string }[]>`
    SHOW STATUS LIKE 'Threads_running'
  `

  const max = Number(limit?.Value ?? 0)
  const open = Number(used?.Value ?? 0)

  console.log(`max_connections    : ${max}`)
  console.log(`Threads_connected  : ${open}`)
  console.log(`Threads_running    : ${running?.Value}`)
  console.log(
    `Occupation         : ${max > 0 ? Math.round((open / max) * 100) : 0} %`,
  )

  const mine = await db.$queryRaw<
    { id: bigint; user: string; host: string; command: string; time: number }[]
  >`
    SELECT ID AS id, USER AS user, HOST AS host, COMMAND AS command, TIME AS time
    FROM information_schema.PROCESSLIST
    ORDER BY TIME DESC
  `

  console.log(`\nSessions ouvertes : ${mine.length}`)
  for (const row of mine.slice(0, 15)) {
    console.log(
      `  #${row.id} ${row.user.padEnd(12)} ${row.command.padEnd(8)} ${row.time}s`,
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
