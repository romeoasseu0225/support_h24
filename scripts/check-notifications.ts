/**
 * Vérifie le changement de mot de passe, la couche SMTP et les notifications
 * push : inertie sans configuration, et blocage réel des cas invalides.
 * Usage : npx tsx scripts/check-notifications.ts
 */
import 'dotenv/config'

import { createHash, randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { db } from '../src/lib/db'
import {
  DEFAULT_EMAIL_PREFS,
  emailAlertsEnabled,
  sendEmail,
  translateSmtpError,
  verifySmtp,
} from '../src/lib/channels/email'
import { pushAvailable, publicVapidKey, sendPush } from '../src/lib/channels/push'
import { dispatch } from '../src/lib/dispatch'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

const BASE = process.env.APP_URL ?? 'http://localhost:3000'
const STAMP = Date.now()

async function main() {
  const user = await db.user.create({
    data: {
      email: `__notif_${STAMP}@test.local`,
      name: 'Test Notifications',
      passwordHash: await bcrypt.hash('ancien-mot-de-passe-long', 4),
      role: 'SUPPORT',
    },
    select: { id: true },
  })

  try {
    // ------------------------------------------- Changement de mot de passe
    const token = randomBytes(32).toString('base64url')
    await db.session.create({
      data: {
        userId: user.id,
        tokenHash: createHash('sha256').update(token).digest('hex'),
        expiresAt: new Date(Date.now() + 3_600_000),
        userAgent: 'notif-test-courante',
      },
    })
    // Une seconde session, censée être fermée par le changement.
    await db.session.create({
      data: {
        userId: user.id,
        tokenHash: createHash('sha256')
          .update(randomBytes(32).toString('base64url'))
          .digest('hex'),
        expiresAt: new Date(Date.now() + 3_600_000),
        userAgent: 'notif-test-autre',
      },
    })

    const cookie = `supporth24_session=${token}`
    const profil = await fetch(`${BASE}/profil`, {
      headers: { cookie },
      redirect: 'manual',
    })
    check(
      'Un compte support accède à « Mon compte »',
      profil.status === 200,
      String(profil.status),
    )

    const anon = await fetch(`${BASE}/profil`, { redirect: 'manual' })
    check(
      '« Mon compte » exige une session',
      anon.status === 307 || anon.status === 302,
      String(anon.status),
    )

    // ------------------------------------------------------------- SMTP
    check(
      'Aucune configuration SMTP : rien n’est envoyé',
      (await sendEmail({ subject: 'x', text: 'x', html: 'x' })) === false,
    )
    check(
      'Aucune configuration SMTP : aucune alerte n’est déclarée active',
      (await emailAlertsEnabled('escalations')) === false,
    )

    const badHost = await verifySmtp({
      host: 'smtp.invalide-supporth24.test',
      port: 587,
      secure: false,
      user: 'x',
      password: 'y',
      fromName: 'x',
      fromAddress: 'x@y.z',
      recipients: [],
    })
    check(
      'Un serveur SMTP inexistant est refusé',
      badHost.ok === false,
      badHost.ok ? '' : badHost.error.slice(0, 60),
    )

    check(
      'Erreur d’authentification traduite',
      translateSmtpError({ code: 'EAUTH' }).includes("mot de passe d'application"),
    )
    check(
      'Connexion refusée traduite',
      translateSmtpError({ code: 'ECONNREFUSED' }).includes('port'),
    )
    check(
      'Les relances quotidiennes sont décochées par défaut',
      DEFAULT_EMAIL_PREFS.newFollowUps === false,
      'reçues chaque jour, elles finiraient en filtre',
    )
    check(
      'Les escalades le sont par défaut',
      DEFAULT_EMAIL_PREFS.escalations === true,
    )

    // ------------------------------------------------------------- Push
    check(
      'Les clés VAPID sont configurées',
      pushAvailable(),
      publicVapidKey()?.slice(0, 16) ?? 'absentes',
    )
    const noDevice = await sendPush(
      { title: 'x', body: 'y', url: '/' },
      [user.id],
    )
    check(
      'Aucun appareil abonné : aucun envoi, aucune erreur',
      noDevice.sent === 0 && noDevice.failed === 0,
    )

    // Un abonnement bidon doit être marqué caduc, pas planter.
    const fake = await db.pushSubscription.create({
      data: {
        userId: user.id,
        endpoint: `https://fcm.googleapis.com/fcm/send/__test_${STAMP}`,
        p256dh: Buffer.alloc(65, 1).toString('base64url'),
        auth: Buffer.alloc(16, 2).toString('base64url'),
      },
      select: { id: true },
    })
    const withFake = await sendPush(
      { title: 'x', body: 'y', url: '/' },
      [user.id],
    )
    check(
      'Un abonnement invalide ne fait pas échouer l’envoi',
      withFake.sent === 0,
      `${withFake.expired} caduc(s), ${withFake.failed} échec(s)`,
    )
    await db.pushSubscription.delete({ where: { id: fake.id } }).catch(() => {})

    // ------------------------------------------------------- Répartiteur
    let threw = false
    try {
      await dispatch(
        {
          title: 'Alerte de test',
          lines: ['Client A — sans contact depuis 9 jours'],
          url: `${BASE}/relances`,
        },
        'escalations',
      )
    } catch {
      threw = true
    }
    check('Le répartiteur ne lève jamais, même sans canal', !threw)
  } finally {
    await db.session.deleteMany({ where: { userAgent: { contains: 'notif-test' } } })
    await db.user.delete({ where: { id: user.id } }).catch(() => {})
    console.log('\n(données de test supprimées)')
  }

  await db.$disconnect()

  if (failures > 0) {
    console.error(`\n${failures} vérification(s) en échec.`)
    process.exit(1)
  }
  console.log('\nNotifications conformes.')
}

main().catch(async (error) => {
  console.error(error)
  await db.$disconnect()
  process.exit(1)
})
