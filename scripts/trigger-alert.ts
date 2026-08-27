/**
 * Envoie une alerte de démonstration dans le canal Slack configuré, avec des
 * anomalies réellement relevées sur la base métier.
 *
 * Sert à vérifier de bout en bout : mise en forme, mentions, et surtout le
 * seuil de gravité — l'anomalie LOW ci-dessous ne doit PAS apparaître.
 *
 * Usage : npx tsx scripts/trigger-alert.ts
 */
import 'dotenv/config'

import { notifyProactiveAlerts } from '../src/lib/notify'
import { db } from '../src/lib/db'

async function main() {
  const sent = await notifyProactiveAlerts([
    {
      title: '176 transactions figées depuis plus de 30 min',
      merchantName: 'TUMANI TECH – SMC LTD (SENEGAL)',
      severity: 'CRITICAL',
    },
    {
      title: "Taux d'échec à 100 % aujourd'hui (habituellement 43 %)",
      merchantName: 'TUMANI TECH – SMC LTD',
      severity: 'CRITICAL',
    },
    {
      title: '625 paiements réussis sans notification envoyée',
      merchantName: 'AJAX MICRO CREDIT LIMITED',
      severity: 'HIGH',
    },
    {
      title: 'Anomalie mineure — doit être filtrée par le seuil',
      merchantName: 'Marchand de faible volume',
      severity: 'LOW',
    },
  ])

  console.log(
    sent
      ? '✔ Alerte envoyée dans Slack (l’anomalie LOW a été filtrée).'
      : '✘ Rien envoyé — canal inactif, ou seuil trop haut.',
  )

  const connection = await db.channelConnection.findUnique({
    where: { type: 'SLACK' },
    select: { lastUsedAt: true, lastError: true },
  })
  if (connection?.lastError) {
    console.log(`  Dernière erreur : ${connection.lastError}`)
  }
  if (connection?.lastUsedAt) {
    console.log(`  Dernier envoi : ${connection.lastUsedAt.toISOString()}`)
  }

  await db.$disconnect()
}

main().catch(async (error) => {
  console.error(error)
  await db.$disconnect()
  process.exit(1)
})
