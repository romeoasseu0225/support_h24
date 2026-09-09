import { db } from './db'
import { dispatch } from './dispatch'
import {
  buildMention,
  getSlackConfig,
  postToSlack,
  slackAlertsEnabled,
  SEVERITY_RANK,
  type MinSeverity,
  type SlackBlock,
} from './channels/slack'

function appUrl(path = ''): string {
  const base = (process.env.APP_URL ?? 'http://localhost:3000').replace(
    /\/$/,
    '',
  )
  return `${base}${path}`
}

/** Slack interprète <, > et & dans le texte mrkdwn. */
function escape(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function clientLink(id: string, name: string): string {
  return `<${appUrl(`/clients/${id}`)}|${escape(name)}>`
}

export type NotifiableClient = { id: string; name: string; detail: string }

/**
 * Une seule alerte groupée plutôt qu'un message par client : dix relances
 * ouvertes le même matin produiraient sinon dix notifications que l'équipe
 * apprendrait à ignorer.
 */
export async function notifyNewFollowUps(
  clients: NotifiableClient[],
): Promise<void> {
  if (clients.length === 0) return

  const count = clients.length
  const title =
    count === 1
      ? '1 client à relancer'
      : `${count} clients à relancer`

  // Le push et l'e-mail partent d'abord, et sans condition sur Slack : ce sont
  // trois canaux indépendants. Le verrou Slack était placé en tête de fonction
  // et emportait les deux autres avec lui — un espace de travail sans Slack, ou
  // dont l'alerte « relances » était décochée, ne recevait plus rien du tout.
  await dispatch(
    {
      title,
      emoji: '⏰',
      lines: clients.map((c) => `${c.name} — ${c.detail}`),
      context:
        'Une relance ne se ferme qu’en enregistrant un contact réel avec le client.',
      url: appUrl('/relances'),
      tag: 'relances',
    },
    'newFollowUps',
  )

  if (!(await slackAlertsEnabled('newFollowUps'))) return

  const blocks: SlackBlock[] = [
    {
      type: 'header',
      text: { type: 'plain_text', text: `⏰ ${title}`, emoji: true },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: clients
          .slice(0, 15)
          .map((c) => `• ${clientLink(c.id, c.name)} — ${escape(c.detail)}`)
          .join('\n'),
      },
    },
  ]

  if (count > 15) {
    blocks.push({
      type: 'context',
      elements: [
        { type: 'mrkdwn', text: `_et ${count - 15} autres…_` },
      ],
    })
  }

  blocks.push({
    type: 'actions',
    elements: [
      {
        type: 'button',
        text: { type: 'plain_text', text: 'Voir les relances', emoji: true },
        url: appUrl('/relances'),
        style: 'primary',
      },
    ],
  })

  await postToSlack(title, blocks)
}

export async function notifyEscalations(
  clients: NotifiableClient[],
): Promise<void> {
  if (clients.length === 0) return

  const count = clients.length
  const title =
    count === 1
      ? '1 relance escaladée'
      : `${count} relances escaladées`

  // Même ordre que partout ailleurs : les canaux indépendants d'abord, le
  // verrou Slack ensuite, pour lui seul.
  await dispatch(
    {
      title,
      emoji: '🚨',
      lines: clients.map((c) => `${c.name} — ${c.detail}`),
      context:
        'Sans contact enregistré depuis le délai imparti, la relance est remontée au responsable support.',
      url: appUrl('/relances'),
      tag: 'escalades',
    },
    'escalations',
  )

  if (!(await slackAlertsEnabled('escalations'))) return

  await postToSlack(title, [
    {
      type: 'header',
      text: { type: 'plain_text', text: `🚨 ${title}`, emoji: true },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: clients
          .slice(0, 15)
          .map((c) => `• ${clientLink(c.id, c.name)} — ${escape(c.detail)}`)
          .join('\n'),
      },
    },
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: 'Sans contact enregistré depuis le délai imparti, la relance est remontée au responsable support.',
        },
      ],
    },
  ])
}

