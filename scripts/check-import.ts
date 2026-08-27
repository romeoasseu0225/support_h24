/**
 * Test d'intégration de l'import incrémental, contre la vraie base.
 * Crée un client temporaire, simule deux imports successifs, puis nettoie.
 * Usage : npx tsx scripts/check-import.ts
 */
import 'dotenv/config'

import { db } from '../src/lib/db'
import {
  incrementalDelta,
  messageFingerprint,
  parseWhatsappExport,
  toTranscript,
  transcriptStats,
} from '../src/lib/whatsapp/parse'

let failures = 0

function check(label: string, passed: boolean, detail = '') {
  if (!passed) failures += 1
  console.log(`${passed ? '✔' : '✘'} ${label}${detail ? ` — ${detail}` : ''}`)
}

const EXPORT_V1 = [
  '24/08/2026, 09:12 - Les messages sont chiffrés de bout en bout.',
  '24/08/2026, 09:15 - Awa Diallo: Bonjour, on démarre l’intégration.',
  '24/08/2026, 09:16 - Yao Kouamé: Je vous envoie les clés sandbox.',
  '25/08/2026, 14:02 - Awa Diallo: Erreur sur la signature du webhook.',
  '25/08/2026, 14:30 - Yao Kouamé: Je regarde et je reviens demain.',
].join('\n')

// Le même export, deux jours plus tard : l'historique est repris à l'identique,
// seuls trois messages sont nouveaux.
const EXPORT_V2 = [
  EXPORT_V1,
  '27/08/2026, 10:05 - Awa Diallo: Toujours pas de retour de votre côté ?',
  '27/08/2026, 10:05 - Awa Diallo: On est bloqués depuis 2 jours.',
  '27/08/2026, 11:00 - Yao Kouamé: Désolé, correctif en cours.',
].join('\n')

async function importOnce(clientId: string, raw: string, fileName: string) {
  const parsed = parseWhatsappExport(raw)

  const previous = await db.whatsappImport.findFirst({
    where: { clientId },
    orderBy: { createdAt: 'desc' },
    select: { lastMessageHash: true, lastMessageAt: true },
  })

  const delta = incrementalDelta(
    parsed.messages,
    previous?.lastMessageHash ?? null,
    previous?.lastMessageAt ?? null,
  )
  if (delta.messages.length === 0) return { delta, stored: null }

  const transcript = toTranscript(delta.messages)
  const stats = transcriptStats(delta.messages, transcript)
  const last = delta.messages[delta.messages.length - 1]!

  const stored = await db.whatsappImport.create({
    data: {
      clientId,
      fileName,
      rawText: transcript,
      messageCount: delta.messages.length,
      firstMessageAt: delta.messages[0]!.sentAt,
      lastMessageAt: last.sentAt,
      lastMessageHash: messageFingerprint(last),
    },
  })

  return { delta, stored, stats, transcript }
}

async function main() {
  const client = await db.client.create({
    data: { name: `__test_import_${Date.now()}`, type: 'CLIENT' },
    select: { id: true, name: true },
  })

  try {
    // ---------------------------------------------------- Premier import
    const first = await importOnce(client.id, EXPORT_V1, 'export-1.txt')
    check(
      'Premier import — 5 messages retenus',
      first.delta.messages.length === 5,
      String(first.delta.messages.length),
    )
    check(
      'Premier import — 4 messages utiles (notice système exclue)',
      first.stats?.kept === 4,
      String(first.stats?.kept),
    )
    check('Premier import — ancre enregistrée', Boolean(first.stored?.lastMessageHash))

    // ------------------------------------- Second import du même fichier
    const repeat = await importOnce(client.id, EXPORT_V1, 'export-1-bis.txt')
    check(
      'Réimport du même fichier — aucun message, aucun coût',
      repeat.delta.messages.length === 0,
      String(repeat.delta.messages.length),
    )

    // --------------------------- Import d'un export étendu (3 nouveaux)
    const second = await importOnce(client.id, EXPORT_V2, 'export-2.txt')
    check(
      'Export étendu — seuls les 3 nouveaux messages sont repris',
      second.delta.messages.length === 3,
      String(second.delta.messages.length),
    )
    check('Export étendu — ancre retrouvée', second.delta.anchored)
    check(
      'Export étendu — les deux messages de 10:05 sont conservés',
      (second.transcript?.match(/10:05/g) ?? []).length === 2,
      String((second.transcript?.match(/10:05/g) ?? []).length),
    )
    check(
      "Export étendu — l'historique n'est pas redondé",
      !second.transcript?.includes('on démarre l’intégration'),
    )

    // --------------------------------------------------- Économie réalisée
    const full = transcriptStats(
      parseWhatsappExport(EXPORT_V2).messages,
      toTranscript(parseWhatsappExport(EXPORT_V2).messages),
    )
    const incremental = second.stats!
    check(
      'Le delta est bien plus léger que le fichier complet',
      incremental.estimatedTokens < full.estimatedTokens,
      `${incremental.estimatedTokens} tokens contre ${full.estimatedTokens} en réimport complet`,
    )

    const imports = await db.whatsappImport.count({ where: { clientId: client.id } })
    check('Deux imports enregistrés en base', imports === 2, String(imports))
  } finally {
    await db.client.delete({ where: { id: client.id } })
    console.log('\n(client de test supprimé)')
  }

  await db.$disconnect()

  if (failures > 0) {
    console.error(`\n${failures} vérification(s) en échec.`)
    process.exit(1)
  }
  console.log('\nImport incrémental conforme.')
}

main().catch(async (error) => {
  console.error(error)
  await db.$disconnect()
  process.exit(1)
})
