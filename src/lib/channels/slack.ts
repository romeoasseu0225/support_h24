import { db } from '@/lib/db'
import { decryptSecret } from '@/lib/crypto'

const SLACK_API = 'https://slack.com/api'
const TIMEOUT_MS = 8000

export type SlackAlertPrefs = {
  newFollowUps: boolean
  escalations: boolean
  criticalBlockers: boolean
  proactiveAlerts: boolean
}

/** Qui doit être notifié nommément quand une anomalie apparaît. */
export type MentionMode = 'NONE' | 'HERE' | 'CHANNEL' | 'ADMINS'

/** Gravité minimale déclenchant une alerte Slack. */
export type MinSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

/**
 * Deux façons de publier dans Slack, au choix :
 *  - WEBHOOK : une URL secrète, un canal figé à sa création. Rien à installer,
 *    mais impossible de valider l'URL autrement qu'en envoyant un message.
 *  - BOT : un jeton xoxb-, un canal choisi, vérifiable par `auth.test`.
 */
export type SlackMode = 'WEBHOOK' | 'BOT'

export type SlackCredentials =
  | { mode: 'WEBHOOK'; webhookUrl: string }
  | { mode: 'BOT'; botToken: string }

export type SlackConfig = {
  mode?: SlackMode
  /** Requis en mode BOT seulement : le webhook porte déjà son canal. */
  channelId?: string
  channelName?: string
  alerts: SlackAlertPrefs
  mentionMode?: MentionMode
  minSeverity?: MinSeverity
}

export const WEBHOOK_PREFIX = 'https://hooks.slack.com/services/'

export function detectSlackMode(secret: string): SlackMode | null {
  const value = secret.trim()
  if (value.startsWith(WEBHOOK_PREFIX)) return 'WEBHOOK'
  if (value.startsWith('xoxb-')) return 'BOT'
  return null
}

export const SEVERITY_RANK: Record<MinSeverity, number> = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
  CRITICAL: 3,
}

export const DEFAULT_ALERT_PREFS: SlackAlertPrefs = {
  newFollowUps: true,
  escalations: true,
  criticalBlockers: true,
  proactiveAlerts: true,
}

type SlackResponse = { ok: boolean; error?: string; [key: string]: unknown }

/**
 * Slack coupe les requêtes lentes et l'application ne doit jamais attendre sur
 * lui : d'où le délai d'expiration court, et l'absence d'exception propagée.
 */