export async function notifyCriticalBlocker(blocker: {
  title: string
  clientId: string
  clientName: string
  side: string
}): Promise<void> {
  await dispatch(
    {
      title: `Blocage critique — ${blocker.clientName}`,
      emoji: '🛑',
      lines: [blocker.title, `${blocker.clientName} · ${blocker.side}`],
      url: appUrl(`/clients/${blocker.clientId}`),
      tag: 'blocages',
    },
    'criticalBlockers',
  )

  if (!(await slackAlertsEnabled('criticalBlockers'))) return

  await postToSlack(`Blocage critique — ${blocker.clientName}`, [
    {
      type: 'header',
      text: { type: 'plain_text', text: '🛑 Blocage critique', emoji: true },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*${escape(blocker.title)}*\n${clientLink(blocker.clientId, blocker.clientName)} · ${escape(blocker.side)}`,
      },
    },
  ])
}

const SEVERITY_ICON: Record<string, string> = {
  CRITICAL: '🔴',
  HIGH: '🟠',
  MEDIUM: '🟡',
  LOW: '⚪',
}

export type ProactiveAlertNotice = {
  title: string
  merchantName: string | null
  severity: MinSeverity
  clientName?: string | null
}

/**
 * Alerte les administrateurs dès qu'une anomalie apparaît. Le seuil de gravité
 * et la façon de mentionner sont réglables : une notification qu'on apprend à
 * ignorer ne vaut pas mieux que pas de notification du tout.
 */
export async function notifyProactiveAlerts(
  alerts: ProactiveAlertNotice[],
): Promise<boolean> {
  if (alerts.length === 0) return false

  // L'e-mail et le push partent quel que soit l'état de Slack : ce sont des
  // canaux indépendants, et couper l'un ne doit pas faire taire les autres.
  await dispatch(
    {
      title:
        alerts.length === 1
          ? '1 anomalie détectée sur les transactions du jour'
          : `${alerts.length} anomalies détectées sur les transactions du jour`,
      emoji: '📉',
      lines: alerts.map(
        (alert) =>
          `${alert.clientName ?? alert.merchantName ?? 'Tous marchands'} — ${alert.title}`,
      ),
      context:
        'Détecté sur les transactions du jour, avant toute réclamation client.',
      url: appUrl('/alertes'),
      tag: 'anomalies',
    },
    'proactiveAlerts',
  )

  if (!(await slackAlertsEnabled('proactiveAlerts'))) return false

  const config = await getSlackConfig()
  const threshold = SEVERITY_RANK[config?.minSeverity ?? 'MEDIUM']
  const retained = alerts.filter(
    (alert) => SEVERITY_RANK[alert.severity] >= threshold,
  )
  if (retained.length === 0) return false

  const admins = await db.user.findMany({
    where: { role: 'ADMIN', isActive: true, slackUserId: { not: null } },
    select: { slackUserId: true },
  })
  const mention = await buildMention(
    config?.mentionMode ?? 'ADMINS',
    admins.map((admin) => admin.slackUserId!),
  )

  const worst = retained.reduce(
    (max, alert) =>
      SEVERITY_RANK[alert.severity] > SEVERITY_RANK[max] ? alert.severity : max,
    'LOW' as MinSeverity,
  )

  const count = retained.length
  const summary =
    count === 1
      ? '1 anomalie détectée sur les transactions du jour'
      : `${count} anomalies détectées sur les transactions du jour`

  return postToSlack(`${mention}${summary}`, [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: `${SEVERITY_ICON[worst] ?? '📉'} ${summary}`,
        emoji: true,
      },
    },
    ...(mention
      ? [
          {
            type: 'section',
            text: { type: 'mrkdwn', text: mention.trim() },
          } as SlackBlock,
        ]
      : []),
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: retained
          .slice(0, 12)
          .map((alert) => {
            const who = alert.clientName ?? alert.merchantName ?? 'Tous marchands'
            return `${SEVERITY_ICON[alert.severity] ?? '•'} *${escape(who)}* — ${escape(alert.title)}`
          })
          .join('\n'),
      },
    },
    ...(count > 12
      ? [
          {
            type: 'context',
            elements: [
              { type: 'mrkdwn', text: `_et ${count - 12} autres…_` },
            ],
          } as SlackBlock,
        ]
      : []),
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: 'Détecté sur les transactions du jour, avant toute réclamation client.',
        },
      ],
    },
    {
      type: 'actions',
      elements: [
        {
          type: 'button',
          text: { type: 'plain_text', text: 'Voir les alertes', emoji: true },
          url: appUrl('/alertes'),
          style: 'primary',
        },
      ],
    },
  ])
}

/** Message envoyé depuis l'écran de réglages pour valider la configuration. */
export async function sendSlackTest(): Promise<boolean> {
  return postToSlack('SupportH24 est connecté à ce canal.', [
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: '✅ *SupportH24 est connecté à ce canal.*\nLes alertes de relance arriveront ici.',
      },
    },
  ])
}
