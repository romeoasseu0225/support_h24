/**
 * Vérifie le cycle complet de la détection proactive contre les deux bases :
 * lecture seule sur bpay_bd, écriture des alertes dans support_management_db,
 * et absence de doublon quand le balayage est relancé.
 * Usage : npx tsx scripts/check-proactive.ts
 */
import 'dotenv/config'

import { db } from '../src/lib/db'
import { closeBpayPool } from '../src/lib/bpay/readonly'
import { runProactiveScan } from '../src/lib/proactive'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

function startOfToday(): Date {
  const date = new Date()
  date.setUTCHours(0, 0, 0, 0)
  return date
}

async function main() {
  const before = await db.proactiveAlert.count()

  // 1. Premier balayage.
  const first = await runProactiveScan()
  check('Balayage exécuté', !first.skipped)
  check(
    'Des anomalies sont détectées sur la journée',
    first.detected > 0,
    `${first.detected} détectée(s), ${first.created} nouvelle(s)`,
  )

  const afterFirst = await db.proactiveAlert.count()
  check(
    'Les alertes sont bien enregistrées',
    afterFirst === before + first.created,
    `${before} → ${afterFirst}`,
  )

  // 2. Second balayage immédiat : rien de neuf ne doit apparaître.
  const second = await runProactiveScan()
  check(
    'Un second passage ne crée aucun doublon',
    second.created === 0,
    `${second.created} création(s), ${second.updated} actualisation(s)`,
  )

  const afterSecond = await db.proactiveAlert.count()
  check(
    'Le nombre total est inchangé',
    afterSecond === afterFirst,
    `${afterFirst} → ${afterSecond}`,
  )

  // 3. Une alerte déjà traitée ne doit pas être rouverte.
  const sample = await db.proactiveAlert.findFirst({
    where: { detectedOn: { gte: startOfToday() }, status: 'NEW' },
    select: { id: true },
  })

  if (sample) {
    await db.proactiveAlert.update({
      where: { id: sample.id },
      data: { status: 'DISMISSED' },
    })
    await runProactiveScan()
    const after = await db.proactiveAlert.findUnique({
      where: { id: sample.id },
      select: { status: true },
    })
    check(
      'Une alerte écartée reste écartée après un nouveau balayage',
      after?.status === 'DISMISSED',
      String(after?.status),
    )
    await db.proactiveAlert.update({
      where: { id: sample.id },
      data: { status: 'NEW' },
    })
  } else {
    console.log('  (aucune alerte NEW pour tester la persistance du traitement)')
  }

  // 4. Répartition, pour vérifier que les détecteurs remontent bien du varié.
  const byKind = await db.proactiveAlert.groupBy({
    by: ['kind'],
    where: { detectedOn: { gte: startOfToday() } },
    _count: { _all: true },
  })
  console.log('\nAlertes du jour par type :')
  for (const row of byKind) {
    console.log(`  ${row.kind.padEnd(24)} ${row._count._all}`)
  }

  const linked = await db.proactiveAlert.count({
    where: { detectedOn: { gte: startOfToday() }, clientId: { not: null } },
  })
  const total = await db.proactiveAlert.count({
    where: { detectedOn: { gte: startOfToday() } },
  })
  console.log(
    `\n${linked}/${total} alertes rattachées à un dossier de suivi ` +
      `(le rattachement compte marchand → client se fait depuis l'écran Alertes).`,
  )

  await closeBpayPool()
  await db.$disconnect()

  if (failures > 0) {
    console.error(`\n${failures} vérification(s) en échec.`)
    process.exit(1)
  }
  console.log('\nDétection proactive conforme.')
}

main().catch(async (error) => {
  console.error(error)
  await closeBpayPool().catch(() => {})
  await db.$disconnect()
  process.exit(1)
})
