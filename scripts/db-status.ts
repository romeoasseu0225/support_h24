/**
 * Liste les tables réellement présentes dans la base et leur nombre de lignes.
 * Usage : npx tsx scripts/db-status.ts
 */
import 'dotenv/config'

import { db } from '../src/lib/db'

type TableRow = { name: string }

async function main() {
  const database = new URL(process.env.DATABASE_URL!).pathname.slice(1)
  console.log(`Base : ${database}\n`)

  const tables = await db.$queryRaw<TableRow[]>`
    SELECT TABLE_NAME AS name
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'
    ORDER BY TABLE_NAME
  `

  if (tables.length === 0) {
    console.log('Aucune table — lancez `npm run db:push`.')
    return
  }

  for (const { name } of tables) {
    // Le nom vient d'information_schema, pas d'une entrée utilisateur.
    const [row] = await db.$queryRawUnsafe<{ n: bigint }[]>(
      `SELECT COUNT(*) AS n FROM \`${name}\``,
    )
    console.log(`  ${name.padEnd(24)} ${String(row?.n ?? 0).padStart(5)} ligne(s)`)
  }

  console.log(`\n${tables.length} tables présentes.`)
}

main()
  .then(() => db.$disconnect())
  .catch(async (error) => {
    console.error(error)
    await db.$disconnect()
    process.exit(1)
  })
