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
import {
  resolveRecipients,
  sendEmail,
  verifySmtp,
  type EmailConfig,
} from '@/lib/channels/email'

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

// ------------------------------------------------------------------- SMTP

const emailSchema = z.object({
  host: z.string().trim().min(1, 'Serveur SMTP requis'),
  port: z.coerce.number().int().min(1).max(65535),
  secure: z.string().optional(),
  user: z.string().trim(),
  // Vide = on conserve le mot de passe déjà enregistré.
  password: z.string(),
  fromName: z.string().trim().min(1, "Nom d'expéditeur requis"),
  fromAddress: z.email("Adresse d'expédition invalide"),
  recipients: z.string().trim(),
  newFollowUps: z.string().optional(),
  escalations: z.string().optional(),
  criticalBlockers: z.string().optional(),
  proactiveAlerts: z.string().optional(),
  enabled: z.string().optional(),
})

export async function saveEmailSettings(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  await requireRole('ADMIN')

  const parsed = emailSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Champs invalides' }
  }
  const data = parsed.data

  const existing = await db.channelConnection.findUnique({
    where: { type: 'EMAIL' },
  })

  let password = data.password
  if (!password) {
    if (!existing) return { error: 'Renseignez le mot de passe SMTP.' }
    try {
      password = (
        JSON.parse(decryptSecret(existing.credentials)) as { password: string }
      ).password
    } catch {
      return {
        error:
          "Le mot de passe enregistré est illisible — ENCRYPTION_KEY a peut-être changé. Saisissez-le à nouveau.",
      }
    }
  }

  const recipients = data.recipients
    .split(/[,;\s]+/)
    .map((address) => address.trim())
    .filter(Boolean)

  const invalid = recipients.find((address) => !address.includes('@'))
  if (invalid) {
    return { error: `Destinataire invalide : ${invalid}` }
  }

  const settings = {
    host: data.host,
    port: data.port,
    secure: data.secure === 'on',
    user: data.user,
    password,
    fromName: data.fromName,
    fromAddress: data.fromAddress,
    recipients,
  }

  // On n'enregistre jamais des paramètres SMTP sans les avoir éprouvés :
  // verify() authentifie sans envoyer de message, donc sans polluer de boîte.
  const check = await verifySmtp(settings)
  if (!check.ok) return { error: check.error }

  const enabled = data.enabled === 'on'
  const config: EmailConfig = {
    host: settings.host,
    port: settings.port,
    secure: settings.secure,
    user: settings.user,
    fromName: settings.fromName,
    fromAddress: settings.fromAddress,
    recipients,
    alerts: {
      newFollowUps: data.newFollowUps === 'on',
      escalations: data.escalations === 'on',
      criticalBlockers: data.criticalBlockers === 'on',
      proactiveAlerts: data.proactiveAlerts === 'on',
    },
  }

  await db.channelConnection.upsert({
    where: { type: 'EMAIL' },
    update: {
      credentials: encryptSecret(JSON.stringify({ password })),
      config: config as never,
      status: enabled ? 'ACTIVE' : 'DISABLED',
      lastError: null,
    },
    create: {
      type: 'EMAIL',
      credentials: encryptSecret(JSON.stringify({ password })),
      config: config as never,
      status: enabled ? 'ACTIVE' : 'DISABLED',
    },
  })

  revalidatePath('/reglages')
  return {
    success: enabled
      ? `Connexion SMTP validée sur ${settings.host}. Les envois sont actifs.`
      : `Connexion SMTP validée, envois désactivés.`,
  }
}

export async function testEmail(): Promise<SettingsState> {
  const user = await requireRole('ADMIN')

  const connection = await db.channelConnection.findUnique({
    where: { type: 'EMAIL' },
  })
  if (!connection || connection.status !== 'ACTIVE') {
    return { error: 'Activez d’abord les envois, puis réessayez.' }
  }

  const config = connection.config as unknown as EmailConfig
  const recipients = await resolveRecipients(config)

  const sent = await sendEmail({
    subject: 'SupportH24 — message de test',
    text: `Bonjour,\n\nSupportH24 est correctement relié à ce serveur SMTP.\nTest déclenché par ${user.email}.`,
    html: `<p>Bonjour,</p><p><strong>SupportH24</strong> est correctement relié à ce serveur SMTP.</p><p style="color:#667085;font-size:13px">Test déclenché par ${user.email}.</p>`,
  })

  if (!sent) {
    const fresh = await db.channelConnection.findUnique({
      where: { type: 'EMAIL' },
      select: { lastError: true },
    })
    return { error: fresh?.lastError ?? 'Envoi impossible.' }
  }

  revalidatePath('/reglages')
  return {
    success: `Message envoyé à ${recipients.length} destinataire(s).`,
  }
}

export async function disconnectEmail(): Promise<void> {
  await requireRole('ADMIN')
  await db.channelConnection.deleteMany({ where: { type: 'EMAIL' } })
  revalidatePath('/reglages')
}

export async function disconnectSlack(): Promise<void> {
  await requireRole('ADMIN')
  await db.channelConnection.deleteMany({ where: { type: 'SLACK' } })
  revalidatePath('/reglages')
}
