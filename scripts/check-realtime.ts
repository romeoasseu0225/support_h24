/**
 * Vérifie la chaîne temps réel : la sonde, sa logique de déclenchement, et le
 * flux SSE (authentification, en-têtes, premier message).
 * Usage : npx tsx scripts/check-realtime.ts
 */
import 'dotenv/config'

import { createHash, randomBytes } from 'node:crypto'
import { db } from '../src/lib/db'
import { comparePulse, readPulse, type Pulse } from '../src/lib/bpay/probe'
import { closeBpayPool } from '../src/lib/bpay/readonly'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

const BASE = process.env.APP_URL ?? 'http://localhost:3000'

const base: Pulse = { lastId: 1000, stuck: 5, failed: 100, total: 500 }

async function main() {
  // ------------------------------------------------------------- La sonde
  // Le premier appel paie l'ouverture de connexion TLS vers Azure ; c'est le
  // temps à chaud qui compte, puisque le surveillant garde le pool ouvert.
  const coldStart = Date.now()
  await readPulse()
  const cold = Date.now() - coldStart

  const started = Date.now()
  const pulse = await readPulse()
  const elapsed = Date.now() - started

  // Le seuil se mesure par rapport à l'intervalle de sonde, pas dans l'absolu :
  // la base est distante et partagée, les temps varient d'un facteur dix selon
  // la charge. Ce qui doit rester vrai, c'est qu'une sonde finit très
  // largement avant la suivante.
  const intervalMs = Number(process.env.WATCHER_INTERVAL_MS ?? 30_000)
  const budget = intervalMs / 5

  check(
    `La sonde reste sous le cinquième de son intervalle (${budget / 1000} s)`,
    elapsed < budget,
    `${elapsed} ms à chaud, ${cold} ms au premier appel (poignée de main TLS)`,
  )
  check(
    'Elle rend des compteurs cohérents',
    pulse.total >= 0 && pulse.failed <= pulse.total && pulse.stuck >= 0,
    `${pulse.total} transactions, ${pulse.stuck} figées, ${pulse.failed} en échec`,
  )

  // ------------------------------------------- La logique de déclenchement
  check(
    'Premier relevé : balayage déclenché',
    comparePulse(null, base).changed,
  )
  check(
    'État identique : aucun balayage',
    !comparePulse(base, base).changed,
    'c’est tout l’intérêt de la sonde',
  )
  check(
    'Une seule transaction figée de plus déclenche',
    comparePulse(base, { ...base, stuck: 6 }).changed,
    'un client potentiellement lésé suffit',
  )
  check(
    'Quelques échecs de plus ne déclenchent pas',
    !comparePulse(base, { ...base, failed: 110 }).changed,
    'sur du mobile money, les échecs montent en permanence',
  )
  check(
    'Un saut d’échecs déclenche',
    comparePulse(base, { ...base, failed: 130 }).changed,
  )
  check(
    'Un compteur qui recule déclenche (changement de journée)',
    comparePulse(base, { ...base, lastId: 5 }).changed,
  )
  check(
    'Des transactions figées en moins ne déclenchent pas',
    !comparePulse(base, { ...base, stuck: 2 }).changed,
    'une résolution n’appelle pas d’alerte',
  )

  // ---------------------------------------------------------- Le flux SSE
  const anon = await fetch(`${BASE}/api/alertes/stream`)
  check('Le flux exige une session', anon.status === 401, String(anon.status))
  await anon.body?.cancel()

  const admin = await db.user.findFirst({
    where: { isActive: true },
    select: { id: true },
  })
  if (!admin) throw new Error('Aucun utilisateur actif.')

  const token = randomBytes(32).toString('base64url')
  await db.session.create({
    data: {
      userId: admin.id,
      tokenHash: createHash('sha256').update(token).digest('hex'),
      expiresAt: new Date(Date.now() + 600_000),
      userAgent: 'realtime-test',
    },
  })

  try {
    const controller = new AbortController()
    const response = await fetch(`${BASE}/api/alertes/stream`, {
      headers: { cookie: `supporth24_session=${token}` },
      signal: controller.signal,
    })

    check('Le flux répond avec une session', response.status === 200)
    check(
      'Type de contenu SSE',
      (response.headers.get('content-type') ?? '').includes('text/event-stream'),
      response.headers.get('content-type') ?? 'absent',
    )
    check(
      'Mise en cache désactivée',
      (response.headers.get('cache-control') ?? '').includes('no-cache'),
    )
    check(
      'Mise en tampon proxy désactivée',
      response.headers.get('x-accel-buffering') === 'no',
      'sinon nginx retiendrait les événements',
    )

    // Lecture du premier message : il doit décrire l'état du surveillant.
    const reader = response.body!.getReader()
    const { value } = await reader.read()
    const first = new TextDecoder().decode(value)

    check(
      'Le premier message annonce l’état de la surveillance',
      first.startsWith('data: ') && first.includes('"type":"ready"'),
      first.slice(0, 60).replace(/\n/g, ' '),
    )

    // Un même morceau peut porter plusieurs événements séparés par une ligne
    // vide : on ne lit que le premier.
    const firstLine = first.split('\n').find((line) => line.startsWith('data: '))
    const payload = JSON.parse(firstLine!.slice('data: '.length)) as {
      watcher: { active: boolean; intervalMs: number; probes: number }
    }
    check(
      'Le surveillant tourne côté serveur',
      payload.watcher.active,
      payload.watcher.active
        ? `relevé toutes les ${payload.watcher.intervalMs / 1000} s, ${payload.watcher.probes} sonde(s) effectuée(s)`
        : 'inactif — le serveur a-t-il été redémarré ?',
    )

    controller.abort()
    await reader.cancel().catch(() => {})
  } finally {
    await db.session.deleteMany({ where: { userAgent: 'realtime-test' } })
  }

  await closeBpayPool()
  await db.$disconnect()

  if (failures > 0) {
    console.error(`\n${failures} vérification(s) en échec.`)
    process.exit(1)
  }
  console.log('\nChaîne temps réel conforme.')
}

main().catch(async (error) => {
  console.error(error)
  await closeBpayPool().catch(() => {})
  await db.$disconnect()
  process.exit(1)
})
