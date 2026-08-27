import {
  emailAlertsEnabled,
  sendEmail,
  type EmailAlertPrefs,
} from './channels/email'
import { adminUserIds, sendPush } from './channels/push'

/**
 * Notification neutre, indépendante du canal. Chaque canal la rend à sa
 * façon : Slack en blocs, l'e-mail en HTML, le push en titre + corps.
 * Sans cette forme commune, ajouter un canal obligerait à réécrire chaque
 * type d'alerte.
 */
export type Notification = {
  /** Sert de titre partout : objet du mail, titre de la notification push. */
  title: string
  /** Une ligne par élément. Le mail les met en liste, le push les concatène. */
  lines: string[]
  /** Phrase de contexte affichée sous la liste. */
  context?: string
  /** Lien d'action — bouton dans le mail, cible du clic sur le push. */
  url: string
  /** Regroupe les notifications push de même nature sur l'appareil. */
  tag?: string
  emoji?: string
}

export type DispatchResult = {
  email: boolean
  push: { sent: number; expired: number; failed: number }
}

/** Échappe le texte destiné au HTML du courriel. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function renderHtml(notification: Notification): string {
  const items = notification.lines
    .map(
      (line) =>
        `<li style="margin:0 0 8px;line-height:1.5">${escapeHtml(line)}</li>`,
    )
    .join('')

  // Styles en ligne et tableau : les clients de messagerie ignorent les
  // feuilles de style externes et une bonne part du CSS moderne.
  return `<!doctype html>
<html lang="fr"><body style="margin:0;padding:24px;background:#f6f7f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#101828">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #e4e7ec;border-radius:12px">
    <tr><td style="padding:24px">
      <p style="margin:0 0 4px;font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#667085">SupportH24</p>
      <h1 style="margin:0 0 16px;font-size:18px;line-height:1.35">${escapeHtml(notification.title)}</h1>
      <ul style="margin:0;padding-left:20px;font-size:14px;color:#101828">${items}</ul>
      ${
        notification.context
          ? `<p style="margin:16px 0 0;font-size:13px;color:#667085">${escapeHtml(notification.context)}</p>`
          : ''
      }
      <p style="margin:24px 0 0">
        <a href="${notification.url}" style="display:inline-block;padding:10px 18px;background:#2e6f52;color:#fff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:500">Ouvrir SupportH24</a>
      </p>
    </td></tr>
  </table>
  <p style="max-width:560px;margin:16px auto 0;font-size:12px;color:#98a2b3;text-align:center">
    Message automatique de SupportH24. Pour ne plus le recevoir, ajustez les réglages de notification.
  </p>
</body></html>`
}

function renderText(notification: Notification): string {
  return [
    notification.title,
    '',
    ...notification.lines.map((line) => `- ${line}`),
    ...(notification.context ? ['', notification.context] : []),
    '',
    notification.url,
  ].join('\n')
}

/**
 * Diffuse une notification sur les canaux e-mail et push. Slack reste traité
 * séparément : sa mise en forme en blocs et ses mentions n'ont pas d'équivalent
 * ailleurs, et les forcer dans un moule commun les appauvrirait.
 */
export async function dispatch(
  notification: Notification,
  alert: keyof EmailAlertPrefs,
): Promise<DispatchResult> {
  const result: DispatchResult = {
    email: false,
    push: { sent: 0, expired: 0, failed: 0 },
  }

  const [emailWanted, targets] = await Promise.all([
    emailAlertsEnabled(alert).catch(() => false),
    adminUserIds().catch(() => [] as string[]),
  ])

  const jobs: Promise<void>[] = []

  if (emailWanted) {
    jobs.push(
      sendEmail({
        subject: `${notification.emoji ? `${notification.emoji} ` : ''}${notification.title}`,
        text: renderText(notification),
        html: renderHtml(notification),
      })
        .then((sent) => {
          result.email = sent
        })
        .catch(() => {}),
    )
  }

  jobs.push(
    sendPush(
      {
        title: notification.title,
        body: notification.lines.slice(0, 3).join(' · '),
        url: notification.url,
        tag: notification.tag,
      },
      targets,
    )
      .then((push) => {
        result.push = push
      })
      .catch(() => {}),
  )

  await Promise.all(jobs)
  return result
}
