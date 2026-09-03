/**
 * Vérifie que la navigation et les écrans d'administration s'ouvrent bien selon
 * le rang réel, et non selon une égalité stricte sur « ADMIN ».
 * Usage : npx tsx scripts/check-navigation.ts
 */
import 'dotenv/config'

import { createHash, randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import type { Role } from '@prisma/client'
import { db } from '../src/lib/db'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

const BASE = process.env.APP_URL ?? 'http://localhost:3000'
const STAMP = Date.now()

async function sessionFor(role: Role): Promise<string> {
  const hash = await bcrypt.hash('mot-de-passe-de-test', 4)
  const user = await db.user.create({
    data: {
      email: `__nav_${role.toLowerCase()}_${STAMP}@test.local`,
      name: `Test ${role}`,
      passwordHash: hash,
      role,
    },
    select: { id: true },
  })

  const token = randomBytes(32).toString('base64url')
  await db.session.create({
    data: {
      userId: user.id,
      tokenHash: createHash('sha256').update(token).digest('hex'),
      expiresAt: new Date(Date.now() + 3_600_000),
      userAgent: 'nav-test',
    },
  })
  return `supporth24_session=${token}`
}

async function get(path: string, cookie: string) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { cookie },
    redirect: 'manual',
  })
  return { status: res.status, html: res.ok ? await res.text() : '' }
}

async function main() {
  try {
    // ------------------------------------------------- Super administrateur
    const superCookie = await sessionFor('SUPER_ADMIN')
    const superHome = await get('/', superCookie)

    check('Super admin — le tableau de bord répond', superHome.status === 200)
    check(
      'Super admin — l’onglet Réglages est visible',
      superHome.html.includes('/reglages'),
      'c’était le bug signalé',
    )
    check(
      'Super admin — l’onglet Équipe est visible',
      superHome.html.includes('/equipe'),
    )
    check(
      'Super admin — l’onglet Rentabilité est visible',
      superHome.html.includes('/rentabilite'),
    )
    check(
      'Super admin — voit les relances de toute l’équipe',
      superHome.html.includes("Toutes les relances ouvertes de l'équipe"),
    )

    const superSettings = await get('/reglages', superCookie)
    check(
      'Super admin — la page Réglages s’ouvre',
      superSettings.status === 200,
      String(superSettings.status),
    )
    // Les apostrophes sont échappées en &#x27; dans le HTML servi : on ne
    // cherche donc que des chaînes qui n'en contiennent pas.
    check(
      'Super admin — la section IA est présente',
      superSettings.html.includes('intelligence artificielle'),
    )
    check(
      'Super admin — le bouton de coupure lui est ouvert',
      !superSettings.html.includes(
        'Seul un super administrateur peut modifier ce réglage',
      ),
    )

    // ------------------------------------------- Administrateur ordinaire
    const adminCookie = await sessionFor('ADMIN')
    const adminSettings = await get('/reglages', adminCookie)

    check('Admin — la page Réglages s’ouvre', adminSettings.status === 200)
    check(
      'Admin — l’interrupteur IA lui est refusé',
      adminSettings.html.includes(
        'Seul un super administrateur peut modifier ce réglage',
      ),
    )

    const adminHome = await get('/', adminCookie)
    check(
      'Admin — l’onglet Réglages reste visible',
      adminHome.html.includes('/reglages'),
    )

    // -------------------------------------------------------- Support
    const supportCookie = await sessionFor('SUPPORT')
    const supportHome = await get('/', supportCookie)

    check(
      'Support — le tableau de bord répond',
      supportHome.status === 200,
      String(supportHome.status),
    )
    check(
      'Support — aucun onglet Réglages',
      !supportHome.html.includes('/reglages'),
    )
    check(
      'Support — aucun onglet Équipe',
      !supportHome.html.includes('/equipe'),
    )
    check(
      'Support — aucun onglet Rentabilité',
      !supportHome.html.includes('/rentabilite'),
    )
    // Le guide, lui, est ouvert à tous : le réserver aux administrateurs
    // reviendrait à le cacher à ceux qu'il forme.
    check(
      'Support — l’onglet Guide reste accessible',
      supportHome.html.includes('/guide'),
    )
    check(
      'Support — ne voit que ses propres relances',
      supportHome.html.includes('Les clients qui vous sont assignés'),
    )

    const supportSettings = await get('/reglages', supportCookie)
    check(
      'Support — la page Réglages lui est fermée',
      supportSettings.status === 307 || supportSettings.status === 302,
      String(supportSettings.status),
    )

    // Masquer l'onglet ne protège rien : l'URL reste devinable, et l'écran
    // expose les marges de BPay et les taux reversés aux fournisseurs.
    const supportMargins = await get('/rentabilite', supportCookie)
    check(
      'Support — la page Rentabilité lui est fermée, URL comprise',
      supportMargins.status === 307 || supportMargins.status === 302,
      String(supportMargins.status),
    )
  } finally {
    await db.session.deleteMany({ where: { userAgent: 'nav-test' } })
    await db.user.deleteMany({ where: { email: { contains: '__nav_' } } })
    console.log('\n(comptes de test supprimés)')
  }

  await db.$disconnect()

  if (failures > 0) {
    console.error(`\n${failures} vérification(s) en échec.`)
    process.exit(1)
  }
  console.log('\nNavigation par rôle conforme.')
}

main().catch(async (error) => {
  console.error(error)
  await db.$disconnect()
  process.exit(1)
})
