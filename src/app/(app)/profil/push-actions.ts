'use server'

import { headers } from 'next/headers'
import { db } from '@/lib/db'
import { requireUser } from '@/lib/auth'
import { publicVapidKey, pushAvailable, sendPush } from '@/lib/channels/push'

export type PushState = { error?: string; success?: string }

export type PushStatus = {
  available: boolean
  publicKey: string | null
  devices: number
}

export async function getPushStatus(): Promise<PushStatus> {
  const user = await requireUser()

  const devices = await db.pushSubscription.count({
    where: { userId: user.id, expiredAt: null },
  })

  return { available: pushAvailable(), publicKey: publicVapidKey(), devices }
}

export async function subscribePush(subscription: {
  endpoint: string
  keys: { p256dh: string; auth: string }
}): Promise<PushState> {
  const user = await requireUser()

  if (!subscription?.endpoint || !subscription.keys?.p256dh) {
    return { error: 'Abonnement invalide renvoyé par le navigateur.' }
  }

  const userAgent = (await headers()).get('user-agent') ?? undefined

  // Le point de terminaison identifie l'appareil : se réabonner depuis le
  // même navigateur met à jour la ligne au lieu d'en créer une seconde.
  await db.pushSubscription.upsert({
    where: { endpoint: subscription.endpoint },
    update: {
      userId: user.id,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
      userAgent,
      expiredAt: null,
    },
    create: {
      userId: user.id,
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
      userAgent,
    },
  })

  return { success: 'Cet appareil recevra désormais les notifications.' }
}

export async function unsubscribePush(endpoint: string): Promise<PushState> {
  const user = await requireUser()

  await db.pushSubscription.deleteMany({
    where: { endpoint, userId: user.id },
  })

  return { success: 'Notifications coupées sur cet appareil.' }
}

export async function sendTestPush(): Promise<PushState> {
  const user = await requireUser()

  if (!pushAvailable()) {
    return {
      error:
        'Clés VAPID absentes de l’environnement — voir npm run push:keys.',
    }
  }

  const result = await sendPush(
    {
      title: 'SupportH24',
      body: 'Notification de test — tout fonctionne.',
      url: '/profil',
      tag: 'test',
    },
    [user.id],
  )

  if (result.sent === 0) {
    return {
      error:
        result.expired > 0
          ? 'L’abonnement de cet appareil a expiré. Réactivez les notifications.'
          : 'Aucun appareil abonné pour votre compte.',
    }
  }

  return {
    success: `Notification envoyée à ${result.sent} appareil(s).`,
  }
}
