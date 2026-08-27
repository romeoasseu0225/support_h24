import webpush from 'web-push'
import { db } from '@/lib/db'

/**
 * Web Push exige une paire de clés VAPID : la publique part au navigateur,
 * la privée signe les envois. Sans elles, la fonction reste inerte.
 * Générer une paire : npm run push:keys
 */
export function pushAvailable(): boolean {
  return Boolean(
    process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY,
  )
}

export function publicVapidKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY ?? null
}

let configured = false

function configure(): boolean {
  if (!pushAvailable()) return false
  if (configured) return true

  webpush.setVapidDetails(
    // Le sujet doit être une URL ou un mailto : les services de push
    // s'en servent pour joindre l'éditeur en cas d'abus.
    process.env.VAPID_SUBJECT ?? 'mailto:support@bpay.com',
    process.env.VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  )
  configured = true
  return true
}

export type PushMessage = {
  title: string
  body: string
  url: string
  tag?: string
}

export type PushResult = { sent: number; expired: number; failed: number }

/**
 * Envoie à tous les abonnements des utilisateurs visés. Ne lève jamais.
 *
 * Un abonnement révoqué (404/410) est marqué caduc plutôt que supprimé :
 * on garde la trace de l'appareil sans réessayer indéfiniment.
 */
export async function sendPush(
  message: PushMessage,
  userIds?: string[],
): Promise<PushResult> {
  const result: PushResult = { sent: 0, expired: 0, failed: 0 }
  if (!configure()) return result

  const subscriptions = await db.pushSubscription.findMany({
    where: {
      expiredAt: null,
      ...(userIds ? { userId: { in: userIds } } : {}),
      user: { isActive: true },
    },
  })
  if (subscriptions.length === 0) return result

  const payload = JSON.stringify(message)

  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          payload,
          { TTL: 60 * 60 },
        )
        result.sent += 1
        await db.pushSubscription.update({
          where: { id: subscription.id },
          data: { lastUsedAt: new Date() },
        })
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) {
          result.expired += 1
          await db.pushSubscription
            .update({
              where: { id: subscription.id },
              data: { expiredAt: new Date() },
            })
            .catch(() => {})
        } else {
          result.failed += 1
        }
      }
    }),
  )

  return result
}

/** Destinataires par défaut des alertes : les administrateurs actifs. */
export async function adminUserIds(): Promise<string[]> {
  const admins = await db.user.findMany({
    where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] }, isActive: true },
    select: { id: true },
  })
  return admins.map((admin) => admin.id)
}
