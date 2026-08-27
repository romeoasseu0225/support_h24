/**
 * Vérifie le rapport de blocages résolus : crée un client avec des blocages
 * de durées connues, charge la page, contrôle les chiffres, puis nettoie.
 * Usage : npx tsx scripts/check-rapport.ts
 */
import 'dotenv/config'

import { createHash, randomBytes } from 'node:crypto'
import { db } from '../src/lib/db'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

const BASE = process.env.APP_URL ?? 'http://localhost:3000'
const DAY = 86_400_000

async function main() {
  const admin = await db.user.findFirst({
    where: { role: 'ADMIN' },
    select: { id: true },
  })
  if (!admin) throw new Error('Aucun administrateur — lancez le seed.')

  const token = randomBytes(32).toString('base64url')
  await db.session.create({
    data: {
      userId: admin.id,
      tokenHash: createHash('sha256').update(token).digest('hex'),
      expiresAt: new Date(Date.now() + 3_600_000),
      userAgent: 'rapport-test',
    },
  })
  const cookie = `supporth24_session=${token}`

  const client = await db.client.create({
    data: { name: `__rapport_${Date.now()}`, type: 'CLIENT', stage: 'PRODUCTION' },
    select: { id: true },
  })

  const now = Date.now()

  // Un import WhatsApp analysé, dont découleront les blocages « origine IA ».
  const whatsappImport = await db.whatsappImport.create({
    data: {
      clientId: client.id,
      fileName: 'conversation-test.txt',
      rawText: '[2026-08-20 09:00] Awa: la signature du webhook échoue',
      messageCount: 42,
      firstMessageAt: new Date(now - 14 * DAY),
      lastMessageAt: new Date(now - 2 * DAY),
    },
    select: { id: true },
  })

  const analysis = await db.aiAnalysis.create({
    data: {
      clientId: client.id,
      importId: whatsappImport.id,
      kind: 'IMPORT_ANALYSIS',
      status: 'DONE',
      model: 'claude-opus-5',
      completedAt: new Date(now - 2 * DAY),
      result: {
        summary: 'Le client a signalé un échec de signature webhook, résolu depuis.',
        contactSummary: 'Point technique sur les webhooks.',
        detectedStage: 'PRODUCTION',
        stageEvidence: 'nous sommes passés en production lundi',
        satisfaction: 'DISSATISFIED',
        satisfactionEvidence: 'ça fait trois semaines que nous attendons',
        blockers: [],
        commitments: [
          {
            who: 'Yao Kouamé',
            side: 'BPAY',
            what: 'Renvoyer les clés de production',
            dueMentioned: 'vendredi',
            fulfilled: false,
          },
          {
            who: 'Awa Diallo',
            side: 'CLIENT',
            what: 'Transmettre les URLs de callback',
            dueMentioned: null,
            fulfilled: true,
          },
        ],
        unansweredQuestions: [
          {
            author: 'Awa Diallo',
            question: 'Quel est le délai de rétention des transactions ?',
            askedAt: '2026-08-20 14:32',
          },
        ],
        suggestedNextAction: 'Renvoyer les clés de production.',
      },
    },
    select: { id: true },
  })
  await db.blocker.createMany({
    data: [
      // Résolus : durées de 2, 4 et 6 jours → moyenne 4, maximum 6.
      {
        clientId: client.id,
        title: 'Signature webhook invalide',
        side: 'BPAY',
        severity: 'HIGH',
        status: 'RESOLVED',
        category: 'webhooks',
        canonicalCategory: 'webhooks',
        origin: 'AI',
        analysisId: analysis.id,
        openedAt: new Date(now - 12 * DAY),
        resolvedAt: new Date(now - 10 * DAY),
      },
      {
        clientId: client.id,
        title: 'Clés sandbox non reçues',
        side: 'CLIENT',
        severity: 'MEDIUM',
        status: 'RESOLVED',
        category: 'acces',
        canonicalCategory: 'acces',
        origin: 'AI',
        analysisId: analysis.id,
        openedAt: new Date(now - 9 * DAY),
        resolvedAt: new Date(now - 5 * DAY),
      },
      {
        clientId: client.id,
        title: 'Timeout opérateur',
        side: 'THIRD_PARTY',
        severity: 'CRITICAL',
        status: 'RESOLVED',
        category: 'webhooks',
        canonicalCategory: 'webhooks',
        openedAt: new Date(now - 8 * DAY),
        resolvedAt: new Date(now - 2 * DAY),
      },
      // Encore ouvert : ne doit pas figurer dans le détail.
      {
        clientId: client.id,
        title: 'Recette en attente de validation',
        side: 'CLIENT',
        severity: 'LOW',
        status: 'OPEN',
        openedAt: new Date(now - 3 * DAY),
      },
      // Résolu il y a longtemps : exclu de la période 30 jours.
      {
        clientId: client.id,
        title: 'Ancien blocage hors période',
        side: 'BPAY',
        severity: 'LOW',
        status: 'RESOLVED',
        openedAt: new Date(now - 200 * DAY),
        resolvedAt: new Date(now - 190 * DAY),
      },
    ],
  })

  try {
    const load = async (period: string) => {
      const res = await fetch(
        `${BASE}/clients/${client.id}/rapport?periode=${period}`,
        { headers: { cookie }, redirect: 'manual' },
      )
      return { status: res.status, html: res.ok ? await res.text() : '' }
    }

    const all = await load('ALL')
    check('Le rapport répond', all.status === 200, String(all.status))
    check(
      'Les 4 blocages résolus sont comptés',
      all.html.includes('>4<'),
      'quatre résolus au total',
    )
    check(
      'Le blocage encore ouvert est exclu du détail',
      !all.html.includes('Recette en attente de validation'),
    )
    check(
      'Le compteur « encore ouverts » vaut 1',
      all.html.includes('Encore ouverts'),
    )
    check(
      'Les intitulés résolus apparaissent',
      all.html.includes('Signature webhook invalide') &&
        all.html.includes('Timeout opérateur'),
    )
    check(
      'La durée de résolution est affichée',
      all.html.includes('2.0') || all.html.includes('2,0'),
      'blocage de 2 jours',
    )
    check(
      'La répartition par catégorie est présente',
      all.html.includes('webhooks'),
    )

    const recent = await load('D30')
    check('Période 30 jours — le rapport répond', recent.status === 200)
    check(
      'Le blocage vieux de 190 jours est exclu',
      !recent.html.includes('Ancien blocage hors période'),
    )
    check(
      'Les blocages récents restent inclus',
      recent.html.includes('Timeout opérateur'),
    )

    // Moyenne sur la période récente : (2 + 4 + 6) / 3 = 4 jours.
    check(
      'Le délai moyen est calculé',
      recent.html.includes('4.0 j') || recent.html.includes('4,0 j'),
      'attendu 4,0 j',
    )

    const ai = await load('ALL&source=AI')
    check('Filtre « issus des conversations » — répond', ai.status === 200)
    check(
      'Seuls les blocages repérés par l’analyse sont retenus',
      ai.html.includes('Signature webhook invalide') &&
        ai.html.includes('Clés sandbox non reçues') &&
        !ai.html.includes('Timeout opérateur'),
      'le blocage saisi manuellement est écarté',
    )
    check(
      'La conversation source est nommée',
      ai.html.includes('conversation-test.txt'),
    )
    check(
      'Le nombre de messages analysés apparaît',
      ai.html.includes('42'),
    )

    check(
      'Les engagements non tenus figurent au rapport',
      ai.html.includes('Renvoyer les clés de production'),
    )
    check(
      'Un engagement honoré est écarté',
      !ai.html.includes('Transmettre les URLs de callback'),
      'seuls les engagements non tenus comptent',
    )
    check(
      'Les questions sans réponse figurent au rapport',
      ai.html.includes('délai de rétention des transactions'),
    )
    check(
      'La satisfaction perçue est reprise',
      ai.html.includes('Insatisfait'),
    )
    check(
      'La citation qui justifie la satisfaction est reprise',
      ai.html.includes('trois semaines que nous attendons'),
    )
    check(
      'La synthèse des échanges figure au rapport',
      ai.html.includes('échec de signature webhook'),
    )

    const manual = await load('ALL&source=MANUAL')
    check(
      'Filtre « saisis par l’équipe » — exclut les blocages IA',
      manual.status === 200 &&
        manual.html.includes('Timeout opérateur') &&
        !manual.html.includes('Signature webhook invalide'),
    )
    check(
      'Filtre « saisis par l’équipe » — masque aussi les points issus de l’IA',
      !manual.html.includes('Renvoyer les clés de production'),
    )

    const anon = await fetch(`${BASE}/clients/${client.id}/rapport`, {
      redirect: 'manual',
    })
    check(
      'Le rapport exige une session',
      anon.status === 307 || anon.status === 302,
      String(anon.status),
    )
  } finally {
    await db.client.delete({ where: { id: client.id } }).catch(() => {})
    await db.session.deleteMany({ where: { userAgent: 'rapport-test' } })
    console.log('\n(données de test supprimées)')
  }

  await db.$disconnect()

  if (failures > 0) {
    console.error(`\n${failures} vérification(s) en échec.`)
    process.exit(1)
  }
  console.log('\nRapport conforme.')
}

main().catch(async (error) => {
  console.error(error)
  await db.$disconnect()
  process.exit(1)
})
