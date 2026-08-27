/**
 * Vérifie la pagination du portefeuille : découpage, bornes, conservation des
 * filtres et cohérence du total.
 * Usage : npx tsx scripts/check-pagination.ts
 */
import 'dotenv/config'

import { createHash, randomBytes } from 'node:crypto'
import { db } from '../src/lib/db'
import { CLIENTS_PAGE_SIZE, listClientsPage } from '../src/lib/queries'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

const BASE = process.env.APP_URL ?? 'http://localhost:3000'

async function main() {
  const first = await listClientsPage({}, 1)

  check(
    'La première page est renvoyée',
    first.page === 1,
    `${first.total} dossiers, ${first.pageCount} page(s) de ${first.pageSize}`,
  )
  check(
    'Elle ne dépasse pas la taille de page',
    first.clients.length <= CLIENTS_PAGE_SIZE,
    `${first.clients.length} dossiers`,
  )
  check(
    'Le nombre de pages correspond au total',
    first.pageCount === Math.max(1, Math.ceil(first.total / first.pageSize)),
  )

  if (first.pageCount > 1) {
    const second = await listClientsPage({}, 2)
    check('La deuxième page est renvoyée', second.page === 2)

    const idsFirst = new Set(first.clients.map((c) => c.id))
    const overlap = second.clients.filter((c) => idsFirst.has(c.id))
    check(
      'Aucun dossier n’apparaît sur deux pages',
      overlap.length === 0,
      `${overlap.length} doublon(s)`,
    )

    const last = await listClientsPage({}, first.pageCount)
    check(
      'La dernière page contient le reste',
      last.clients.length ===
        first.total - (first.pageCount - 1) * first.pageSize,
      `${last.clients.length} dossier(s)`,
    )
  } else {
    console.log('  (une seule page — tests de recouvrement ignorés)')
  }

  // ------------------------------------------------------------- Bornes
  const beyond = await listClientsPage({}, first.pageCount + 50)
  check(
    'Une page hors bornes ramène sur la dernière',
    beyond.page === first.pageCount,
    'plutôt qu’une liste vide sans explication',
  )
  const zero = await listClientsPage({}, 0)
  check('Une page nulle ramène sur la première', zero.page === 1)
  const negative = await listClientsPage({}, -3)
  check('Une page négative ramène sur la première', negative.page === 1)

  // ------------------------------------------------- Filtre et pagination
  const filtered = await listClientsPage({ stage: 'PRODUCTION' }, 1)
  check(
    'Le total suit le filtre appliqué',
    filtered.total <= first.total,
    `${filtered.total} en production sur ${first.total}`,
  )
  check(
    'Tous les dossiers de la page respectent le filtre',
    filtered.clients.every((c) => c.stage === 'PRODUCTION'),
  )

  // ------------------------------------------------------ Rendu de la page
  const admin = await db.user.findFirst({
    where: { isActive: true },
    select: { id: true },
  })
  const token = randomBytes(32).toString('base64url')
  await db.session.create({
    data: {
      userId: admin!.id,
      tokenHash: createHash('sha256').update(token).digest('hex'),
      expiresAt: new Date(Date.now() + 300_000),
      userAgent: 'pagination-test',
    },
  })

  try {
    const cookie = `supporth24_session=${token}`
    const page2 = await fetch(`${BASE}/clients?page=2`, {
      headers: { cookie },
      redirect: 'manual',
    })
    check('La page 2 répond', page2.status === 200, String(page2.status))

    // React insère des séparateurs <!-- --> entre nœuds de texte : on les
    // retire avant de chercher une phrase, sinon aucune ne correspond jamais.
    const html = (await page2.text()).replaceAll('<!-- -->', '')

    check(
      'La barre de pagination est rendue',
      html.includes('aria-label="Pagination"'),
    )
    const summary = html.match(/(\d+)–(\d+)<\/span>\s*sur (\d+) dossiers/)
    check(
      'Le résumé « x–y sur n » est affiché',
      summary !== null,
      summary ? summary[0].replace('</span>', '') : 'absent',
    )
    check(
      'La page 2 commence après la taille de page',
      summary !== null && Number(summary[1]) === CLIENTS_PAGE_SIZE + 1,
      summary ? `commence à ${summary[1]}` : '',
    )
    check(
      'La page courante est signalée aux lecteurs d’écran',
      html.includes('aria-current="page"'),
    )

    const withFilter = await fetch(`${BASE}/clients?stage=PRODUCTION&page=2`, {
      headers: { cookie },
      redirect: 'manual',
    })
    const filteredHtml = await withFilter.text()
    check(
      'Les liens de page conservent le filtre',
      !filteredHtml.includes('page=2') ||
        filteredHtml.includes('stage=PRODUCTION'),
      'sinon changer de page repartirait sur tout le portefeuille',
    )
  } finally {
    await db.session.deleteMany({ where: { userAgent: 'pagination-test' } })
  }

  await db.$disconnect()

  if (failures > 0) {
    console.error(`\n${failures} vérification(s) en échec.`)
    process.exit(1)
  }
  console.log('\nPagination conforme.')
}

main().catch(async (error) => {
  console.error(error)
  await db.$disconnect()
  process.exit(1)
})
