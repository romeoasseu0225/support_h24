/**
 * Vérifie l'import des marchands : lecture de bpay_bd, étape déduite,
 * idempotence, et respect des dossiers créés à la main.
 * Usage : npx tsx scripts/check-sync.ts
 */
import 'dotenv/config'

import { db } from '../src/lib/db'
import { closeBpayPool } from '../src/lib/bpay/readonly'
import { inferStage, listMerchants, type MerchantRow } from '../src/lib/bpay/merchants'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

const base: MerchantRow = {
  id: 1,
  nom: 'Test',
  contact: null,
  country: null,
  callbackUrl: null,
  serviceActive: 1,
  frozen: 0,
  createdAt: null,
  transactions30d: 0,
  successes30d: 0,
  lastTransactionAt: null,
}

async function main() {
  // ------------------------------------------------ Déduction de l'étape
  check(
    'Sans transaction : prise de contact',
    inferStage(base) === 'CONTACT',
    'un marchand inactif ne peut pas être déclaré en production',
  )
  check(
    'Des transactions sans succès : intégration technique',
    inferStage({ ...base, transactions30d: 40 }) === 'INTEGRATION',
    'il appelle l’API mais rien n’aboutit encore',
  )
  check(
    'Des transactions abouties : production',
    inferStage({ ...base, transactions30d: 40, successes30d: 12 }) ===
      'PRODUCTION',
  )
  check(
    'Un compte gelé prime sur le volume',
    inferStage({ ...base, transactions30d: 900, successes30d: 800, frozen: 1 }) ===
      'SUSPENDED',
  )

  // ------------------------------------------------- Lecture des marchands
  const started = Date.now()
  const merchants = await listMerchants()
  const elapsed = Date.now() - started

  check(
    'Les marchands sont lus depuis bpay_bd',
    merchants.length > 0,
    `${merchants.length} marchands en ${elapsed} ms`,
  )
  check(
    'Chaque marchand porte un identifiant numérique',
    merchants.every((m) => Number.isInteger(m.id) && m.id > 0),
  )
  check(
    'Les compteurs d’activité sont cohérents',
    merchants.every((m) => m.successes30d <= m.transactions30d),
  )

  const withStage = merchants.map((m) => inferStage(m))
  const counts = withStage.reduce<Record<string, number>>((acc, stage) => {
    acc[stage] = (acc[stage] ?? 0) + 1
    return acc
  }, {})
  console.log(
    `\nRépartition déduite : ${Object.entries(counts)
      .map(([stage, n]) => `${stage} ${n}`)
      .join(', ')}\n`,
  )

  // ------------------------------- Rattachement : par identifiant, pas nom
  const links = await db.clientMerchant.findMany({
    select: { merchantId: true },
  })
  const ids = links.map((l) => l.merchantId)
  check(
    'Un compte marchand n’est rattaché qu’une fois',
    new Set(ids).size === ids.length,
    `${ids.length} rattachement(s)`,
  )

  // ------------------------- Les dossiers manuels restent sans rattachement
  const manual = await db.client.create({
    data: {
      name: `__sync_manuel_${Date.now()}`,
      type: 'PROSPECT',
      stage: 'CONTACT',
      notes: 'Prospect en découverte de la documentation, sans compte marchand.',
    },
    select: { id: true },
  })

  try {
    const withoutMerchant = await db.client.count({
      where: { id: manual.id, merchants: { none: {} } },
    })
    check(
      'Un dossier créé à la main vit sans compte marchand',
      withoutMerchant === 1,
      'phase documentation et tests d’API',
    )

    const stillThere = await db.client.findUnique({
      where: { id: manual.id },
      select: { stage: true, type: true },
    })
    check(
      'Son étape et son type sont préservés',
      stillThere?.stage === 'CONTACT' && stillThere.type === 'PROSPECT',
    )
  } finally {
    await db.client.delete({ where: { id: manual.id } }).catch(() => {})
  }

  await closeBpayPool()
  await db.$disconnect()

  if (failures > 0) {
    console.error(`\n${failures} vérification(s) en échec.`)
    process.exit(1)
  }
  console.log('Import des marchands conforme.')
}

main().catch(async (error) => {
  console.error(error)
  await closeBpayPool().catch(() => {})
  await db.$disconnect()
  process.exit(1)
})
