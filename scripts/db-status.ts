/**
 * Liste les tables réellement présentes dans la base et leur nombre de lignes.
 * Usage : npx tsx scripts/db-status.ts
 */
import 'dotenv/config'

import { db } from '../src/lib/db'

type TableRow = { name: string }

async function main() {
  const [base] = await db.$queryRaw<{ name: string }[]>`
    SELECT current_database() AS name
  `
  console.log(`Base : ${base?.name}\n`)

  const tables = await db.$queryRaw<TableRow[]>`
    SELECT table_name AS name
    FROM information_schema.tables
    WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'
      AND table_name <> '_prisma_migrations'
    ORDER BY table_name
  `

  if (tables.length === 0) {
    console.log('Aucune table — lancez `npm run db:deploy`.')
    return
  }

  for (const { name } of tables) {
    // Le nom vient d'information_schema, pas d'une entrée utilisateur.
    const [row] = await db.$queryRawUnsafe<{ n: bigint }[]>(
      `SELECT COUNT(*) AS n FROM "${name.replaceAll('"', '""')}"`,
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
