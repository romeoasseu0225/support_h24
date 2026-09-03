/**
 * Vérification de bout en bout : ouvre une session pour l'administrateur,
 * puis charge chaque page authentifiée et contrôle le code HTTP.
 * Usage : npx tsx scripts/smoke.ts
 */
import 'dotenv/config'

import { createHash, randomBytes } from 'node:crypto'
import { PrismaMariaDb } from '@prisma/adapter-mariadb'
import { PrismaClient } from '@prisma/client'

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

const BASE = process.env.APP_URL ?? 'http://localhost:3000'

async function main() {
  const admin = await db.user.findFirst({
    where: { role: 'ADMIN' },
    select: { id: true, email: true },
  })
  if (!admin) throw new Error('Aucun administrateur en base — lancez le seed.')

  const token = randomBytes(32).toString('base64url')
  await db.session.create({
    data: {
      userId: admin.id,
      tokenHash: createHash('sha256').update(token).digest('hex'),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      userAgent: 'smoke-test',
    },
  })

  const cookie = `supporth24_session=${token}`

  // La fiche client porte l'essentiel de l'interface : on en crée une le temps
  // du test plutôt que de dépendre des données réelles.
  const templates = await db.milestoneTemplate.findMany({ select: { id: true } })
  const probe = await db.client.create({
    data: {
      name: `__smoke_${Date.now()}`,
      type: 'CLIENT',
      milestones: { create: templates.map((t) => ({ templateId: t.id })) },
    },
    select: { id: true },
  })

  const routes = [
    '/',
    '/relances',
    '/clients',
    '/clients/nouveau',
    `/clients/${probe.id}`,
    '/alertes',
    '/rentabilite',
    '/rentabilite?g=annee',
    '/guide',
    '/blocages',
    '/equipe',
    '/equipe?onglet=groupes',
    '/profil',
    '/reglages',
  ]
  let failures = 0

  for (const route of routes) {
    const res = await fetch(`${BASE}${route}`, {
      headers: { cookie },
      redirect: 'manual',
    })
    const body = res.ok ? await res.text() : ''
    const isLoginRedirect = res.status === 307 || res.status === 302

    // Une page qui renvoie du HTML mais contient une trace d'erreur serveur
    // passerait le test du seul code HTTP : on regarde aussi le corps.
    const broken =
      body.includes('Application error') ||
      body.includes('Internal Server Error')

    const ok = res.status === 200 && !broken && !isLoginRedirect
    if (!ok) failures += 1

    console.log(
      `${ok ? "✔" : "✘"} ${route.padEnd(26)} ${res.status}${
        isLoginRedirect ? ' (redirigé vers /login)' : broken ? ' (erreur applicative)' : ''
      }`,
    )
  }

  // La page de connexion doit rester accessible sans cookie.
  const anon = await fetch(`${BASE}/login`, { redirect: 'manual' })
  const anonOk = anon.status === 200
  if (!anonOk) failures += 1
  console.log(`${anonOk ? '✔' : '✘'} /login (anonyme)   ${anon.status}`)

  // Et une page protégée doit rediriger sans cookie.
  const guard = await fetch(`${BASE}/clients`, { redirect: 'manual' })
  const guardOk = guard.status === 307 || guard.status === 302
  if (!guardOk) failures += 1
  console.log(
    `${guardOk ? '✔' : '✘'} /clients (anonyme)  ${guard.status} — doit rediriger`,
  )

  await db.session.deleteMany({ where: { userAgent: 'smoke-test' } })
  await db.client.delete({ where: { id: probe.id } })
  await db.$disconnect()

  if (failures > 0) {
    console.error(`\n${failures} vérification(s) en échec.`)
    process.exit(1)
  }
  console.log('\nToutes les pages répondent correctement.')
}

main().catch(async (error) => {
  console.error(error)
  await db.$disconnect()
  process.exit(1)
})
