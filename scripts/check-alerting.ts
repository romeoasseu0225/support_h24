/**
 * Vérifie la chaîne d'alerte : construction des mentions, seuil de gravité,
 * et protection de la route de balayage automatique.
 * Usage : npx tsx scripts/check-alerting.ts
 */
import 'dotenv/config'

import {
  buildMention,
  SEVERITY_RANK,
  type MinSeverity,
} from '../src/lib/channels/slack'
import { notifyProactiveAlerts } from '../src/lib/notify'
import { db } from '../src/lib/db'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

const BASE = process.env.APP_URL ?? 'http://localhost:3000'

async function main() {
  // ------------------------------------------------------------- Mentions
  check(
    'Mode NONE — aucune mention',
    (await buildMention('NONE', ['U123ABC'])) === '',
  )
  check(
    'Mode HERE — @here',
    (await buildMention('HERE', [])) === '<!here> ',
  )
  check(
    'Mode CHANNEL — @channel',
    (await buildMention('CHANNEL', [])) === '<!channel> ',
  )
  check(
    'Mode ADMINS — chaque admin est cité',
    (await buildMention('ADMINS', ['U123ABC', 'U456DEF'])) ===
      '<@U123ABC> <@U456DEF> ',
  )
  check(
    'Mode ADMINS sans identifiant — repli sur @here plutôt que personne',
    (await buildMention('ADMINS', [])) === '<!here> ',
    'un ping raté est pire qu’un ping large',
  )

  // -------------------------------------------------------- Seuil de gravité
  const order: MinSeverity[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']
  check(
    'Les gravités sont strictement ordonnées',
    order.every(
      (severity, index) =>
        index === 0 || SEVERITY_RANK[severity] > SEVERITY_RANK[order[index - 1]!],
    ),
  )
  check(
    'CRITICAL passe un seuil HIGH',
    SEVERITY_RANK.CRITICAL >= SEVERITY_RANK.HIGH,
  )
  check(
    'LOW ne passe pas un seuil MEDIUM',
    SEVERITY_RANK.LOW < SEVERITY_RANK.MEDIUM,
  )

  // ------------------------------------------- Inertie sans canal configuré
  const slack = await db.channelConnection.findUnique({ where: { type: 'SLACK' } })
  if (!slack || slack.status !== 'ACTIVE') {
    const sent = await notifyProactiveAlerts([
      {
        title: 'Anomalie de test',
        merchantName: 'Marchand de test',
        severity: 'CRITICAL',
      },
    ])
    check('Sans canal Slack actif, rien n’est envoyé et rien ne casse', sent === false)
  } else {
    console.log('  (canal Slack actif — test d’inertie ignoré)')
  }

  check(
    'Liste vide — aucun envoi',
    (await notifyProactiveAlerts([])) === false,
  )

  // --------------------------------------- Protection de la route de balayage
  const secret = process.env.CRON_SECRET
  check('CRON_SECRET configurée', Boolean(secret))

  const noAuth = await fetch(`${BASE}/api/cron/scan`, { method: 'POST' })
  check(
    'Balayage refusé sans secret',
    noAuth.status === 401,
    String(noAuth.status),
  )

  const badAuth = await fetch(`${BASE}/api/cron/scan`, {
    method: 'POST',
    headers: { authorization: 'Bearer mauvais-secret' },
  })
  check(
    'Balayage refusé avec un mauvais secret',
    badAuth.status === 401,
    String(badAuth.status),
  )

  const goodAuth = await fetch(`${BASE}/api/cron/scan`, {
    method: 'POST',
    headers: { authorization: `Bearer ${secret}` },
  })
  const body = (await goodAuth.json()) as {
    ok?: boolean
    detected?: number
    created?: number
    notified?: boolean
  }
  check(
    'Balayage accepté avec le bon secret',
    goodAuth.status === 200 && body.ok === true,
    `${goodAuth.status} — ${body.detected ?? 0} anomalie(s), ${body.created ?? 0} nouvelle(s)`,
  )
  check(
    'La réponse indique si une alerte est partie',
    typeof body.notified === 'boolean',
    `notified=${body.notified}`,
  )

  const admins = await db.user.count({
    where: { role: 'ADMIN', isActive: true, slackUserId: { not: null } },
  })
  console.log(
    `\n${admins} administrateur(s) avec un identifiant Slack renseigné.` +
      (admins === 0
        ? '\n  → en mode « Administrateurs », les alertes retomberont sur @here.'
        : ''),
  )

  await db.$disconnect()

  if (failures > 0) {
    console.error(`\n${failures} vérification(s) en échec.`)
    process.exit(1)
  }
  console.log('\nChaîne d’alerte conforme.')
}

main().catch(async (error) => {
  console.error(error)
  await db.$disconnect()
  process.exit(1)
})
