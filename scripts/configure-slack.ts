/**
 * Configure le canal Slack depuis la ligne de commande — utile au déploiement,
 * ou quand on n'a pas encore accès à l'écran Réglages.
 *
 * Usage :
 *   npx tsx scripts/configure-slack.ts <url-webhook-ou-jeton> [--off]
 *
 * Les identifiants sont validés auprès de Slack avant d'être chiffrés en base.
 */
import 'dotenv/config'

import { db } from '../src/lib/db'
import { encryptSecret } from '../src/lib/crypto'
import {
  detectSlackMode,
  verifySlackCredentials,
  DEFAULT_ALERT_PREFS,
  type SlackConfig,
} from '../src/lib/channels/slack'

async function main() {
  const secret = process.argv[2]
  const enabled = !process.argv.includes('--off')

  if (!secret) {
    console.error(
      'Usage : npx tsx scripts/configure-slack.ts <url-webhook-ou-jeton> [--off]',
    )
    process.exit(1)
  }

  const mode = detectSlackMode(secret)
  if (!mode) {
    console.error(
      "Format non reconnu — attendu https://hooks.slack.com/services/… ou xoxb-…",
    )
    process.exit(1)
  }

  console.log(`Format détecté : ${mode}. Vérification auprès de Slack…`)
  const check = await verifySlackCredentials(secret)
  if (!check.ok) {
    console.error(`Refusé : ${check.error}`)
    process.exit(1)
  }

  const existing = await db.channelConnection.findUnique({
    where: { type: 'SLACK' },
    select: { config: true },
  })
  const previous = (existing?.config ?? null) as SlackConfig | null

  const config: SlackConfig = {
    mode,
    channelId: mode === 'BOT' ? previous?.channelId : undefined,
    channelName: previous?.channelName,
    // On préserve les réglages déjà en place ; sinon, tout est actif.
    alerts: previous?.alerts ?? DEFAULT_ALERT_PREFS,
    mentionMode: previous?.mentionMode ?? 'ADMINS',
    minSeverity: previous?.minSeverity ?? 'MEDIUM',
  }

  const credentials =
    mode === 'WEBHOOK'
      ? { mode, webhookUrl: secret }
      : { mode, botToken: secret }

  await db.channelConnection.upsert({
    where: { type: 'SLACK' },
    update: {
      credentials: encryptSecret(JSON.stringify(credentials)),
      config: config as never,
      status: enabled ? 'ACTIVE' : 'DISABLED',
      lastError: null,
    },
    create: {
      type: 'SLACK',
      credentials: encryptSecret(JSON.stringify(credentials)),
      config: config as never,
      status: enabled ? 'ACTIVE' : 'DISABLED',
    },
  })

  console.log(
    `\n✔ Slack connecté à ${check.label} (${mode}). ` +
      `Alertes ${enabled ? 'ACTIVES' : 'désactivées'}.`,
  )
  console.log(
    `  Mentions : ${config.mentionMode} · Gravité minimale : ${config.minSeverity}`,
  )
}

main()
  .then(() => db.$disconnect())
  .catch(async (error) => {
    console.error(error)
    await db.$disconnect()
    process.exit(1)
  })
