import nodemailer from 'nodemailer'
import { db } from '@/lib/db'
import { decryptSecret } from '@/lib/crypto'

export type EmailAlertPrefs = {
  newFollowUps: boolean
  escalations: boolean
  criticalBlockers: boolean
  proactiveAlerts: boolean
}

export type EmailConfig = {
  host: string
  port: number
  /** true = TLS implicite (port 465) ; false = STARTTLS (587). */
  secure: boolean
  user: string
  fromName: string
  fromAddress: string
  /** Destinataires fixes. Vide = tous les administrateurs actifs. */
  recipients: string[]
  alerts: EmailAlertPrefs
}

export const DEFAULT_EMAIL_PREFS: EmailAlertPrefs = {
  newFollowUps: false,
  escalations: true,
  criticalBlockers: true,
  proactiveAlerts: true,
}

type ActiveEmail = { config: EmailConfig; password: string }

async function getActiveEmail(): Promise<ActiveEmail | null> {
  const connection = await db.channelConnection.findUnique({
    where: { type: 'EMAIL' },
  })
  if (!connection || connection.status !== 'ACTIVE') return null

  try {
    const { password } = JSON.parse(decryptSecret(connection.credentials)) as {
      password: string
    }
    const config = (connection.config ?? {}) as unknown as EmailConfig
    if (!config.host || !config.fromAddress) return null
    return { config, password }
  } catch {
    return null
  }
}

/** Le strict nécessaire pour ouvrir une connexion : ni expéditeur, ni préférences. */
type TransportSettings = Pick<EmailConfig, 'host' | 'port' | 'secure' | 'user'>

function buildTransport(config: TransportSettings, password: string) {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.user ? { user: config.user, pass: password } : undefined,
    // Un serveur SMTP lent ne doit jamais retarder un balayage de relances.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  })
}

export type EmailSettings = {
  host: string
  port: number
  secure: boolean
  user: string
  password: string
  fromName: string
  fromAddress: string
  recipients: string[]
}

/**
 * Éprouve les paramètres SMTP avant de les enregistrer. `verify()` ouvre la
 * connexion et authentifie sans envoyer de message : on sait donc si les
 * identifiants sont bons sans polluer les boîtes de réception.
 */
export async function verifySmtp(
  settings: EmailSettings,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const transport = buildTransport(settings, settings.password)
    await transport.verify()
    transport.close()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: translateSmtpError(error) }
  }
}

/** Destinataires : la liste fixe si elle existe, sinon tous les admins actifs. */
export async function resolveRecipients(config: EmailConfig): Promise<string[]> {
  if (config.recipients?.length > 0) return config.recipients

  const admins = await db.user.findMany({
    where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] }, isActive: true },
    select: { email: true },
  })
  return admins.map((admin) => admin.email)
}

export type EmailMessage = {
  subject: string
  /** Texte brut : certains clients de messagerie n'affichent que celui-ci. */
  text: string
  html: string
}

/**
 * Envoie un courriel à UNE adresse nommée, sans passer par la liste d'alerte.
 *
 * `sendEmail` diffuse aux administrateurs, en copie cachée : c'est ce qu'il
 * faut pour une alerte, et exactement ce qu'il ne faut pas pour un message
 * personnel. Une invitation contient un mot de passe provisoire ; l'envoyer à
 * toute la liste le divulguerait à des tiers, et le destinataire ne le
 * recevrait qu'en copie cachée parmi d'autres.
 *
 * Contrairement à `sendEmail`, cette fonction rapporte l'échec au lieu de
 * l'avaler : l'appelant vient de créer un compte, et doit savoir si la
 * personne a reçu ses accès ou s'il faut les lui transmettre autrement.
 */
export async function sendEmailTo(
  recipient: string,
  message: EmailMessage,
): Promise<{ sent: boolean; error?: string }> {
  const active = await getActiveEmail()
  if (!active) {
    return { sent: false, error: 'Aucun serveur d’envoi configuré.' }
  }

  const transport = buildTransport(active.config, active.password)
  try {
    await transport.sendMail({
      from: `"${active.config.fromName}" <${active.config.fromAddress}>`,
      to: recipient,
      subject: message.subject,
      text: message.text,
      html: message.html,
    })
    await db.channelConnection
      .update({
        where: { type: 'EMAIL' },
        data: { lastUsedAt: new Date(), lastError: null },
      })
      .catch(() => {})
    return { sent: true }
  } catch (error) {
    const traduit = translateSmtpError(error)
    await db.channelConnection
      .update({ where: { type: 'EMAIL' }, data: { lastError: traduit } })
      .catch(() => {})
    return { sent: false, error: traduit }
  } finally {
    transport.close()
  }
}

/**
 * Envoie une alerte par courriel. Ne lève jamais : une panne SMTP ne doit pas
 * faire échouer le traitement qui l'a déclenchée.
 */
export async function sendEmail(message: EmailMessage): Promise<boolean> {
  const active = await getActiveEmail()
  if (!active) return false

  const recipients = await resolveRecipients(active.config)
  if (recipients.length === 0) {
    await db.channelConnection
      .update({
        where: { type: 'EMAIL' },
        data: { lastError: 'Aucun destinataire : liste vide et aucun administrateur actif.' },
      })
      .catch(() => {})
    return false
  }

  const transport = buildTransport(active.config, active.password)

  try {
    await transport.sendMail({
      from: `"${active.config.fromName}" <${active.config.fromAddress}>`,
      // En copie cachée : les destinataires n'ont pas à se voir les uns
      // les autres, et la liste peut contenir des adresses internes.
      bcc: recipients,
      to: active.config.fromAddress,
      subject: message.subject,
      text: message.text,
      html: message.html,
    })

    await db.channelConnection.update({
      where: { type: 'EMAIL' },
      data: { lastUsedAt: new Date(), lastError: null },
    })
    return true
  } catch (error) {
    await db.channelConnection
      .update({
        where: { type: 'EMAIL' },
        data: { lastError: translateSmtpError(error) },
      })
      .catch(() => {})
    return false
  } finally {
    transport.close()
  }
}

export async function emailAlertsEnabled(
  alert: keyof EmailAlertPrefs,
): Promise<boolean> {
  const active = await getActiveEmail()
  return active?.config.alerts?.[alert] ?? false
}

export async function getEmailConfig(): Promise<EmailConfig | null> {
  return (await getActiveEmail())?.config ?? null
}

/** Les erreurs SMTP sont cryptiques ; on traduit les plus fréquentes. */
export function translateSmtpError(error: unknown): string {
  const err = error as { code?: string; responseCode?: number; message?: string }
  const code = err?.code ?? ''
  const message = err?.message ?? 'Erreur inconnue'

  if (code === 'EAUTH' || err?.responseCode === 535) {
    return "Authentification refusée — vérifiez l'utilisateur et le mot de passe. Sur Gmail, il faut un mot de passe d'application, pas celui du compte."
  }
  if (code === 'ECONNREFUSED') {
    return 'Connexion refusée — le serveur ou le port sont probablement erronés.'
  }
  if (code === 'ETIMEDOUT' || code === 'ESOCKET') {
    return "Le serveur n'a pas répondu. Vérifiez le port et l'option TLS (465 avec TLS, 587 sans)."
  }
  if (code === 'EDNS' || message.includes('getaddrinfo')) {
    return 'Nom de serveur introuvable — vérifiez l’adresse du serveur SMTP.'
  }
  if (err?.responseCode === 550) {
    return "Message refusé par le serveur : l'adresse d'expédition n'est probablement pas autorisée."
  }
  return `SMTP : ${message}`
}
