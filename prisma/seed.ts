import 'dotenv/config'

import { randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { PrismaMariaDb } from '@prisma/adapter-mariadb'
import { PrismaClient } from '@prisma/client'
import {
  DEFAULT_MILESTONES,
  DEFAULT_SILENCE_SLA_DAYS,
} from '../src/lib/constants'

const url = new URL(process.env.DATABASE_URL!)
const db = new PrismaClient({
  adapter: new PrismaMariaDb({
    host: url.hostname,
    port: Number(url.port) || 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    ssl: { rejectUnauthorized: true },
    connectionLimit: 5,
  }),
})

async function main() {
  // 1. Délais de relance par étape.
  for (const [stage, days] of Object.entries(DEFAULT_SILENCE_SLA_DAYS)) {
    await db.cadenceRule.upsert({
      where: { stage: stage as never },
      update: {},
      create: { stage: stage as never, maxSilenceDays: days },
    })
  }
  console.log(
    `✔ ${Object.keys(DEFAULT_SILENCE_SLA_DAYS).length} règles de relance`,
  )

  // 2. Jalons types d'intégration.
  for (const [index, milestone] of DEFAULT_MILESTONES.entries()) {
    await db.milestoneTemplate.upsert({
      where: { key: milestone.key },
      update: {
        label: milestone.label,
        description: milestone.description,
        stage: milestone.stage,
        position: index,
      },
      create: { ...milestone, position: index },
    })
  }
  console.log(`✔ ${DEFAULT_MILESTONES.length} jalons d'intégration`)

  // 3. Compte administrateur initial.
  const email = process.env.SEED_ADMIN_EMAIL ?? 'admin@bpay.local'
  const existing = await db.user.findUnique({ where: { email } })

  if (existing) {
    console.log(`✔ Administrateur déjà présent : ${email}`)
  } else {
    const password =
      process.env.SEED_ADMIN_PASSWORD ?? randomBytes(9).toString('base64url')

    await db.user.create({
      data: {
        email,
        name: process.env.SEED_ADMIN_NAME ?? 'Administrateur BPay',
        passwordHash: await bcrypt.hash(password, 12),
        role: 'ADMIN',
      },
    })

    console.log('\n────────────────────────────────────────')
    console.log('  Compte administrateur créé')
    console.log(`  E-mail       : ${email}`)
    console.log(`  Mot de passe : ${password}`)
    console.log('  À changer dès la première connexion.')
    console.log('────────────────────────────────────────\n')
  }
}

main()
  .then(() => db.$disconnect())
  .catch(async (error) => {
    console.error(error)
    await db.$disconnect()
    process.exit(1)
  })