async function callSlack(
  method: string,
  token: string,
  body?: Record<string, unknown>,
): Promise<SlackResponse> {
  const response = await fetch(`${SLACK_API}/${method}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json; charset=utf-8',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })

  if (!response.ok) {
    return { ok: false, error: `HTTP ${response.status}` }
  }
  return (await response.json()) as SlackResponse
}

export type SlackBlock = Record<string, unknown>

/**
 * Envoi via Incoming Webhook. Slack répond `ok` en texte brut, pas en JSON —
 * et un code 200 est la seule confirmation qu'on obtiendra.
 */
async function postWebhook(
  url: string,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; error?: string }> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })

  if (response.ok) return { ok: true }

  const body = (await response.text().catch(() => '')).trim()
  return { ok: false, error: translateWebhookError(response.status, body) }
}

/**
 * Vérifie les identifiants avant enregistrement.
 *
 * Un webhook n'expose aucun point de vérification : la seule façon de savoir
 * s'il fonctionne est de publier. On envoie donc un message de confirmation,
 * ce qui est aussi la preuve la plus utile pour l'utilisateur.
 */
export async function verifySlackCredentials(
  secret: string,
): Promise<{ ok: true; mode: SlackMode; label: string } | { ok: false; error: string }> {
  const mode = detectSlackMode(secret)

  if (!mode) {
    return {
      ok: false,
      error:
        "Ni une URL de webhook (https://hooks.slack.com/services/…) ni un jeton de bot (xoxb-…).",
    }
  }

  try {
    if (mode === 'WEBHOOK') {
      const result = await postWebhook(secret.trim(), {
        text: 'BPay Support est connecté à ce canal. Les alertes arriveront ici.',
      })
      return result.ok
        ? { ok: true, mode, label: 'ce canal' }
        : { ok: false, error: result.error ?? 'Webhook refusé.' }
    }

    const result = await callSlack('auth.test', secret.trim())
    return result.ok
      ? { ok: true, mode, label: String(result.team ?? 'espace de travail') }
      : { ok: false, error: translateSlackError(String(result.error)) }
  } catch {
    return { ok: false, error: 'Slack injoignable (délai dépassé).' }
  }
}

type ActiveSlack = { credentials: SlackCredentials; config: SlackConfig }

async function getActiveSlack(): Promise<ActiveSlack | null> {
  const connection = await db.channelConnection.findUnique({
    where: { type: 'SLACK' },
  })

  if (!connection || connection.status !== 'ACTIVE') return null

  try {
    const raw = JSON.parse(decryptSecret(connection.credentials)) as Partial<{
      mode: SlackMode
      webhookUrl: string
      botToken: string
    }>
    const config = (connection.config ?? {}) as unknown as SlackConfig

    // `mode` absent : enregistrement d'avant la prise en charge des webhooks.
    if (raw.mode === 'WEBHOOK' || (!raw.mode && raw.webhookUrl)) {
      if (!raw.webhookUrl) return null
      return { credentials: { mode: 'WEBHOOK', webhookUrl: raw.webhookUrl }, config }
    }

    if (!raw.botToken || !config.channelId) return null
    return { credentials: { mode: 'BOT', botToken: raw.botToken }, config }
  } catch {
    // Clé de chiffrement changée, ou enregistrement corrompu.
    return null
  }
}

/**
 * Poste dans le canal configuré. Ne lève jamais : une panne Slack ne doit pas
 * faire échouer un balayage de relances ni le rendu d'une page.
 */
export async function postToSlack(
  text: string,
  blocks?: SlackBlock[],
): Promise<boolean> {
  const slack = await getActiveSlack()
  if (!slack) return false

  try {
    // `text` sert de repli dans les notifications mobiles et pour les
    // lecteurs d'écran : il accompagne toujours les blocs.
    const payload = { text, ...(blocks ? { blocks } : {}) }

    const result =
      slack.credentials.mode === 'WEBHOOK'
        ? await postWebhook(slack.credentials.webhookUrl, payload)
        : await callSlack('chat.postMessage', slack.credentials.botToken, {
            channel: slack.config.channelId,
            ...payload,
            unfurl_links: false,
          }).then((response) => ({
            ok: response.ok,
            error: response.ok
              ? undefined
              : translateSlackError(String(response.error)),
          }))

    await db.channelConnection.update({
      where: { type: 'SLACK' },
      data: result.ok
        ? { lastUsedAt: new Date(), lastError: null }
        : { lastError: result.error ?? 'Envoi refusé' },
    })

    return result.ok
  } catch (error) {
    await db.channelConnection
      .update({
        where: { type: 'SLACK' },
        data: {
          lastError:
            error instanceof Error ? error.message : 'Erreur inconnue',
        },
      })
      .catch(() => {})
    return false
  }
}

export async function slackAlertsEnabled(
  alert: keyof SlackAlertPrefs,
): Promise<boolean> {
  const slack = await getActiveSlack()
  return slack?.config.alerts?.[alert] ?? false
}

export async function getSlackConfig(): Promise<SlackConfig | null> {
  return (await getActiveSlack())?.config ?? null
}

/**
 * Construit la mention à placer en tête d'une alerte. Mentionner nommément
 * n'a de sens que si quelqu'un peut agir : sans identifiant Slack renseigné,
 * on retombe sur @here plutôt que de n'alerter personne.
 */
export async function buildMention(
  mode: MentionMode | undefined,
  adminSlackIds: string[],
): Promise<string> {
  switch (mode) {
    case 'CHANNEL':
      return '<!channel> '
    case 'HERE':
      return '<!here> '
    case 'ADMINS':
      return adminSlackIds.length > 0
        ? `${adminSlackIds.map((id) => `<@${id}>`).join(' ')} `
        : '<!here> '
    default:
      return ''
  }
}

/**
 * Un webhook ne renvoie pas de code JSON mais un statut HTTP et un corps en
 * texte brut. Les messages bruts n'aident personne : on les traduit.
 */
export function translateWebhookError(status: number, body: string): string {
  const messages: Record<string, string> = {
    invalid_payload: "Message mal formé — Slack a refusé le contenu envoyé.",
    channel_not_found: 'Le canal associé à ce webhook a été supprimé.',
    channel_is_archived: 'Le canal associé à ce webhook est archivé.',
    no_service: "Ce webhook n'existe plus — il a été révoqué ou supprimé.",
    no_team: "L'espace de travail associé à ce webhook n'existe plus.",
    action_prohibited: "L'administrateur Slack a bloqué ce webhook.",
  }

  if (messages[body]) return messages[body]!

  if (status === 404) {
    return "Webhook introuvable — vérifiez l'URL, elle a peut-être été révoquée."
  }
  if (status === 403) return "Webhook désactivé par l'espace de travail Slack."
  if (status === 410) return 'Ce webhook a été supprimé.'
  if (status === 429) {
    return 'Trop de messages envoyés — Slack limite temporairement.'
  }

  return `Slack a refusé l'envoi (HTTP ${status}${body ? ` : ${body}` : ''}).`
}

/** Les codes Slack sont opaques ; on traduit les plus fréquents. */
export function translateSlackError(code: string): string {
  const messages: Record<string, string> = {
    invalid_auth: 'Jeton invalide ou révoqué.',
    not_authed: 'Aucun jeton fourni.',
    account_inactive: 'Le jeton appartient à un compte désactivé.',
    channel_not_found:
      "Canal introuvable — vérifiez l'identifiant du canal (format C… ).",
    not_in_channel:
      "Le bot n'est pas membre du canal. Lancez /invite @votre-app dans le canal.",
    is_archived: 'Ce canal est archivé.',
    missing_scope: "Il manque la permission chat:write à l'application Slack.",
    rate_limited: 'Trop de messages envoyés — Slack limite temporairement.',
    token_revoked: 'Jeton révoqué depuis Slack.',
  }
  return messages[code] ?? `Erreur Slack : ${code}`
}
