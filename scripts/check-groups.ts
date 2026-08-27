/**
 * Vérifie que l'escalade d'une relance vise le référent du groupe du dossier,
 * et non un administrateur qui n'en a jamais entendu parler.
 * Usage : npx tsx scripts/check-groups.ts
 */
import 'dotenv/config'

import bcrypt from 'bcryptjs'
import { db } from '../src/lib/db'
import { runCadenceSweep } from '../src/lib/cadence'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

const STAMP = Date.now()

async function main() {
  const hash = await bcrypt.hash('mot-de-passe-de-test', 4)

  const owner = await db.user.create({
    data: {
      email: `__test_owner_${STAMP}@bpay.local`,
      name: 'Responsable Test',
      passwordHash: hash,
      role: 'SUPPORT',
    },
  })
  const lead = await db.user.create({
    data: {
      email: `__test_lead_${STAMP}@bpay.local`,
      name: 'Référent Test',
      passwordHash: hash,
      role: 'SUPPORT',
    },
  })

  const group = await db.userGroup.create({
    data: {
      name: `__test_groupe_${STAMP}`,
      members: {
        create: [
          { userId: owner.id },
          { userId: lead.id, isLead: true },
        ],
      },
    },
  })

  // Client silencieux depuis 60 jours, bien au-delà de tout seuil.
  const longAgo = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000)
  const client = await db.client.create({
    data: {
      name: `__test_client_${STAMP}`,
      stage: 'INTEGRATION',
      ownerId: owner.id,
      groupId: group.id,
      lastContactAt: longAgo,
      createdAt: longAgo,
    },
  })

  try {
    // 1. Le balayage ouvre une relance pour le responsable du dossier.
    await runCadenceSweep()

    let task = await db.followUpTask.findFirst({
      where: { clientId: client.id },
    })
    check('Une relance est ouverte', Boolean(task))
    check(
      'Assignée au responsable du dossier',
      task?.assigneeId === owner.id,
      task?.assigneeId === owner.id ? '' : String(task?.assigneeId),
    )
    check('Statut initial : ouverte', task?.status === 'OPEN', task?.status)

    // 2. On vieillit la relance de 72 h : au-delà du seuil d'escalade (48 h).
    await db.followUpTask.update({
      where: { id: task!.id },
      data: { createdAt: new Date(Date.now() - 72 * 60 * 60 * 1000) },
    })

    await runCadenceSweep()

    task = await db.followUpTask.findUnique({ where: { id: task!.id } })
    check('Relance escaladée', task?.status === 'ESCALATED', task?.status)
    check(
      'Escaladée vers le référent du groupe',
      task?.escalatedToId === lead.id,
      task?.escalatedToId === lead.id
        ? 'Référent Test'
        : `attendu ${lead.id}, obtenu ${task?.escalatedToId}`,
    )
    check(
      "L'escalade ne revient pas à celui qui n'a pas agi",
      task?.escalatedToId !== owner.id,
    )

    // 3. Un contact réel referme la relance.
    const contact = await db.contact.create({
      data: {
        clientId: client.id,
        userId: owner.id,
        channel: 'WHATSAPP',
        occurredAt: new Date(),
        summary: 'Contact de test',
      },
    })
    await db.client.update({
      where: { id: client.id },
      data: { lastContactAt: contact.occurredAt },
    })

    await runCadenceSweep()

    task = await db.followUpTask.findUnique({ where: { id: task!.id } })
    check(
      'Un contact postérieur referme la relance',
      task?.status === 'DONE',
      task?.status,
    )
  } finally {
    await db.client.delete({ where: { id: client.id } }).catch(() => {})
    await db.userGroup.delete({ where: { id: group.id } }).catch(() => {})
    await db.user.deleteMany({
      where: { email: { contains: `__test_` } },
    })
    console.log('\n(données de test supprimées)')
  }

  await db.$disconnect()

  if (failures > 0) {
    console.error(`\n${failures} vérification(s) en échec.`)
    process.exit(1)
  }
  console.log('\nEscalade par groupe conforme.')
}

main().catch(async (error) => {
  console.error(error)
  await db.$disconnect()
  process.exit(1)
})
