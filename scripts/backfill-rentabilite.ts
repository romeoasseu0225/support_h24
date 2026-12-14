/**
 * Remplit l'agrégat quotidien à partir de la base métier.
 *
 * À lancer une fois à l'installation, puis seulement si l'on veut remonter plus
 * loin dans le temps. Au quotidien, l'écran rafraîchit tout seul les derniers
 * jours ; il n'y a rien à planifier.
 *
 * Usage : npx tsx scripts/backfill-rentabilite.ts [mois]
 *         npm run rentabilite:backfill -- 24
 */
import 'dotenv/config'

import { db } from '../src/lib/db'
import { closeBpayPool, proactiveDetectionAvailable } from '../src/lib/bpay/readonly'
import { dailyCoverage, syncDailyRange, utcDay } from '../src/lib/bpay/aggregate'

const DAY_MS = 86_400_000

function frenchDate(date: Date | null): string {
  return date ? date.toISOString().slice(0, 10) : '—'
}

async function main() {
  if (!(await proactiveDetectionAvailable())) {
    console.log('Base métier non configurée (Réglages) — rien à synchroniser.')
    return
  }

  const months = Number(process.argv[2] ?? 24)
  if (!Number.isFinite(months) || months < 1 || months > 60) {
    console.error('Nombre de mois attendu entre 1 et 60.')
    process.exit(1)
  }

  const before = await dailyCoverage()
  console.log(
    `Agrégat actuel : ${before.rows.toLocaleString('fr-FR')} lignes, du ${frenchDate(before.from)} au ${frenchDate(before.to)}.\n`,
  )

  const today = utcDay(new Date())
  const to = new Date(today.getTime() + DAY_MS)
  const from = new Date(today)
  from.setUTCMonth(from.getUTCMonth() - months)

  console.log(
    `Reprise de ${frenchDate(from)} à ${frenchDate(today)} — ${months} mois.`,
  )
  console.log('Chaque passe couvre 30 jours et reste sous le plafond de la base.\n')

  const started = Date.now()
  // Par tranches d'un mois plutôt qu'en un seul appel : on voit l'avancement,
  // et une interruption ne fait pas tout recommencer.
  let done = 0

  for (let index = 0; index < months; index += 1) {
    const chunkFrom = new Date(from)
    chunkFrom.setUTCMonth(chunkFrom.getUTCMonth() + index)
    const chunkTo = new Date(from)
    chunkTo.setUTCMonth(chunkTo.getUTCMonth() + index + 1)

    const bounded = new Date(Math.min(chunkTo.getTime(), to.getTime()))
    if (bounded <= chunkFrom) continue

    const result = await syncDailyRange(chunkFrom, bounded)
    done += result.rows

    const label = chunkFrom.toLocaleDateString('fr-FR', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })
    console.log(
      `  ${label.padEnd(18)} ${String(result.rows).padStart(5)} lignes  ${String(result.ms).padStart(6)} ms`,
    )
  }

  const after = await dailyCoverage()
  console.log(
    `\n${done.toLocaleString('fr-FR')} lignes écrites en ${Math.round((Date.now() - started) / 1000)} s.`,
  )
  console.log(
    `Agrégat : ${after.rows.toLocaleString('fr-FR')} lignes, du ${frenchDate(after.from)} au ${frenchDate(after.to)}.`,
  )
}

main()
  .then(async () => {
    await closeBpayPool()
    await db.$disconnect()
  })
  .catch(async (error) => {
    console.error(error)
    await closeBpayPool()
    await db.$disconnect()
    process.exit(1)
  })
