'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { db } from '@/lib/db'
import { requireRole } from '@/lib/auth'
import { encryptSecret, decryptSecret } from '@/lib/crypto'
import {
  detectSlackMode,
  verifySlackCredentials,
  type SlackConfig,
} from '@/lib/channels/slack'
import { sendSlackTest } from '@/lib/notify'
import { setAiEnabled } from '@/lib/ai/settings'

export type SettingsState = { error?: string; success?: string }

const slackSchema = z.object({
  // Vide = on conserve les identifiants déjà enregistrés.
  // Accepte une URL de webhook ou un jeton de bot : le mode est déduit.
  secret: z.string().trim(),
  channelId: z.string().trim().optional(),
  channelName: z.string().trim().optional(),
  newFollowUps: z.string().optional(),
  escalations: z.string().optional(),
  criticalBlockers: z.string().optional(),
  proactiveAlerts: z.string().optional(),
  mentionMode: z.enum(['NONE', 'HERE', 'CHANNEL', 'ADMINS']),
  minSeverity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  enabled: z.string().optional(),
})

export async function saveSlackSettings(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  await requireRole('ADMIN')

  const parsed = slackSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Champs invalides' }
  }

  const data = parsed.data
  const existing = await db.channelConnection.findUnique({
    where: { type: 'SLACK' },
  })

  let secret = data.secret
  if (!secret) {
    if (!existing) {
      return {
        error:
          "Collez l'URL du webhook Slack (https://hooks.slack.com/services/…) ou un jeton de bot (xoxb-…).",
      }
    }
    try {
      const stored = JSON.parse(decryptSecret(existing.credentials)) as {
        webhookUrl?: string
        botToken?: string
      }
      secret = stored.webhookUrl ?? stored.botToken ?? ''
    } catch {
      return {
        error:
          "Les identifiants enregistrés sont illisibles — ENCRYPTION_KEY a peut-être changé. Saisissez-les à nouveau.",
      }
    }
  }

  const mode = detectSlackMode(secret)
  if (!mode) {
    return {
      error:
        "Format non reconnu — attendu : une URL https://hooks.slack.com/services/… ou un jeton xoxb-…",
    }
  }

  if (mode === 'BOT' && !/^[CGD][A-Z0-9]{8,}$/i.test(data.channelId ?? '')) {
    return {
      error:
        "En mode jeton de bot, l'identifiant du canal est requis (il commence par C).",
    }
  }

  // On ne stocke jamais des identifiants sans les avoir éprouvés : sinon la
  // panne n'apparaîtrait qu'au premier incident réel. Pour un webhook, cela
  // implique d'envoyer un message — c'est le seul contrôle possible.
  const check = await verifySlackCredentials(secret)
  if (!check.ok) {
    return { error: check.error }
  }

  const enabled = data.enabled === 'on'
  const config: SlackConfig = {
    mode,
    channelId: mode === 'BOT' ? data.channelId!.toUpperCase() : undefined,
    channelName: data.channelName || undefined,
    alerts: {
      newFollowUps: data.newFollowUps === 'on',
      escalations: data.escalations === 'on',
      criticalBlockers: data.criticalBlockers === 'on',
      proactiveAlerts: data.proactiveAlerts === 'on',
    },
    mentionMode: data.mentionMode,
    minSeverity: data.minSeverity,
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

  revalidatePath('/reglages')
  return {
    success: enabled
      ? `Connecté à ${check.label} par ${mode === 'WEBHOOK' ? 'webhook' : 'jeton de bot'}. Les alertes sont actives.`
      : `Configuration enregistrée pour ${check.label}, alertes désactivées.`,
  }
}

export async function testSlackConnection(): Promise<SettingsState> {
  await requireRole('ADMIN')

  const connection = await db.channelConnection.findUnique({
    where: { type: 'SLACK' },
  })

  if (!connection || connection.status !== 'ACTIVE') {
    return {
      error: 'Activez d’abord les alertes, puis réessayez.',
    }
  }

  const sent = await sendSlackTest()
  if (!sent) {
    const fresh = await db.channelConnection.findUnique({
      where: { type: 'SLACK' },
      select: { lastError: true },
    })
    return {
      error:
        fresh?.lastError ??
        "Envoi impossible — vérifiez que le webhook est toujours valide, ou que le bot est bien invité dans le canal.",
    }
  }

  revalidatePath('/reglages')
  return { success: 'Message de test envoyé — vérifiez votre canal Slack.' }
}

/**
 * Couper l'IA est une décision qui engage tout l'espace de travail et la
 * dépense associée : elle est réservée au super administrateur, pas aux
 * administrateurs ordinaires.
 */
export async function toggleAi(enabled: boolean): Promise<SettingsState> {
  const user = await requireRole('SUPER_ADMIN')

  await setAiEnabled(enabled, user.email)

  revalidatePath('/', 'layout')
  return {
    success: enabled
      ? "Analyse IA réactivée pour l'ensemble de l'équipe."
      : "Analyse IA désactivée : plus aucun appel au modèle ne sera émis.",
  }
}

export async function disconnectSlack(): Promise<void> {
  await requireRole('ADMIN')
  await db.channelConnection.deleteMany({ where: { type: 'SLACK' } })
  revalidatePath('/reglages')
}
