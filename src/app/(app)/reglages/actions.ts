'use server'

import { randomBytes } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import bcrypt from 'bcryptjs'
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
  deleteBpayConnection,
  getStoredBpayPassword,
  saveBpayConnection,
  testBpayConnection,
} from '@/lib/bpay/settings'
import { sendInvitation } from '@/lib/invitation'
import { lireInvites } from '@/lib/invite-parse'
import {
  getEmailConfig,
  resolveRecipients,
  sendEmail,
  verifySmtp,
  type EmailConfig,
} from '@/lib/channels/email'

export type SettingsState = { error?: string; success?: string }

/** Palette des avatars, reprise de la création de compte de l'écran Équipe. */
const INVITE_COLORS = [
  '#2e6f52',
  '#0891b2',
  '#059669',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#db2777',
  '#0284c7',
]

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

// ------------------------------------------------------ Invitation par e-mail

/**
 * Résultat d'une campagne d'invitation, adresse par adresse.
 *
 * Un compte-rendu global — « 5 invitations envoyées » — serait inutilisable :
 * sur dix adresses collées, deux existent déjà, une est mal orthographiée, et
 * l'administrateur doit savoir LESQUELLES pour agir. C'est la différence entre
 * un message et une information.
 */
export type InviteState = {
  error?: string
  invites?: {
    email: string
    name: string
    /** Vrai quand le courriel est parti. */
    envoye: boolean
    /** Mot de passe provisoire, à transmettre à la main si l'envoi a échoué. */
    motDePasse?: string
    raison?: string
  }[]
  existants?: string[]
  invalides?: string[]
  doublons?: string[]
}

export async function inviteByEmail(
  _prev: InviteState,
  formData: FormData,
): Promise<InviteState> {
  await requireRole('ADMIN')

  const role = String(formData.get('role') ?? 'SUPPORT')
  if (!['ADMIN', 'SUPPORT', 'VIEWER'].includes(role)) {
    return { error: 'Rôle invalide.' }
  }

  const lecture = lireInvites(String(formData.get('emails') ?? ''))
  if (lecture.valides.length === 0) {
    return {
      error:
        lecture.invalides.length > 0
          ? 'Aucune adresse exploitable dans la saisie.'
          : 'Saisissez au moins une adresse.',
      invalides: lecture.invalides,
    }
  }

  // Le canal e-mail est le point de départ : sans lui, l'invitation créerait des
  // comptes dont personne ne recevrait les accès. Mieux vaut refuser et le dire.
  if (!(await getEmailConfig())) {
    return {
      error:
        'Configurez d’abord le serveur d’envoi ci-dessus : sans lui, les invitations ne partiraient pas.',
    }
  }

  const dejaLa = await db.user.findMany({
    where: { email: { in: lecture.valides.map((i) => i.email) } },
    select: { email: true },
  })
  const existants = new Set(dejaLa.map((u) => u.email))

  const invites: NonNullable<InviteState['invites']> = []

  for (const invite of lecture.valides) {
    if (existants.has(invite.email)) continue

    // Séquentiel, et non en parallèle : un envoi groupé sur un SMTP partagé
    // déclenche les limites de débit du fournisseur, qui rejette alors le reste
    // de la fournée sans que la cause soit lisible.
    const motDePasse = randomBytes(15).toString('base64url')
    const rang = await db.user.count()

    await db.user.create({
      data: {
        email: invite.email,
        name: invite.name,
        role: role as 'ADMIN' | 'SUPPORT' | 'VIEWER',
        passwordHash: await bcrypt.hash(motDePasse, 12),
        avatarColor: INVITE_COLORS[rang % INVITE_COLORS.length]!,
      },
    })

    const courriel = await sendInvitation({
      email: invite.email,
      name: invite.name,
      password: motDePasse,
    })

    invites.push({
      email: invite.email,
      name: invite.name,
      envoye: courriel.sent,
      // Le mot de passe n'est rendu QUE si l'envoi a échoué : autrement il
      // s'afficherait sans nécessité, et resterait dans l'historique de l'écran.
      ...(courriel.sent ? {} : { motDePasse, raison: courriel.error }),
    })
  }

  revalidatePath('/equipe')
  revalidatePath('/reglages')

  return {
    invites,
    existants: [...existants],
    invalides: lecture.invalides,
    doublons: lecture.doublons,
  }
}

// ------------------------------------------------------- Base métier BPay

const bpaySchema = z.object({
  host: z.string().trim().min(1, 'Serveur requis'),
  port: z.coerce.number().int().min(1).max(65535),
  user: z.string().trim().min(1, 'Utilisateur requis'),
  // Vide = on conserve le mot de passe déjà enregistré.
  password: z.string(),
  database: z.string().trim().min(1, 'Nom de la base requis'),
  ssl: z.enum(['strict', 'accept_invalid', 'off']),
})

/**
 * Ces identifiants ouvrent la base de paiement de production : seul un super
 * administrateur peut les saisir, comme il est seul à pouvoir couper l'IA.
 */
export async function saveBpaySettings(
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const user = await requireRole('SUPER_ADMIN')

  const parsed = bpaySchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Champs invalides' }
  }
  const data = parsed.data

  let password = data.password
  if (!password) {
    const stored = await getStoredBpayPassword()
    if (stored === null) return { error: 'Renseignez le mot de passe.' }
    password = stored
  }

  const connection = { ...data, password }

  // Comme pour le SMTP : jamais d'enregistrement sans connexion éprouvée.
  const check = await testBpayConnection(connection)
  if (!check.ok) return { error: `Connexion refusée : ${check.error}` }
  if (check.tables === 0) {
    return {
      error: `Connexion établie, mais « ${data.database} » ne contient aucune table visible pour cet utilisateur.`,
    }
  }

  await saveBpayConnection(connection, user.email)

  revalidatePath('/', 'layout')
  return {
    success: `Connexion validée : ${check.tables} tables lues dans « ${data.database} », en lecture seule. La détection proactive est active.`,
  }
}

export async function disconnectBpay(): Promise<void> {
  await requireRole('SUPER_ADMIN')
  await deleteBpayConnection()
  revalidatePath('/', 'layout')
}
